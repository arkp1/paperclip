import { Platform } from "react-native";
import { Directory, File, FileMode, Paths } from "expo-file-system";

import { getDatabase } from "@/core/database/database";
import { bumpLibraryRevision } from "@/core/database/libraryRevision";
import {
  PUBLIC_BOOKMARK_TRANSFER_FILTER,
  PUBLIC_FOLDER_TRANSFER_FILTER,
} from "@/core/database/vaultTransferState";
import { refreshBookmarkPreview } from "@/features/bookmarks/services/previewService";
import { tryDeletePreviewImage } from "@/core/files/previewFileStore";
import { validateFolderName } from "@/features/folders/validation";
import {
  normalizeUrlForComparison,
  validateHttpUrl,
} from "@/shared/utils/url";
import {
  BACKUP_FORMAT,
  BACKUP_HIGHLIGHTS_VERSION,
  BACKUP_VERSION,
  IMAGE_EXTENSIONS,
  MAX_BACKUP_CHARACTERS,
  MAX_IMAGE_BASE64_CHARACTERS,
  MAX_TOTAL_IMAGE_BYTES,
  SAFE_ID_PATTERN,
  createBackupFileBaseName,
  encodeUtf8,
  isPickerCancelledError,
  isValidReaderAnnotation,
  iterateBackupJsonChunks,
  sliceStringSafely,
  validateBackup,
  type BackupDocument,
  type BackupImage,
} from "./backupFormat";

export type { BackupDocument };

export type BackupSummary = {
  folders: number;
  bookmarks: number;
  images: number;
};

export type PickedBackup = {
  document: BackupDocument;
  counts: BackupSummary;
};

const PREVIEW_DIRECTORY_SEGMENTS = [
  "paperclip",
  "previews",
  "public",
] as const;

const ANNOTATION_KEY_PREFIX = "reader_annotations:";

/**
 * Exports public folders, bookmarks, highlights, and cached preview images as
 * a versioned JSON file. Locked/private content is never included.
 */
