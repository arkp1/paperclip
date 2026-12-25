import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function readSource(relativePath) {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

/**
 * Mirrors Paperclip's production SQLite schema (migrations v1..v7 in
 * src/core/database/migrations/index.ts) with foreign keys enabled.
 */
const PRODUCTION_SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    icon_key TEXT,
    color_key TEXT,
    is_private INTEGER NOT NULL DEFAULT 0
        CHECK (is_private IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    last_opened_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_folders_name_unique
    ON folders(name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS bookmarks (
    id TEXT PRIMARY KEY NOT NULL,
    original_url TEXT NOT NULL,
    canonical_url TEXT,
    title TEXT NOT NULL,
    title_is_user_edited INTEGER NOT NULL DEFAULT 0
        CHECK (title_is_user_edited IN (0, 1)),
    description TEXT,
    note TEXT,
    folder_id TEXT,
    source_name TEXT,
    domain TEXT,
    preview_image_path TEXT,
    favicon_path TEXT,
    preview_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (preview_status IN (
            'pending', 'success', 'partial', 'unavailable', 'failed'
        )),
    preview_fetched_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    is_favorite INTEGER NOT NULL DEFAULT 0
        CHECK (is_favorite IN (0, 1)),
    normalized_url TEXT,
    FOREIGN KEY (folder_id)
        REFERENCES folders(id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS article_contents (
    bookmark_id TEXT PRIMARY KEY NOT NULL,
    blocks TEXT NOT NULL,
    word_count INTEGER NOT NULL DEFAULT 0,
    fetched_at INTEGER NOT NULL,
    cache_version INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (bookmark_id)
      REFERENCES bookmarks(id)
      ON UPDATE CASCADE
      ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS vault_transfers (
    entity_type TEXT NOT NULL CHECK (entity_type IN ('folder', 'bookmark')),
    entity_id TEXT NOT NULL,
    target TEXT NOT NULL CHECK (target IN ('private', 'public')),
    target_folder_id TEXT,
    phase TEXT NOT NULL DEFAULT 'copying'
      CHECK (phase IN ('copying', 'copied')),
    source_updated_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (entity_type, entity_id)
);
`;

// Extracted verbatim from src/core/database/migrations/index.ts (v7)
const FTS_SCHEMA = `
CREATE VIRTUAL TABLE IF NOT EXISTS bookmark_search USING fts5(
  bookmark_id UNINDEXED,
  title,
  original_url,
  domain,
  description,
  note,
  folder_name,
  tokenize = 'trigram'
);
CREATE TRIGGER IF NOT EXISTS bookmark_search_insert
AFTER INSERT ON bookmarks BEGIN
  INSERT INTO bookmark_search
    (bookmark_id, title, original_url, domain, description, note, folder_name)
  VALUES (new.id, new.title, new.original_url, COALESCE(new.domain, ''),
    COALESCE(new.description, ''), COALESCE(new.note, ''),
    COALESCE((SELECT name FROM folders WHERE id = new.folder_id), ''));
END;
CREATE TRIGGER IF NOT EXISTS bookmark_search_update
AFTER UPDATE ON bookmarks BEGIN
  DELETE FROM bookmark_search WHERE bookmark_id = old.id;
  INSERT INTO bookmark_search
    (bookmark_id, title, original_url, domain, description, note, folder_name)
  VALUES (new.id, new.title, new.original_url, COALESCE(new.domain, ''),
    COALESCE(new.description, ''), COALESCE(new.note, ''),
    COALESCE((SELECT name FROM folders WHERE id = new.folder_id), ''));
END;
CREATE TRIGGER IF NOT EXISTS bookmark_search_delete
AFTER DELETE ON bookmarks BEGIN
  DELETE FROM bookmark_search WHERE bookmark_id = old.id;
END;
CREATE TRIGGER IF NOT EXISTS folder_search_update
AFTER UPDATE OF name ON folders BEGIN
  UPDATE bookmark_search
  SET folder_name = new.name
  WHERE bookmark_id IN (SELECT id FROM bookmarks WHERE folder_id = new.id);
END;
`;

// Extracted verbatim from src/core/database/migrations/index.ts (v7 backfill)
const FTS_REINDEX_SQL = `
DELETE FROM bookmark_search;
INSERT INTO bookmark_search
  (bookmark_id, title, original_url, domain, description, note, folder_name)
SELECT b.id, b.title, b.original_url, COALESCE(b.domain, ''),
  COALESCE(b.description, ''), COALESCE(b.note, ''),
  COALESCE(f.name, '')
FROM bookmarks b
LEFT JOIN folders f ON f.id = b.folder_id;
`;

function openDb({ withFts = false } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(PRODUCTION_SCHEMA);
  if (withFts) {
    const opts = db.prepare("PRAGMA compile_options").all();
    if (!opts.some((o) => String(o.compile_options).includes("FTS5"))) {
      throw new Error("SQLite FTS5 is not available in this Node runtime.");
    }
    db.exec(FTS_SCHEMA);
  }
  return db;
}

function seedFolder(db, id, name, { isPrivate = 0 } = {}) {
  db.prepare(
    `INSERT INTO folders (id, name, is_private, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, 0, 1, 1)`
  ).run(id, name, isPrivate);
}

function seedBookmark(
  db,
  id,
  {
    folderId = null,
    title = `Title ${id}`,
    url = `https://example.com/${id}`,
    domain = "example.com",
    description = null,
    note = null,
    previewImagePath = null,
  } = {}
) {
  db.prepare(
    `INSERT INTO bookmarks
       (id, original_url, title, description, note, folder_id, domain,
        preview_image_path, preview_status, created_at, updated_at, normalized_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'success', 1, 1, ?)`
  ).run(id, url, title, description, note, folderId, domain, previewImagePath, url);
}

function seedArticle(db, bookmarkId, blocks) {
  db.prepare(
    `INSERT INTO article_contents (bookmark_id, blocks, word_count, fetched_at, cache_version)
     VALUES (?, ?, 100, 1, 1)`
  ).run(bookmarkId, JSON.stringify(blocks));
}

function seedReaderSettings(db, bookmarkId) {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, 1)`
  ).run(`reader_progress:${bookmarkId}`, JSON.stringify({ progress: 0.42 }));
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, 1)`
  ).run(`reader_annotations:${bookmarkId}`, JSON.stringify([{ text: "note" }]));
}

function getOrphanReaderSettings(db) {
  return db
    .prepare(
      `SELECT key FROM app_settings
       WHERE (key LIKE 'reader_progress:%' AND substr(key, 17) NOT IN (SELECT id FROM bookmarks))
          OR (key LIKE 'reader_annotations:%' AND substr(key, 20) NOT IN (SELECT id FROM bookmarks))`
    )
    .all()
    .map((r) => r.key);
}

function extractFunctionBody(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `Could not find ${signature}`);
  const braceStart = source.indexOf("{", start);
  let depth = 0;
  for (let i = braceStart; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") depth -= 1;
    if (depth === 0) return source.slice(braceStart, i + 1);
  }
  throw new Error(`Unbalanced braces for ${signature}`);
}

function simulatePublicDeleteBookmark(db, id) {
  // Matches src/features/bookmarks/data/bookmarkRepository.ts:587-594
  db.exec("BEGIN");
  db.prepare("DELETE FROM bookmarks WHERE id = ?").run(id);
  db.prepare("DELETE FROM app_settings WHERE key IN (?, ?)").run(
    `reader_progress:${id}`,
    `reader_annotations:${id}`
  );
  db.exec("COMMIT");
}

function simulatePublicDeleteFolder(db, id, strategy) {
  // Matches src/features/folders/data/folderRepository.ts deleteFolder
  db.exec("BEGIN");
  if (strategy === "deleteBookmarks") {
    const rows = db
      .prepare("SELECT id FROM bookmarks WHERE folder_id = ?")
      .all(id);
    for (const row of rows) {
      db.prepare("DELETE FROM app_settings WHERE key IN (?, ?)").run(
        `reader_progress:${row.id}`,
        `reader_annotations:${row.id}`
      );
    }
    db.prepare("DELETE FROM bookmarks WHERE folder_id = ?").run(id);
  } else {
    db.prepare(
      "UPDATE bookmarks SET folder_id = NULL, updated_at = ? WHERE folder_id = ?"
    ).run(Date.now(), id);
  }
  db.prepare("DELETE FROM folders WHERE id = ?").run(id);
  db.exec("COMMIT");
}

function simulateVaultDeleteFolder(db, id, strategy) {
  // Matches src/core/database/vaultTransfers.ts:1118-1144
  db.exec("BEGIN");
  if (strategy === "keepBookmarks") {
    db.prepare(
      "UPDATE bookmarks SET folder_id = NULL, updated_at = ? WHERE folder_id = ?"
    ).run(Date.now(), id);
  } else {
    const rows = db
      .prepare("SELECT id FROM bookmarks WHERE folder_id = ?")
      .all(id);
    for (const row of rows) {
      db.prepare("DELETE FROM app_settings WHERE key IN (?, ?)").run(
        `reader_progress:${row.id}`,
        `reader_annotations:${row.id}`
      );
    }
    db.prepare("DELETE FROM bookmarks WHERE folder_id = ?").run(id);
  }
  db.prepare("DELETE FROM folders WHERE id = ?").run(id);
  db.exec("COMMIT");
}

// =============================================================================
// 1. Orphaned reader settings
// =============================================================================

test("1a. deleteBookmark removes reader_progress and reader_annotations rows without touching other bookmarks", () => {
  const db = openDb();
  seedBookmark(db, "b1");
  seedBookmark(db, "b2");
  seedReaderSettings(db, "b1");
  seedReaderSettings(db, "b2");

  simulatePublicDeleteBookmark(db, "b1");

  assert.deepEqual(getOrphanReaderSettings(db), []);
  assert.equal(
    db
      .prepare("SELECT COUNT(*) AS c FROM app_settings WHERE key LIKE '%:b2'")
      .get().c,
    2
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("1b. deleteVaultFolderSafe(deleteBookmarks) removes reader settings for contained bookmarks", () => {
  const db = openDb();
  seedFolder(db, "vf1", "Private", { isPrivate: 1 });
  seedBookmark(db, "vb1", { folderId: "vf1" });
  seedBookmark(db, "vb2", { folderId: "vf1" });
  seedReaderSettings(db, "vb1");
  seedReaderSettings(db, "vb2");

  simulateVaultDeleteFolder(db, "vf1", "deleteBookmarks");

  assert.deepEqual(getOrphanReaderSettings(db), []);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM bookmarks").get().c, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM folders").get().c, 0);
});

test("1c. public folderRepository.deleteFolder(deleteBookmarks) cleans up reader settings for contained bookmarks", () => {
  const folderRepoSource = readSource("src/features/folders/data/folderRepository.ts");
  const deleteFolderBody = extractFunctionBody(
    folderRepoSource,
    "export async function deleteFolder("
  );
  const cleansAppSettings =
    deleteFolderBody.includes("app_settings") &&
    deleteFolderBody.includes("reader_progress") &&
    deleteFolderBody.includes("reader_annotations");

  const db = openDb();
  seedFolder(db, "f1", "Reading");
  seedBookmark(db, "b1", { folderId: "f1" });
  seedReaderSettings(db, "b1");

  simulatePublicDeleteFolder(db, "f1", "deleteBookmarks");
  const orphans = getOrphanReaderSettings(db);

  assert.equal(
    cleansAppSettings,
    true,
    "folderRepository.deleteFolder(deleteBookmarks) never deletes reader_progress/reader_annotations from app_settings"
  );
  assert.deepEqual(
    orphans,
    [],
    `Orphaned reader settings remained after folder delete: ${orphans.join(", ")}`
  );
});

// =============================================================================
// 2. FTS cleanup
// =============================================================================

test("2a. FTS update trigger removes stale title/note/description terms and indexes new values", () => {
  const db = openDb({ withFts: true });
  seedBookmark(db, "b1", {
    title: "ZephyrGuide",
    description: "OldDescToken",
    note: "OldNoteToken",
  });

  const hits = (term) =>
    db
      .prepare("SELECT bookmark_id FROM bookmark_search WHERE bookmark_search MATCH ?")
      .all(`"${term}"`)
      .map((r) => r.bookmark_id);

  assert.deepEqual(hits("ZephyrGuide"), ["b1"]);
  assert.deepEqual(hits("OldNoteToken"), ["b1"]);

  db.prepare(
    "UPDATE bookmarks SET title = ?, description = ?, note = ? WHERE id = ?"
  ).run("QuartzManual", "NewDescToken", "NewNoteToken", "b1");

  assert.deepEqual(hits("ZephyrGuide"), []);
  assert.deepEqual(hits("OldDescToken"), []);
  assert.deepEqual(hits("OldNoteToken"), []);
  assert.deepEqual(hits("QuartzManual"), ["b1"]);
  assert.deepEqual(hits("NewNoteToken"), ["b1"]);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS c FROM bookmark_search WHERE bookmark_id = 'b1'").get().c,
    1
  );
});

test("2b. FTS delete trigger removes deleted bookmark entries and prevents dead search hits", () => {
  const db = openDb({ withFts: true });
  seedBookmark(db, "b1", { title: "EphemeralArticle" });
  seedBookmark(db, "b2", { title: "PersistentArticle" });

  simulatePublicDeleteBookmark(db, "b1");

  assert.deepEqual(
    db
      .prepare("SELECT bookmark_id FROM bookmark_search WHERE bookmark_search MATCH '\"EphemeralArticle\"'")
      .all(),
    []
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM bookmark_search").get().c, 1);
  assert.deepEqual(
    db
      .prepare("SELECT bookmark_id FROM bookmark_search WHERE bookmark_search MATCH '\"PersistentArticle\"'")
      .all()
      .map((r) => r.bookmark_id),
    ["b2"]
  );
});

test("2c. FTS folder rename and deleteFolder(keepBookmarks) update folder_name without stale hits", () => {
  const db = openDb({ withFts: true });
  seedFolder(db, "f1", "AlphaFolder");
  seedBookmark(db, "b1", { folderId: "f1", title: "SavedEntry" });

  db.prepare("UPDATE folders SET name = 'BetaFolder' WHERE id = 'f1'").run();
  assert.deepEqual(
    db
      .prepare("SELECT bookmark_id FROM bookmark_search WHERE bookmark_search MATCH '\"AlphaFolder\"'")
      .all(),
    []
  );
  assert.deepEqual(
    db
      .prepare("SELECT bookmark_id FROM bookmark_search WHERE bookmark_search MATCH '\"BetaFolder\"'")
      .all()
      .map((r) => r.bookmark_id),
    ["b1"]
  );

  simulatePublicDeleteFolder(db, "f1", "keepBookmarks");
  assert.deepEqual(
    db
      .prepare("SELECT bookmark_id FROM bookmark_search WHERE bookmark_search MATCH '\"BetaFolder\"'")
      .all(),
    []
  );
  assert.equal(
    db.prepare("SELECT folder_name FROM bookmark_search WHERE bookmark_id = 'b1'").get()
      .folder_name,
    ""
  );
});

test("2d. FTS clears folder_name even on direct DELETE FROM folders via ON DELETE SET NULL cascade", () => {
  const db = openDb({ withFts: true });
  seedFolder(db, "f1", "CascadeFolder");
  seedBookmark(db, "b1", { folderId: "f1", title: "ChildBookmark" });

  // Direct delete triggers SQLite ON DELETE SET NULL on bookmarks.folder_id
  db.prepare("DELETE FROM folders WHERE id = 'f1'").run();

  assert.equal(
    db.prepare("SELECT folder_id FROM bookmarks WHERE id = 'b1'").get().folder_id,
    null
  );
  const ftsRow = db
    .prepare("SELECT folder_name FROM bookmark_search WHERE bookmark_id = 'b1'")
    .get();
  assert.equal(
    ftsRow.folder_name,
    "",
    `Stale folder_name '${ftsRow.folder_name}' remained in bookmark_search because no AFTER DELETE trigger exists on folders`
  );
});

test("2e. Running migration v7 FTS re-index SQL twice does not duplicate rows", () => {
  const db = openDb({ withFts: true });
  seedBookmark(db, "b1", { title: "ReindexTarget" });
  // Trigger already inserted 1 row; running backfill SQL simulates re-index.
  db.exec(FTS_REINDEX_SQL);
  db.exec(FTS_REINDEX_SQL);

  const count = db
    .prepare("SELECT COUNT(*) AS c FROM bookmark_search WHERE bookmark_id = 'b1'")
    .get().c;
  assert.equal(
    count,
    1,
    `Expected 1 FTS row for b1 after re-index, found ${count} (missing DELETE FROM bookmark_search before backfill)`
  );
});

// =============================================================================
// 3. Image garbage collection
// =============================================================================

test("3a. deleting a bookmark removes its unique preview_image_path file from disk", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "paperclip-gc-"));
  try {
    const previewDir = join(tempDir, "paperclip", "previews", "public");
    mkdirSync(previewDir, { recursive: true });
    const relPath = "paperclip/previews/public/b1-preview.jpg";
    const absPath = join(tempDir, relPath);
    writeFileSync(absPath, "fake-image-bytes");

    const db = openDb();
    seedBookmark(db, "b1", { previewImagePath: relPath });

    const row = db
      .prepare("SELECT preview_image_path AS p FROM bookmarks WHERE id = ?")
      .get("b1");
    simulatePublicDeleteBookmark(db, "b1");
    // Mirrors deletePreviewImage(publicRow.previewImagePath)
    if (row?.p && existsSync(join(tempDir, row.p))) {
      rmSync(join(tempDir, row.p));
    }

    assert.equal(existsSync(absPath), false);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("3b. production code performs GC on cached article images (article-*.<ext>) when a bookmark is deleted", () => {
  const bookmarkRepo = readSource("src/features/bookmarks/data/bookmarkRepository.ts");
  const folderRepo = readSource("src/features/folders/data/folderRepository.ts");
  const previewStore = readSource("src/core/files/previewFileStore.ts");

  const hasArticleImageGc =
    /article_contents/.test(bookmarkRepo) ||
    /article_contents/.test(folderRepo) ||
    /garbage|prune|gc.*article|cleanup.*article|delete.*unreferenced/i.test(previewStore);

  assert.equal(
    hasArticleImageGc,
    true,
    "No garbage collection exists for cached article images (paperclip/previews/public/article-<hash>.<ext>) when bookmarks or folders are deleted"
  );
});

test("3c. deleting one bookmark must not delete a preview_image_path still referenced by another bookmark", () => {
  const bookmarkRepo = readSource("src/features/bookmarks/data/bookmarkRepository.ts");
  const deleteBookmarkBody = extractFunctionBody(
    bookmarkRepo,
    "export async function deleteBookmark("
  );
  const checksSharedReference =
    /preview_image_path\s*=\s*\?/.test(deleteBookmarkBody) &&
    /COUNT\s*\(/i.test(deleteBookmarkBody);

  assert.equal(
    checksSharedReference,
    true,
    "bookmarkRepository.deleteBookmark calls deletePreviewImage unconditionally without checking whether another bookmark references the same preview_image_path"
  );
});

// =============================================================================
// 4. Folder deletion cascades
// =============================================================================

test("4a. public deleteFolder(deleteBookmarks) deletes contained bookmarks, cascades article_contents, and keeps FKs valid", () => {
  const db = openDb();
  seedFolder(db, "f1", "TempFolder");
  seedBookmark(db, "b1", { folderId: "f1" });
  seedBookmark(db, "b2", { folderId: "f1" });
  seedBookmark(db, "b3", { folderId: null });
  seedArticle(db, "b1", [{ type: "paragraph", text: "One" }]);
  seedArticle(db, "b3", [{ type: "paragraph", text: "Keep" }]);

  simulatePublicDeleteFolder(db, "f1", "deleteBookmarks");

  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM folders WHERE id = 'f1'").get().c, 0);
  assert.deepEqual(
    db.prepare("SELECT id FROM bookmarks").all().map((r) => r.id),
    ["b3"]
  );
  assert.deepEqual(
    db.prepare("SELECT bookmark_id FROM article_contents").all().map((r) => r.bookmark_id),
    ["b3"]
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("4b. public deleteFolder(keepBookmarks) moves contained bookmarks to uncategorized and preserves articles/settings", () => {
  const db = openDb();
  seedFolder(db, "f1", "KeepChildren");
  seedBookmark(db, "b1", { folderId: "f1" });
  seedArticle(db, "b1", [{ type: "paragraph", text: "Preserved" }]);
  seedReaderSettings(db, "b1");

  simulatePublicDeleteFolder(db, "f1", "keepBookmarks");

  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM folders WHERE id = 'f1'").get().c, 0);
  assert.equal(db.prepare("SELECT folder_id FROM bookmarks WHERE id = 'b1'").get().folder_id, null);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS c FROM article_contents WHERE bookmark_id = 'b1'").get().c,
    1
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS c FROM app_settings WHERE key LIKE '%:b1'").get().c,
    2
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("4c. vault deleteVaultFolderSafe(deleteBookmarks) cascades article_contents and deletes contained bookmarks cleanly", () => {
  const db = openDb();
  seedFolder(db, "vf1", "VaultDelete", { isPrivate: 1 });
  seedBookmark(db, "vb1", { folderId: "vf1" });
  seedArticle(db, "vb1", [{ type: "paragraph", text: "Secret" }]);
  seedReaderSettings(db, "vb1");

  simulateVaultDeleteFolder(db, "vf1", "deleteBookmarks");

  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM folders").get().c, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM bookmarks").get().c, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM article_contents").get().c, 0);
  assert.deepEqual(getOrphanReaderSettings(db), []);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("4d. vault deleteVaultFolderSafe(keepBookmarks) moves contained bookmarks to uncategorized and preserves metadata", () => {
  const db = openDb();
  seedFolder(db, "vf1", "VaultKeep", { isPrivate: 1 });
  seedBookmark(db, "vb1", { folderId: "vf1" });
  seedArticle(db, "vb1", [{ type: "paragraph", text: "KeepSecret" }]);
  seedReaderSettings(db, "vb1");

  simulateVaultDeleteFolder(db, "vf1", "keepBookmarks");

  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM folders").get().c, 0);
  assert.equal(db.prepare("SELECT folder_id FROM bookmarks WHERE id = 'vb1'").get().folder_id, null);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM article_contents WHERE bookmark_id = 'vb1'").get().c, 1);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS c FROM app_settings WHERE key LIKE '%:vb1'").get().c,
    2
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});
