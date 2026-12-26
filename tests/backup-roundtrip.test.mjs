import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  BACKUP_FORMAT,
  BACKUP_HIGHLIGHTS_VERSION,
  BACKUP_VERSION,
  WRITE_CHUNK_CHARS,
  createBackupFileBaseName,
  encodeUtf8,
  formatExportError,
  isPickerCancelledError,
  isValidReaderAnnotation,
  iterateBackupJsonChunks,
  sliceStringSafely,
  validateBackup,
} from "../src/features/backup/services/backupFormat.ts";
import { normalizeUrlForComparison } from "../src/shared/utils/url.ts";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

const PRODUCTION_SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE folders (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  icon_key TEXT,
  color_key TEXT,
  is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  last_opened_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX idx_folders_name_unique ON folders(name COLLATE NOCASE);

CREATE TABLE bookmarks (
  id TEXT PRIMARY KEY NOT NULL,
  original_url TEXT NOT NULL,
  canonical_url TEXT,
  title TEXT NOT NULL,
  title_is_user_edited INTEGER NOT NULL DEFAULT 0 CHECK (title_is_user_edited IN (0, 1)),
  description TEXT,
  note TEXT,
  folder_id TEXT,
  source_name TEXT,
  domain TEXT,
  preview_image_path TEXT,
  favicon_path TEXT,
  preview_status TEXT NOT NULL DEFAULT 'pending',
  preview_fetched_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
  normalized_url TEXT,
  FOREIGN KEY (folder_id) REFERENCES folders(id) ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE UNIQUE INDEX idx_bookmarks_normalized_url
  ON bookmarks(normalized_url)
  WHERE normalized_url IS NOT NULL;

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE vault_transfers (
  entity_type TEXT NOT NULL CHECK (entity_type IN ('folder', 'bookmark')),
  entity_id TEXT NOT NULL,
  target TEXT NOT NULL CHECK (target IN ('private', 'public')),
  target_folder_id TEXT,
  phase TEXT NOT NULL DEFAULT 'copying' CHECK (phase IN ('copying', 'copied')),
  source_updated_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);
`;

const PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]).toString("base64");

function createDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(PRODUCTION_SCHEMA);
  return db;
}

function serializeDocumentToUtf8Buffer(doc) {
  const chunks = [];
  for (const fragment of iterateBackupJsonChunks(doc)) {
    for (const slice of sliceStringSafely(fragment)) {
      chunks.push(Buffer.from(encodeUtf8(slice)));
    }
  }
  return { buffer: Buffer.concat(chunks), chunks };
}

function exportPublicFromDb(db, imagesByBookmarkId) {
  const folders = db
    .prepare(
      `SELECT id, name, icon_key AS iconKey, color_key AS colorKey,
              is_private AS isPrivate, sort_order AS sortOrder,
              last_opened_at AS lastOpenedAt, created_at AS createdAt,
              updated_at AS updatedAt
       FROM folders f
       WHERE f.is_private = 0
         AND NOT EXISTS (
           SELECT 1 FROM vault_transfers t
           WHERE t.entity_type = 'folder' AND t.entity_id = f.id AND t.target = 'private'
         )
       ORDER BY f.sort_order ASC, f.name COLLATE NOCASE ASC`
    )
    .all();

  const bookmarks = db
    .prepare(
      `SELECT id, original_url AS originalUrl, canonical_url AS canonicalUrl,
              title, title_is_user_edited AS titleIsUserEdited,
              description, note, folder_id AS folderId,
              source_name AS sourceName, domain, preview_image_path AS previewImagePath,
              favicon_path AS faviconPath, preview_status AS previewStatus,
              preview_fetched_at AS previewFetchedAt, is_favorite AS isFavorite,
              created_at AS createdAt, updated_at AS updatedAt
       FROM bookmarks b
       WHERE (
           b.folder_id IS NULL
           OR b.folder_id IN (
             SELECT f.id FROM folders f
             WHERE f.is_private = 0
               AND NOT EXISTS (
                 SELECT 1 FROM vault_transfers t
                 WHERE t.entity_type = 'folder' AND t.entity_id = f.id AND t.target = 'private'
               )
           )
         )
         AND NOT EXISTS (
           SELECT 1 FROM vault_transfers t
           WHERE t.entity_type = 'bookmark' AND t.entity_id = b.id AND t.target = 'private'
         )
         AND NOT EXISTS (
           SELECT 1 FROM vault_transfers ft
           WHERE ft.entity_type = 'folder' AND ft.entity_id = b.folder_id AND ft.target = 'private'
         )
       ORDER BY b.created_at ASC`
    )
    .all();

  const exportedIds = new Set(bookmarks.map((row) => row.id));
  const images = [];
  for (const row of bookmarks) {
    const img = imagesByBookmarkId.get(row.id);
    if (img) {
      images.push({ bookmarkId: row.id, extension: img.extension, base64: img.base64 });
    }
  }

  const annotationRows = db
    .prepare("SELECT key, value FROM app_settings WHERE substr(key, 1, ?) = ?")
    .all("reader_annotations:".length, "reader_annotations:");
  const annotations = {};
  for (const row of annotationRows) {
    const id = row.key.slice("reader_annotations:".length);
    if (!exportedIds.has(id)) continue;
    annotations[id] = JSON.parse(row.value);
  }

  const hasAnnotations = Object.keys(annotations).length > 0;
  return {
    format: BACKUP_FORMAT,
    version: hasAnnotations ? BACKUP_HIGHLIGHTS_VERSION : BACKUP_VERSION,
    exportedAt: "2026-12-26T15:30:00.000Z",
    scope: "public",
    folders,
    bookmarks,
    images,
    ...(hasAnnotations ? { annotations } : {}),
  };
}

function importDocumentIntoDb(db, document) {
  const existingFolders = db.prepare("SELECT id, name FROM folders").all();
  const existingFolderIds = new Set(existingFolders.map((r) => r.id));
  const existingNames = new Set(existingFolders.map((r) => r.name.trim().toLowerCase()));
  const existingBookmarkIds = new Set(
    db.prepare("SELECT id FROM bookmarks").all().map((r) => r.id)
  );
  const existingNormalized = new Set(
    db
      .prepare("SELECT normalized_url AS n FROM bookmarks WHERE normalized_url IS NOT NULL")
      .all()
      .map((r) => r.n)
  );
  const validFolderIds = new Set();
  const imagesById = new Map(document.images.map((i) => [i.bookmarkId, i]));

  const summary = { folders: 0, bookmarks: 0, images: 0, annotations: 0 };

  db.exec("BEGIN");
  try {
    for (const folder of document.folders) {
      const name = String(folder.name).trim();
      if (existingFolderIds.has(folder.id) || existingNames.has(name.toLowerCase())) {
        continue;
      }
      db.prepare(
        `INSERT OR IGNORE INTO folders
         (id, name, icon_key, color_key, is_private, sort_order, last_opened_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`
      ).run(
        folder.id,
        name,
        folder.iconKey ?? null,
        folder.colorKey ?? null,
        folder.sortOrder ?? 0,
        folder.lastOpenedAt ?? null,
        folder.createdAt ?? 1,
        folder.updatedAt ?? 1
      );
      existingFolderIds.add(folder.id);
      existingNames.add(name.toLowerCase());
      validFolderIds.add(folder.id);
      summary.folders += 1;
    }

    for (const bookmark of document.bookmarks) {
      if (existingBookmarkIds.has(bookmark.id)) {
        continue;
      }
      const targetFolder =
        bookmark.folderId &&
        (validFolderIds.has(bookmark.folderId) || existingFolderIds.has(bookmark.folderId))
          ? bookmark.folderId
          : null;
      const normalized = normalizeUrlForComparison(bookmark.originalUrl);
      const normalizedUrl = existingNormalized.has(normalized) ? null : normalized;
      const hasImage = imagesById.has(bookmark.id);
      const previewPath = hasImage
        ? `paperclip/previews/public/${bookmark.id}-import.png`
        : null;

      const result = db
        .prepare(
          `INSERT OR IGNORE INTO bookmarks
           (id, original_url, normalized_url, canonical_url, title, title_is_user_edited,
            description, note, folder_id, source_name, domain, preview_image_path,
            favicon_path, preview_status, preview_fetched_at, is_favorite, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
        )
        .run(
          bookmark.id,
          bookmark.originalUrl,
          normalizedUrl,
          bookmark.canonicalUrl ?? null,
          bookmark.title,
          bookmark.titleIsUserEdited ? 1 : 0,
          bookmark.description ?? null,
          bookmark.note ?? null,
          targetFolder,
          bookmark.sourceName ?? null,
          bookmark.domain ?? null,
          previewPath,
          hasImage ? "success" : bookmark.previewStatus ?? "pending",
          bookmark.previewFetchedAt ?? null,
          bookmark.isFavorite ? 1 : 0,
          bookmark.createdAt ?? 1,
          bookmark.updatedAt ?? 1
        );
      if (result.changes === 0) continue;
      existingBookmarkIds.add(bookmark.id);
      if (normalizedUrl !== null) existingNormalized.add(normalizedUrl);
      summary.bookmarks += 1;
      if (hasImage) summary.images += 1;

      const ann = document.annotations?.[bookmark.id];
      if (ann && ann.length > 0) {
        db.prepare(
          "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)"
        ).run(`reader_annotations:${bookmark.id}`, JSON.stringify(ann), Date.now());
        summary.annotations += ann.length;
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return summary;
}

test("full export -> validate -> import round-trip preserves public fields and excludes private vault data", () => {
  const sourceDb = createDb();
  sourceDb
    .prepare(
      `INSERT INTO folders (id, name, icon_key, color_key, is_private, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1)`
    )
    .run("f-pub", "Reading", "rocket", "blue", 0, 2);
  sourceDb
    .prepare(
      `INSERT INTO folders (id, name, icon_key, color_key, is_private, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1)`
    )
    .run("f-priv", "Secret", "lock", "red", 1, 3);
  sourceDb
    .prepare(
      `INSERT INTO folders (id, name, icon_key, color_key, is_private, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1)`
    )
    .run("f-pending", "Moving", "shield", "gray", 0, 4);
  sourceDb
    .prepare(
      `INSERT INTO vault_transfers (entity_type, entity_id, target, created_at, updated_at)
       VALUES ('folder', 'f-pending', 'private', 1, 1)`
    )
    .run();

  // Public bookmark with icon folder, note, favorite, emoji, highlight, and preview image.
  sourceDb
    .prepare(
      `INSERT INTO bookmarks
       (id, original_url, normalized_url, title, note, folder_id, preview_image_path, preview_status, is_favorite, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'success', ?, 10, 10)`
    )
    .run(
      "b-pub",
      "https://example.com/article",
      "https://example.com/article",
      "Deep Dive — café 📚",
      "Important note ✨",
      "f-pub",
      "paperclip/previews/public/b-pub.png",
      1
    );
  // Private bookmark & pending-private bookmark (must NOT export).
  sourceDb
    .prepare(
      `INSERT INTO bookmarks (id, original_url, title, folder_id, created_at, updated_at)
       VALUES ('b-priv', 'https://secret.example/1', 'Private', 'f-priv', 11, 11)`
    )
    .run();
  sourceDb
    .prepare(
      `INSERT INTO bookmarks (id, original_url, title, folder_id, created_at, updated_at)
       VALUES ('b-pending', 'https://secret.example/2', 'Pending Private', 'f-pending', 12, 12)`
    )
    .run();

  const publicHighlight = [
    { id: "h1", blockKey: "p1", color: "yellow", note: "Key idea", createdAt: 100 },
  ];
  sourceDb
    .prepare("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, 1)")
    .run("reader_annotations:b-pub", JSON.stringify(publicHighlight));
  sourceDb
    .prepare("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, 1)")
    .run(
      "reader_annotations:b-priv",
      JSON.stringify([{ id: "hp", blockKey: "p1", color: "pink", note: "Secret", createdAt: 101 }])
    );

  const images = new Map([["b-pub", { extension: "png", base64: PNG_BASE64 }]]);
  const exported = exportPublicFromDb(sourceDb, images);

  assert.equal(exported.folders.length, 1);
  assert.equal(exported.folders[0].id, "f-pub");
  assert.equal(exported.folders[0].iconKey, "rocket");
  assert.equal(exported.bookmarks.length, 1);
  assert.equal(exported.bookmarks[0].id, "b-pub");
  assert.equal(exported.images.length, 1);
  assert.deepEqual(Object.keys(exported.annotations), ["b-pub"]);

  // Serialize using production chunked UTF-8 encoder and parse back.
  const { buffer } = serializeDocumentToUtf8Buffer(exported);
  assert.deepEqual(buffer, Buffer.from(JSON.stringify(exported), "utf8"));
  const validated = validateBackup(JSON.parse(buffer.toString("utf8")));

  // Import into a target DB that already has a folder with conflicting name and a bookmark.
  const targetDb = createDb();
  targetDb
    .prepare(
      `INSERT INTO folders (id, name, icon_key, is_private, sort_order, created_at, updated_at)
       VALUES ('existing-folder', 'reading', 'book', 0, 0, 1, 1)`
    )
    .run();

  const summary = importDocumentIntoDb(targetDb, validated);
  // Conflicting folder name 'Reading' vs 'reading' is skipped, so b-pub has no
  // matching folder ID and routes cleanly to Uncategorized (folder_id = NULL).
  assert.equal(summary.folders, 0);
  assert.equal(summary.bookmarks, 1);
  assert.equal(summary.images, 1);
  assert.equal(summary.annotations, 1);

  const importedBookmark = targetDb
    .prepare("SELECT * FROM bookmarks WHERE id = 'b-pub'")
    .get();
  assert.equal(importedBookmark.folder_id, null);
  assert.equal(importedBookmark.title, "Deep Dive — café 📚");
  assert.equal(importedBookmark.note, "Important note ✨");
  assert.equal(importedBookmark.is_favorite, 1);
  assert.equal(importedBookmark.preview_status, "success");

  const importedAnnotation = targetDb
    .prepare("SELECT value FROM app_settings WHERE key = 'reader_annotations:b-pub'")
    .get();
  assert.deepEqual(JSON.parse(importedAnnotation.value), publicHighlight);

  // Import again: existing bookmark ID is skipped cleanly.
  const secondImport = importDocumentIntoDb(targetDb, validated);
  assert.equal(secondImport.bookmarks, 0);

  // Fresh DB preserves folders.icon_key intact!
  const freshDb = createDb();
  const freshSummary = importDocumentIntoDb(freshDb, validated);
  assert.equal(freshSummary.folders, 1);
  assert.equal(
    freshDb.prepare("SELECT icon_key FROM folders WHERE id = 'f-pub'").get().icon_key,
    "rocket"
  );
  assert.equal(
    freshDb.prepare("SELECT folder_id FROM bookmarks WHERE id = 'b-pub'").get().folder_id,
    "f-pub"
  );
});

test("older v1 backups without annotations field remain strictly compatible", () => {
  const legacyBackup = {
    format: "paperclip-backup",
    version: 1,
    exportedAt: "2026-10-01T00:00:00.000Z",
    scope: "public",
    folders: [{ id: "f1", name: "Old Folder", iconKey: "star" }],
    bookmarks: [
      {
        id: "b1",
        originalUrl: "https://example.org/post",
        title: "Legacy Link",
        folderId: "missing-folder",
        isFavorite: 1,
        note: "Saved earlier",
      },
    ],
    images: [],
  };
  const validated = validateBackup(legacyBackup);
  assert.equal(validated.annotations, undefined);

  const db = createDb();
  const summary = importDocumentIntoDb(db, validated);
  assert.equal(summary.folders, 1);
  assert.equal(summary.bookmarks, 1);
  assert.equal(
    db.prepare("SELECT folder_id FROM bookmarks WHERE id = 'b1'").get().folder_id,
    null
  );
  assert.equal(
    db.prepare("SELECT icon_key FROM folders WHERE id = 'f1'").get().icon_key,
    "star"
  );
});

test("validateBackup rejects invalid payloads before mutating SQLite", () => {
  assert.throws(() => validateBackup(null), /not a Paperclip backup/);
  assert.throws(
    () => validateBackup({ format: "other", version: 1 }),
    /not supported/
  );
  assert.throws(
    () => validateBackup({ format: BACKUP_FORMAT, version: 3 }),
    /not supported/
  );
  assert.throws(
    () =>
      validateBackup({
        format: BACKUP_FORMAT,
        version: 1,
        scope: "private",
        folders: [],
        bookmarks: [],
      }),
    /public-library/
  );
  assert.throws(
    () =>
      validateBackup({
        format: BACKUP_FORMAT,
        version: 1,
        scope: "public",
        folders: [],
        bookmarks: [],
        images: [{ bookmarkId: "b1", extension: "png", base64: "!!!bad!!!" }],
      }),
    /invalid records/
  );
  assert.throws(
    () =>
      validateBackup({
        format: BACKUP_FORMAT,
        version: 2,
        scope: "public",
        folders: [],
        bookmarks: [],
        annotations: { "bad id!": [] },
      }),
    /invalid records/
  );
  // Reject malformed ReaderAnnotation entries (e.g. [valid, {}], unpaired offsets, bad color)
  const validAnn = {
    id: "h1",
    blockKey: "p1",
    color: "yellow",
    note: "ok",
    createdAt: 100,
    startOffset: 0,
    endOffset: 4,
    quote: "text",
  };
  assert.equal(isValidReaderAnnotation(validAnn), true);
  assert.throws(
    () =>
      validateBackup({
        format: BACKUP_FORMAT,
        version: 2,
        scope: "public",
        folders: [],
        bookmarks: [],
        annotations: { b1: [validAnn, {}] },
      }),
    /invalid records/
  );
  assert.equal(
    isValidReaderAnnotation({ ...validAnn, endOffset: undefined }),
    false
  );
  assert.equal(isValidReaderAnnotation({ ...validAnn, color: "purple" }), false);
  assert.equal(isValidReaderAnnotation({ ...validAnn, quote: 123 }), false);
});

test("large payload safety: multi-MB backup streams in bounded UTF-8 chunks without splitting surrogate pairs", () => {
  // ~4 MB base64 image payload (valid PNG header + deterministic padding)
  const rawImage = Buffer.alloc(3 * 1024 * 1024, 0x41);
  rawImage.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const largeBase64 = rawImage.toString("base64");
  const emojiNote = "📚".repeat(20_000);

  const largeDoc = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: "2026-12-26T15:30:00.000Z",
    scope: "public",
    folders: [{ id: "f1", name: "Large", iconKey: "image" }],
    bookmarks: [
      {
        id: "b-large",
        originalUrl: "https://example.com/large",
        title: "Large preview",
        note: emojiNote,
        folderId: "f1",
      },
    ],
    images: [{ bookmarkId: "b-large", extension: "png", base64: largeBase64 }],
  };

  const { buffer, chunks } = serializeDocumentToUtf8Buffer(largeDoc);
  assert.ok(buffer.byteLength > 4_000_000, "expected payload > 4 MB");
  assert.ok(chunks.length > 10, "expected chunked output");
  for (const chunk of chunks) {
    // 4 bytes per UTF-16 code unit upper bound for UTF-8
    assert.ok(
      chunk.byteLength <= WRITE_CHUNK_CHARS * 4,
      `chunk exceeded bound: ${chunk.byteLength}`
    );
  }
  assert.deepEqual(buffer, Buffer.from(JSON.stringify(largeDoc), "utf8"));
  const parsed = validateBackup(JSON.parse(buffer.toString("utf8")));
  assert.equal(parsed.images[0].base64.length, largeBase64.length);
  assert.equal(parsed.bookmarks[0].note, emojiNote);
});

test("export filename, cancellation detection, and error formatting", () => {
  const baseName = createBackupFileBaseName(new Date("2026-12-26T15:30:45.123Z"));
  assert.equal(baseName, "paperclip-backup-2026-12-26T15-30-45");
  assert.equal(baseName.endsWith(".json"), false);
  assert.equal(/[:.]/.test(baseName), false);

  assert.equal(
    isPickerCancelledError(new Error("The file picker was cancelled by the user")),
    true
  );
  assert.equal(
    isPickerCancelledError(new Error("File picking was cancelled by the user")),
    true
  );
  assert.equal(
    isPickerCancelledError(Object.assign(new Error("cancelled"), { code: "ERR_PICKER_CANCELLED" })),
    true
  );
  assert.equal(isPickerCancelledError(new Error("Permission denied")), false);

  assert.match(formatExportError(new Error("ENOSPC: no space left")), /storage space/i);
  assert.match(
    formatExportError(new Error("Location 'content://...' isn't writable.")),
    /permission denied/i
  );
  assert.match(
    formatExportError(new Error("The URI '...' is not a Storage Access Framework URI.")),
    /not supported/i
  );
  assert.match(formatExportError(new Error("Disk I/O failure")), /Disk I\/O failure/);
});

test("backupService avoids expo-file-system/legacy and BackupScreen logs [backup-export]", () => {
  const service = readFileSync(
    join(REPO_ROOT, "src/features/backup/services/backupService.ts"),
    "utf8"
  );
  const screen = readFileSync(
    join(REPO_ROOT, "src/features/backup/screens/BackupScreen.tsx"),
    "utf8"
  );
  assert.equal(service.includes("expo-file-system/legacy"), false);
  assert.equal(service.includes("Directory.pickDirectoryAsync()"), true);
  assert.equal(service.includes("directory.createFile("), true);
  assert.equal(screen.includes('console.warn("[backup-export]", error)'), true);
});