export async function exportLibraryBackup(): Promise<BackupSummary | null> {
  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (isPickerCancelledError(error)) {
      return null;
    }
    throw error;
  }

  const database = await getDatabase();
  const folderRows = await database.getAllAsync<Record<string, unknown>>(
    `SELECT id, name, icon_key AS iconKey, color_key AS colorKey,
            is_private AS isPrivate, sort_order AS sortOrder,
            last_opened_at AS lastOpenedAt, created_at AS createdAt,
            updated_at AS updatedAt
     FROM folders f
     WHERE f.is_private = 0
       AND ${PUBLIC_FOLDER_TRANSFER_FILTER}
     ORDER BY f.sort_order ASC, f.name COLLATE NOCASE ASC`
  );

  const bookmarkRows = await database.getAllAsync<Record<string, unknown>>(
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
             AND ${PUBLIC_FOLDER_TRANSFER_FILTER}
         )
       )
       AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}
     ORDER BY b.created_at ASC`
  );

  const exportedBookmarkIds = new Set<string>();
  const images: BackupImage[] = [];
  for (const row of bookmarkRows) {
    const bookmarkId = typeof row.id === "string" ? row.id : null;
    if (bookmarkId) {
      exportedBookmarkIds.add(bookmarkId);
    }
    const previewImagePath =
      typeof row.previewImagePath === "string" ? row.previewImagePath : null;
    if (!bookmarkId || !previewImagePath) {
      continue;
    }

    const extension = extensionFromPath(previewImagePath);
    if (!extension) {
      continue;
    }

    try {
      const imageFile = new File(Paths.document, previewImagePath);
      if (!imageFile.exists) {
        continue;
      }
      const base64 = await imageFile.base64();
      if (base64.length > MAX_IMAGE_BASE64_CHARACTERS) {
        console.warn(
          "[backup-export]",
          `Skipped oversized preview for ${bookmarkId} (${base64.length} base64 chars).`
        );
        continue;
      }
      images.push({ bookmarkId, extension, base64 });
    } catch (previewError) {
      // A missing or unreadable preview does not block the library export.
      console.warn(
        "[backup-export]",
        `Could not read preview for ${bookmarkId}.`,
        previewError
      );
    }
  }

  const annotations: Record<string, Record<string, unknown>[]> = {};
  if (exportedBookmarkIds.size > 0) {
    const annotationRows = await database.getAllAsync<{
      key: string;
      value: string;
    }>(
      "SELECT key, value FROM app_settings WHERE substr(key, 1, ?) = ?",
      ANNOTATION_KEY_PREFIX.length,
      ANNOTATION_KEY_PREFIX
    );
    for (const row of annotationRows) {
      const bookmarkId = row.key.slice(ANNOTATION_KEY_PREFIX.length);
      if (!exportedBookmarkIds.has(bookmarkId)) {
        continue;
      }
      try {
        const parsed: unknown = JSON.parse(row.value);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const validEntries = parsed.filter(isValidReaderAnnotation);
          if (validEntries.length !== parsed.length) {
            console.warn(
              "[backup-export]",
              `Skipped ${parsed.length - validEntries.length} malformed annotation(s) for ${bookmarkId}.`
            );
          }
          if (validEntries.length > 0) {
            annotations[bookmarkId] = validEntries;
          }
        }
      } catch (annotationError) {
        console.warn(
          "[backup-export]",
          `Skipped malformed annotations for ${bookmarkId}.`,
          annotationError
        );
      }
    }
  }

  const hasAnnotations = Object.keys(annotations).length > 0;
  const document: BackupDocument = {
    format: BACKUP_FORMAT,
    version: hasAnnotations ? BACKUP_HIGHLIGHTS_VERSION : BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    scope: "public",
    folders: folderRows,
    bookmarks: bookmarkRows,
    images,
    ...(hasAnnotations ? { annotations } : {}),
  };

  let totalCharacters = 0;
  for (const fragment of iterateBackupJsonChunks(document)) {
    totalCharacters += fragment.length;
    if (totalCharacters > MAX_BACKUP_CHARACTERS) {
      throw new Error("This backup is too large to import.");
    }
  }

  // Android DocumentFile.createFile() derives `.json` from the MIME type;
  // iOS uses the supplied filename verbatim and ignores the MIME argument.
  const fileBaseName = createBackupFileBaseName();
  const exportFileName =
    Platform.OS === "ios" ? `${fileBaseName}.json` : fileBaseName;
  const targetFile = directory.createFile(exportFileName, "application/json");
  const bytesWritten = await writeBackupDocumentToFile(targetFile, document);
  console.info(
    "[backup-export]",
    `Exported ${bookmarkRows.length} links, ${folderRows.length} folders, ${images.length} images (${bytesWritten} bytes).`
  );

  return {
    folders: folderRows.length,
    bookmarks: bookmarkRows.length,
    images: images.length,
  };
}

async function writeBackupDocumentToFile(
  targetFile: File,
  document: BackupDocument
): Promise<number> {
  let bytesWritten = 0;
  let handle: ReturnType<File["open"]> | null = null;
  try {
    handle = targetFile.open(FileMode.WriteOnly);
    for (const fragment of iterateBackupJsonChunks(document)) {
      for (const slice of sliceStringSafely(fragment)) {
        const bytes = encodeUtf8(slice);
        if (bytes.byteLength === 0) {
          continue;
        }
        await handle.writeBytes(bytes);
        bytesWritten += bytes.byteLength;
      }
    }
    const handleToClose = handle;
    handle = null;
    handleToClose.close();
    return bytesWritten;
  } catch (streamError) {
    if (handle) {
      try {
        handle.close();
      } catch {
        // Ignore secondary close errors while handling an earlier failure.
      }
      handle = null;
    }

    // Some document providers reject openFileDescriptor("w") before any bytes
    // are written. Retry once via ContentResolver.openOutputStream("w").
    if (bytesWritten === 0) {
      console.warn(
        "[backup-export]",
        "FileHandle write unavailable; retrying with single output stream write.",
        streamError
      );
      try {
        let fullJson = "";
        for (const fragment of iterateBackupJsonChunks(document)) {
          fullJson += fragment;
        }
        targetFile.write(fullJson);
        return encodeUtf8(fullJson).byteLength;
      } catch (fallbackError) {
        cleanupPartialFile(targetFile);
        throw fallbackError;
      }
    }

    cleanupPartialFile(targetFile);
    throw streamError;
  }
}

function cleanupPartialFile(targetFile: File): void {
  try {
    if (targetFile.exists) {
      targetFile.delete();
    }
  } catch (cleanupError) {
    console.warn(
      "[backup-export]",
      "Could not remove incomplete backup file.",
      cleanupError
    );
  }
}

/**
 * Lets the user choose a JSON backup file without broad storage permissions.
 */
export async function pickBackupFile(): Promise<PickedBackup | null> {
  const picked = await File.pickFileAsync({
    mimeTypes: ["application/json"],
  });

  if (picked.canceled) {
    return null;
  }

  const text = await picked.result.text();
  if (text.length > MAX_BACKUP_CHARACTERS) {
    throw new Error("This backup is too large to import.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("This file is not a valid backup.");
  }

  const document = validateBackup(parsed);
  const database = await getDatabase();
  const existingFolders = await database.getAllAsync<{
    id: string;
    name: string;
  }>("SELECT id, name FROM folders");
  const existingBookmarkRows = await database.getAllAsync<{ id: string }>(
    "SELECT id FROM bookmarks"
  );
  const counts = countImportableRecords(document, {
    folderIds: existingFolders.map((row) => row.id),
    folderNames: existingFolders.map((row) => row.name.trim().toLowerCase()),
    bookmarkIds: existingBookmarkRows.map((row) => row.id),
  });
  return {
    document,
    counts,
  };
}

function countImportableRecords(
  document: BackupDocument,
  existing: {
    folderIds: Iterable<string>;
    folderNames: Iterable<string>;
    bookmarkIds: Iterable<string>;
  }
): BackupSummary {
  const existingFolderIds = new Set(existing.folderIds);
  const existingNames = new Set(existing.folderNames);
  const existingBookmarkIds = new Set(existing.bookmarkIds);
  const imagesByBookmark = new Map<string, BackupImage>();
  for (const image of document.images) {
    if (!imagesByBookmark.has(image.bookmarkId)) {
      imagesByBookmark.set(image.bookmarkId, image);
    }
  }

  const counts: BackupSummary = { folders: 0, bookmarks: 0, images: 0 };

  for (const folder of document.folders) {
    const id = readId(folder.id);
    const rawName = readString(folder.name);
    const nameValidation = rawName ? validateFolderName(rawName) : null;
    const name = nameValidation?.valid ? nameValidation.name : null;
    if (
      !id ||
      !name ||
      existingFolderIds.has(id) ||
      existingNames.has(name.toLowerCase())
    ) {
      continue;
    }
    existingFolderIds.add(id);
    existingNames.add(name.trim().toLowerCase());
    counts.folders += 1;
  }

  let totalImageBytes = 0;
  for (const bookmark of document.bookmarks) {
    const id = readId(bookmark.id);
    const originalUrl = readString(bookmark.originalUrl);
    const title = readString(bookmark.title);
    if (
      !id ||
      !originalUrl ||
      !title ||
      !validateHttpUrl(originalUrl).valid ||
      existingBookmarkIds.has(id)
    ) {
      continue;
    }
    existingBookmarkIds.add(id);
    counts.bookmarks += 1;

    const image = imagesByBookmark.get(id);
    const imageExtension = image?.extension.toLowerCase() ?? null;
    if (!image || !imageExtension || !IMAGE_EXTENSIONS.has(imageExtension)) {
      continue;
    }
    try {
      const bytes = decodeBase64(image.base64);
      if (
        matchesImageSignature(bytes, imageExtension) &&
        totalImageBytes + bytes.byteLength <= MAX_TOTAL_IMAGE_BYTES
      ) {
        totalImageBytes += bytes.byteLength;
        counts.images += 1;
      }
    } catch {
      // Unreadable images are skipped during apply.
    }
  }

  return counts;
}

/**
 * Merge-imports a validated backup. Existing IDs and folder-name conflicts are
 * skipped; bookmarks whose folder was not imported fall back to Uncategorized.
 */
export async function applyBackup(
  document: BackupDocument
): Promise<BackupSummary> {
  const database = await getDatabase();
  const inserted = { folders: 0, bookmarks: 0, images: 0 };
  const existingFolders = await database.getAllAsync<{
    id: string;
    name: string;
  }>("SELECT id, name FROM folders");
  const existingFolderIds = new Set(existingFolders.map((row) => row.id));
  const existingNames = new Set(
    existingFolders.map((row) => row.name.trim().toLowerCase())
  );
  const existingBookmarkIds = new Set(
    (
      await database.getAllAsync<{ id: string }>("SELECT id FROM bookmarks")
    ).map((row) => row.id)
  );
  const existingNormalizedUrls = new Set(
    (
      await database.getAllAsync<{ normalizedUrl: string }>(
        "SELECT normalized_url AS normalizedUrl FROM bookmarks WHERE normalized_url IS NOT NULL"
      )
    ).map((row) => row.normalizedUrl)
  );
  const validFolderIds = new Set<string>();
  const needsPreviewRefresh: string[] = [];
  const imagesByBookmark = new Map<string, BackupImage>();
  for (const image of document.images) {
    if (!imagesByBookmark.has(image.bookmarkId)) {
      imagesByBookmark.set(image.bookmarkId, image);
    }
  }

  // Stage image files before the DB transaction. On rollback, all staged files
  // are removed so the filesystem cannot be left with unreferenced previews.
  const preparedPreviewPaths = new Map<string, string | null>();
  const writtenPreviewPaths = new Set<string>();
  const preparedBookmarkIds = new Set<string>();
  let totalImageBytes = 0;

  for (const bookmark of document.bookmarks) {
    const id = readId(bookmark.id);
    const originalUrl = readString(bookmark.originalUrl);
    const title = readString(bookmark.title);
    if (
      !id ||
      !originalUrl ||
      !title ||
      !validateHttpUrl(originalUrl).valid ||
      existingBookmarkIds.has(id) ||
      preparedBookmarkIds.has(id)
    ) {
      continue;
    }
    preparedBookmarkIds.add(id);

    const image = imagesByBookmark.get(id);
    const imageExtension = image?.extension.toLowerCase() ?? null;
    if (!image || !imageExtension || !IMAGE_EXTENSIONS.has(imageExtension)) {
      preparedPreviewPaths.set(id, null);
      continue;
    }

    try {
      const bytes = decodeBase64(image.base64);
      if (!matchesImageSignature(bytes, imageExtension)) {
        throw new Error("Preview image content does not match its extension.");
      }
      if (totalImageBytes + bytes.byteLength > MAX_TOTAL_IMAGE_BYTES) {
        preparedPreviewPaths.set(id, null);
        continue;
      }
      const previewPath = await writeImportedPreviewImage(
        id,
        imageExtension,
        bytes
      );
      totalImageBytes += bytes.byteLength;
      writtenPreviewPaths.add(previewPath);
      preparedPreviewPaths.set(id, previewPath);
    } catch {
      preparedPreviewPaths.set(id, null);
    }
  }

  let committed = false;
  try {
    await database.withTransactionAsync(async () => {
    for (const folder of document.folders) {
      const id = readId(folder.id);
      const rawName = readString(folder.name);
      const nameValidation = rawName ? validateFolderName(rawName) : null;
      const name = nameValidation?.valid ? nameValidation.name : null;
      if (
        !id ||
        !name ||
        existingFolderIds.has(id) ||
        existingNames.has(name.toLowerCase())
      ) {
        continue;
      }

      await database.runAsync(
        `INSERT OR IGNORE INTO folders
          (id, name, icon_key, color_key, is_private, sort_order,
           last_opened_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        id,
        name,
        readString(folder.iconKey),
        readString(folder.colorKey),
        readNumber(folder.sortOrder) ?? 0,
        readNumber(folder.lastOpenedAt),
        readNumber(folder.createdAt) ?? Date.now(),
        readNumber(folder.updatedAt) ?? Date.now()
      );
      existingFolderIds.add(id);
      existingNames.add(name.trim().toLowerCase());
      validFolderIds.add(id);
      inserted.folders += 1;
    }

    for (const bookmark of document.bookmarks) {
      const id = readId(bookmark.id);
      const originalUrl = readString(bookmark.originalUrl);
      const title = readString(bookmark.title);
      if (
        !id ||
        !originalUrl ||
        !title ||
        !validateHttpUrl(originalUrl).valid ||
        existingBookmarkIds.has(id)
      ) {
        continue;
      }

      const folderId = readId(bookmark.folderId);
      const targetFolder =
        folderId && (validFolderIds.has(folderId) || existingFolderIds.has(folderId))
          ? folderId
          : null;
      const previewImagePath = preparedPreviewPaths.get(id) ?? null;

      const normalized = normalizeUrlForComparison(originalUrl);
      const normalizedUrl = existingNormalizedUrls.has(normalized)
        ? null
        : normalized;

      const result = await database.runAsync(
        `INSERT OR IGNORE INTO bookmarks
          (id, original_url, normalized_url, canonical_url, title,
           title_is_user_edited, description, note, folder_id, source_name,
           domain, preview_image_path, favicon_path, preview_status,
           preview_fetched_at, is_favorite, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        originalUrl,
        normalizedUrl,
        readString(bookmark.canonicalUrl),
        title,
        readBooleanInt(bookmark.titleIsUserEdited),
        readString(bookmark.description),
        readString(bookmark.note),
        targetFolder,
        readString(bookmark.sourceName),
        readString(bookmark.domain),
        previewImagePath,
        null,
        previewImagePath
          ? "success"
          : normalizePreviewStatus(readString(bookmark.previewStatus)),
        readNumber(bookmark.previewFetchedAt),
        readBooleanInt(bookmark.isFavorite),
        readNumber(bookmark.createdAt) ?? Date.now(),
        readNumber(bookmark.updatedAt) ?? Date.now()
      );
      if (result.changes === 0) {
        if (previewImagePath) {
          tryDeletePreviewImage(previewImagePath);
          writtenPreviewPaths.delete(previewImagePath);
        }
        continue;
      }
      existingBookmarkIds.add(id);
      if (normalizedUrl !== null) {
        existingNormalizedUrls.add(normalizedUrl);
      }
      const bookmarkAnnotations = document.annotations?.[id];
      if (bookmarkAnnotations && bookmarkAnnotations.length > 0) {
        await database.runAsync(
          `INSERT OR IGNORE INTO app_settings (key, value, updated_at)
           VALUES (?, ?, ?)`,
          `${ANNOTATION_KEY_PREFIX}${id}`,
          JSON.stringify(bookmarkAnnotations),
          Date.now()
        );
      }
      inserted.bookmarks += 1;
      if (previewImagePath) {
        inserted.images += 1;
      } else {
        needsPreviewRefresh.push(id);
      }
    }
    });
    committed = true;
  } finally {
    if (!committed) {
      for (const previewPath of writtenPreviewPaths) {
        tryDeletePreviewImage(previewPath);
      }
    }
  }

  // Advance revision only after commit so concurrent reloads cannot mark
  // pre-commit data as fresh.
  if (inserted.folders > 0 || inserted.bookmarks > 0) {
    bumpLibraryRevision();
  }

  for (const bookmarkId of needsPreviewRefresh) {
    void refreshBookmarkPreview(bookmarkId).catch(() => {
      // The import succeeded; preview enrichment can retry later.
    });
  }

  return inserted;
}

async function writeImportedPreviewImage(
  bookmarkId: string,
  extension: string,
  bytes: Uint8Array
): Promise<string> {
  const directory = new Directory(Paths.document, ...PREVIEW_DIRECTORY_SEGMENTS);
  directory.create({ intermediates: true, idempotent: true });
  const filename = `${bookmarkId}-import-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${extension}`;
  const file = new File(directory, filename);
  try {
    file.create({ intermediates: true });
    await file.write(bytes);
    if (!file.exists || file.size === 0) {
      throw new Error("Preview image was not written.");
    }
    return `${PREVIEW_DIRECTORY_SEGMENTS.join("/")}/${filename}`;
  } catch (error) {
    try {
      if (file.exists) {
        file.delete();
      }
    } catch {
      // Best-effort cleanup of a partially written import file.
    }
    throw error;
  }
}

function readId(value: unknown): string | null {
  return typeof value === "string" && SAFE_ID_PATTERN.test(value) ? value : null;
}

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readBooleanInt(value: unknown): number {
  return value === true || value === 1 ? 1 : 0;
}

function normalizePreviewStatus(value: string | null): string {
  return value === "success" ||
    value === "partial" ||
    value === "unavailable" ||
    value === "failed"
    ? value
    : "pending";
}

function extensionFromPath(path: string): string | null {
  const extension = path.split(".").pop()?.toLowerCase();
  return extension && IMAGE_EXTENSIONS.has(extension) ? extension : null;
}

/**
 * Rejects preview payloads whose magic bytes do not match the declared
 * extension before anything is written to app storage.
 */
function matchesImageSignature(bytes: Uint8Array, extension: string): boolean {
  if (bytes.length < 12) {
    return false;
  }

  if (extension === "jpg" || extension === "jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (extension === "png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (extension === "gif") {
    return (
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      (bytes[3] === 0x38 && (bytes[4] === 0x37 || bytes[4] === 0x39)) &&
      bytes[5] === 0x61
    );
  }
  if (extension === "webp") {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (extension === "avif") {
    return (
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    );
  }

  return false;
}

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function decodeBase64(input: string): Uint8Array {
  const payload = input.includes(",") ? input.slice(input.indexOf(",") + 1) : input;
  const clean = payload.replace(/[^A-Za-z0-9+/=]/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const output = new Uint8Array(Math.max(0, (clean.length * 3) / 4 - padding));
  let buffer = 0;
  let bits = 0;
  let index = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (!char || char === "=") {
      break;
    }
    const value = BASE64_ALPHABET.indexOf(char);
    if (value < 0) {
      continue;
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output[index] = (buffer >> bits) & 0xff;
      index += 1;
    }
  }

  return output.slice(0, index);
}

