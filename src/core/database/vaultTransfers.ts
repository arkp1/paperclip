import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";

import { getDatabase } from "@/core/database/database";
import { bumpLibraryRevision } from "@/core/database/libraryRevision";
import { getPrivateVault } from "@/core/database/privateVault";
import { withPrivacyWriteLock } from "@/core/database/privacyWriteLock";
import { deletePreviewImage, tryDeletePreviewImage } from "@/core/files/previewFileStore";
import {
  queuePendingCleanupFiles,
  removePendingCleanupFiles,
} from "@/core/database/legacyPrivateDataCleanup";
import { createId } from "@/core/utils/id";
import { normalizeUrlForComparison } from "@/shared/utils/url";
import {
  beginBookmarkTransfer,
  beginFolderTransfer,
  clearAllTransfers,
  completeBookmarkTransfer,
  completeFolderTransfer,
  listPendingTransfers,
} from "@/core/database/vaultTransferState";
import {
  FolderNotFoundError,
} from "@/features/folders/errors";
import type { FolderDeleteStrategy } from "@/features/folders/types";

type PublicFolderRow = {
  id: string;
  name: string;
  iconKey: string | null;
  colorKey: string | null;
  sortOrder: number;
  lastOpenedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

type PublicBookmarkRow = {
  id: string;
  originalUrl: string;
  canonicalUrl: string | null;
  title: string;
  titleIsUserEdited: number;
  description: string | null;
  note: string | null;
  folderId: string | null;
  sourceName: string | null;
  domain: string | null;
  faviconPath: string | null;
  previewStatus: string;
  isFavorite: number;
  createdAt: number;
  updatedAt: number;
  previewImagePath: string | null;
};

type VaultBookmarkRow = Omit<PublicBookmarkRow, "previewImagePath"> & {
  previewDataUri: string | null;
};

type ArticleRow = {
  blocks: string;
  wordCount: number;
  fetchedAt: number;
  cacheVersion: number;
};

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
};

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

function mimeFromPath(path: string): string {
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
}

function bytesToBase64(bytes: Uint8Array): string {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] ?? 0;
    const b = bytes[index + 1] ?? 0;
    const c = bytes[index + 2] ?? 0;
    output += alphabet[a >> 2];
    output += alphabet[((a & 3) << 4) | (b >> 4)];
    output += index + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : "=";
    output += index + 2 < bytes.length ? alphabet[c & 63] : "=";
  }
  return output;
}

function base64ToBytes(value: string): Uint8Array {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, "");
  const output: number[] = [];
  for (let index = 0; index < clean.length; index += 4) {
    const a = alphabet.indexOf(clean[index] ?? "A");
    const b = alphabet.indexOf(clean[index + 1] ?? "A");
    const c = clean[index + 2] === "=" ? 0 : alphabet.indexOf(clean[index + 2] ?? "A");
    const d = clean[index + 3] === "=" ? 0 : alphabet.indexOf(clean[index + 3] ?? "A");
    output.push((a << 2) | (b >> 4));
    if (clean[index + 2] !== "=") {
      output.push(((b & 15) << 4) | (c >> 2));
    }
    if (clean[index + 3] !== "=") {
      output.push(((c & 3) << 6) | d);
    }
  }
  return new Uint8Array(output);
}

async function readPreviewDataUri(
  relativePath: string | null
): Promise<string | null> {
  if (!relativePath) {
    return null;
  }
  try {
    const file = new File(Paths.document, relativePath);
    if (!file.exists) {
      return null;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    return `data:${mimeFromPath(relativePath)};base64,${bytesToBase64(bytes)}`;
  } catch (error) {
    throw new Error(
      `Could not read the private preview asset: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

async function writePreviewDataUri(
  bookmarkId: string,
  dataUri: string | null,
  onCreated?: (relativePath: string) => void
): Promise<string | null> {
  if (!dataUri) {
    return null;
  }
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUri);
  if (!match) {
    throw new Error("The private preview asset is malformed.");
  }
  const mime = match[1] ?? "application/octet-stream";
  const extension = EXTENSION_BY_MIME[mime] ?? "img";
  const directory = Paths.document;
  const attempt = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const relativePath = `paperclip/previews/public/${bookmarkId}-${attempt}.${extension}`;
  try {
    const file = new File(directory, relativePath);
    file.create({ intermediates: true, overwrite: true });
    // Track the file before writing so a partial write can be rolled back.
    onCreated?.(relativePath);
    await file.write(base64ToBytes(match[2] ?? ""));
    return relativePath;
  } catch (error) {
    throw new Error(
      `Could not write the restored preview asset: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

async function readArticle(
  database: Awaited<ReturnType<typeof getDatabase>>,
  bookmarkId: string
): Promise<ArticleRow | null> {
  return database.getFirstAsync<ArticleRow>(
    `SELECT blocks, word_count AS wordCount, fetched_at AS fetchedAt,
            cache_version AS cacheVersion
     FROM article_contents WHERE bookmark_id = ?`,
    bookmarkId
  );
}

async function readSetting(
  database: Awaited<ReturnType<typeof getDatabase>>,
  key: string
): Promise<{ value: string; updatedAt: number } | null> {
  const row = await database.getFirstAsync<{
    value: string;
    updatedAt: number;
  }>("SELECT value, updated_at AS updatedAt FROM app_settings WHERE key = ?", key);
  return row ?? null;
}

async function copyPublicBookmarkToVault(
  vault: Awaited<ReturnType<typeof getPrivateVault>>,
  bookmark: PublicBookmarkRow,
  previewDataUri: string | null
): Promise<void> {
  await vault.runAsync(
    `INSERT INTO bookmarks
     (id, original_url, canonical_url, title, title_is_user_edited, description,
      note, folder_id, source_name, domain, favicon_path, preview_status,
      preview_data_uri, is_favorite, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       original_url = excluded.original_url,
       canonical_url = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.canonical_url ELSE excluded.canonical_url END,
       title = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.title ELSE excluded.title END,
       title_is_user_edited = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.title_is_user_edited ELSE excluded.title_is_user_edited END,
       description = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.description ELSE excluded.description END,
       note = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.note ELSE excluded.note END,
       folder_id = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.folder_id ELSE excluded.folder_id END,
       source_name = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.source_name ELSE excluded.source_name END,
       domain = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.domain ELSE excluded.domain END,
       favicon_path = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.favicon_path ELSE excluded.favicon_path END,
       preview_status = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.preview_status ELSE excluded.preview_status END,
       preview_data_uri = COALESCE(excluded.preview_data_uri, preview_data_uri),
       is_favorite = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.is_favorite ELSE excluded.is_favorite END,
       updated_at = MAX(bookmarks.updated_at, excluded.updated_at)`,
    bookmark.id,
    bookmark.originalUrl,
    bookmark.canonicalUrl,
    bookmark.title,
    bookmark.titleIsUserEdited,
    bookmark.description,
    bookmark.note,
    bookmark.folderId,
    bookmark.sourceName,
    bookmark.domain,
    bookmark.faviconPath,
    bookmark.previewStatus,
    previewDataUri,
    bookmark.isFavorite,
    bookmark.createdAt,
    bookmark.updatedAt
  );

  const article = await readArticle(await getDatabase(), bookmark.id);
  if (article) {
    await vault.runAsync(
      `INSERT INTO article_contents
       (bookmark_id, blocks, word_count, fetched_at, cache_version)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(bookmark_id) DO UPDATE SET
         blocks = excluded.blocks,
         word_count = excluded.word_count,
         fetched_at = excluded.fetched_at,
         cache_version = excluded.cache_version`,
      bookmark.id,
      stripPublicImageSources(article.blocks),
      article.wordCount,
      article.fetchedAt,
      article.cacheVersion
    );
  }

  const main = await getDatabase();
  for (const prefix of ["reader_progress", "reader_annotations"]) {
    const key = `${prefix}:${bookmark.id}`;
    const setting = await readSetting(main, key);
    if (setting) {
      await vault.runAsync(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = CASE WHEN app_settings.updated_at > excluded.updated_at
                        THEN app_settings.value ELSE excluded.value END,
           updated_at = MAX(app_settings.updated_at, excluded.updated_at)`,
        key,
        setting.value,
        setting.updatedAt
      );
    }
  }
}

/**
 * Article images are cached in the public document directory. Vault rows must
 * never reference those files, otherwise a private article leaks plaintext
 * images on disk. The image URL remains, so the reader can still show remote
 * images while online.
 */
function stripPublicImageSources(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return raw;
    }
    return JSON.stringify(
      parsed.map((block) => {
        if (typeof block !== "object" || block === null) {
          return block;
        }
        const record = block as Record<string, unknown>;
        if (record.type !== "image") {
          return record;
        }
        const copy = { ...record };
        delete copy.localSrc;
        return copy;
      })
    );
  } catch {
    return raw;
  }
}

export async function movePublicFolderToVaultSafe(
  folderId: string,
  allowLegacyPrivateSource = false
): Promise<void> {
  const main = await getDatabase();
  const folder = await main.getFirstAsync<PublicFolderRow>(
    `SELECT id, name, icon_key AS iconKey, color_key AS colorKey,
            sort_order AS sortOrder, last_opened_at AS lastOpenedAt,
            created_at AS createdAt, updated_at AS updatedAt
     FROM folders WHERE id = ?${allowLegacyPrivateSource ? "" : " AND is_private = 0"}`,
    folderId
  );
  if (!folder) {
    throw new FolderNotFoundError();
  }
  const bookmarks = await main.getAllAsync<PublicBookmarkRow>(
    `SELECT id, original_url AS originalUrl, canonical_url AS canonicalUrl,
            title, title_is_user_edited AS titleIsUserEdited, description,
            note, folder_id AS folderId, source_name AS sourceName, domain,
            preview_image_path AS previewImagePath, favicon_path AS faviconPath,
            preview_status AS previewStatus, is_favorite AS isFavorite,
            created_at AS createdAt, updated_at AS updatedAt
     FROM bookmarks WHERE folder_id = ?`,
    folderId
  );
  const vault = await getPrivateVault();
  await beginFolderTransfer(
    folderId,
    "private",
    bookmarks.map((bookmark) => bookmark.id),
    folder.updatedAt
  );
  const previewUris = new Map<string, string | null>();
  for (const bookmark of bookmarks) {
    previewUris.set(
      bookmark.id,
      await readPreviewDataUri(bookmark.previewImagePath)
    );
  }

  await vault.withTransactionAsync(async () => {
    await vault.runAsync(
      `INSERT INTO folders
       (id, name, icon_key, color_key, sort_order, last_opened_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = CASE WHEN folders.updated_at > excluded.updated_at THEN folders.name ELSE excluded.name END,
         icon_key = CASE WHEN folders.updated_at > excluded.updated_at THEN folders.icon_key ELSE excluded.icon_key END,
         color_key = CASE WHEN folders.updated_at > excluded.updated_at THEN folders.color_key ELSE excluded.color_key END,
         sort_order = CASE WHEN folders.updated_at > excluded.updated_at THEN folders.sort_order ELSE excluded.sort_order END,
         last_opened_at = CASE WHEN folders.updated_at > excluded.updated_at THEN folders.last_opened_at ELSE excluded.last_opened_at END,
         updated_at = MAX(folders.updated_at, excluded.updated_at)`,
      folder.id,
      folder.name,
      folder.iconKey,
      folder.colorKey,
      folder.sortOrder,
      folder.lastOpenedAt,
      folder.createdAt,
      folder.updatedAt
    );
    for (const bookmark of bookmarks) {
      await copyPublicBookmarkToVault(
        vault,
        { ...bookmark, folderId },
        previewUris.get(bookmark.id) ?? null
      );
    }
  });

  const remaining = await main.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM bookmarks
     WHERE folder_id = ? AND id NOT IN (${bookmarks.map(() => "?").join(",") || "''"})`,
    folderId,
    ...bookmarks.map((bookmark) => bookmark.id)
  );
  if ((remaining?.count ?? 0) > 0) {
    throw new Error(
      "The folder changed while it was being moved. No source data was deleted; retry the move."
    );
  }

  const currentFolder = await main.getFirstAsync<{
    name: string;
    iconKey: string | null;
    colorKey: string | null;
    sortOrder: number;
  }>(
    `SELECT name, icon_key AS iconKey, color_key AS colorKey,
            sort_order AS sortOrder
     FROM folders WHERE id = ?`,
    folderId
  );
  const currentBookmarks = await main.getAllAsync<{
    id: string;
    updatedAt: number;
  }>(
    "SELECT id, updated_at AS updatedAt FROM bookmarks WHERE folder_id = ?",
    folderId
  );
  const snapshotUpdatedAt = new Map(
    bookmarks.map((bookmark) => [bookmark.id, bookmark.updatedAt])
  );
  if (
    !currentFolder ||
    currentFolder.name !== folder.name ||
    currentFolder.iconKey !== folder.iconKey ||
    currentFolder.colorKey !== folder.colorKey ||
    currentFolder.sortOrder !== folder.sortOrder ||
    currentBookmarks.length !== bookmarks.length ||
    currentBookmarks.some(
      (bookmark) => snapshotUpdatedAt.get(bookmark.id) !== bookmark.updatedAt
    )
  ) {
    throw new Error(
      "The folder changed while it was being moved. No source data was deleted; retry the move."
    );
  }

  // Remove plaintext assets only after the encrypted copies are durable.
  const undeletedPreviewPaths: string[] = [];
  for (const bookmark of bookmarks) {
    if (
      bookmark.previewImagePath &&
      !tryDeletePreviewImage(bookmark.previewImagePath)
    ) {
      undeletedPreviewPaths.push(bookmark.previewImagePath);
    }
  }
  if (undeletedPreviewPaths.length > 0) {
    await queuePendingCleanupFiles(main, undeletedPreviewPaths);
  }

  await main.execAsync("PRAGMA secure_delete = ON;");
  await main.withTransactionAsync(async () => {
    const updatedFolder = await main.getFirstAsync<{
      name: string;
      iconKey: string | null;
      colorKey: string | null;
      sortOrder: number;
    }>(
      `SELECT name, icon_key AS iconKey, color_key AS colorKey,
              sort_order AS sortOrder
       FROM folders WHERE id = ?`,
      folderId
    );
    if (
      !updatedFolder ||
      updatedFolder.name !== folder.name ||
      updatedFolder.iconKey !== folder.iconKey ||
      updatedFolder.colorKey !== folder.colorKey ||
      updatedFolder.sortOrder !== folder.sortOrder
    ) {
      throw new Error(
        "The folder changed while it was being moved. The source folder was preserved."
      );
    }
    for (const bookmark of bookmarks) {
      const updated = await main.getFirstAsync<{ updatedAt: number }>(
        "SELECT updated_at AS updatedAt FROM bookmarks WHERE id = ?",
        bookmark.id
      );
      if (!updated || updated.updatedAt !== bookmark.updatedAt) {
        throw new Error(
          "The folder changed while it was being moved. The source folder was preserved."
        );
      }
      await main.runAsync("DELETE FROM bookmarks WHERE id = ?", bookmark.id);
      await main.runAsync(
        "DELETE FROM app_settings WHERE key IN (?, ?)",
        `reader_progress:${bookmark.id}`,
        `reader_annotations:${bookmark.id}`
      );
    }
    const remainingFolderBookmarks = await main.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM bookmarks WHERE folder_id = ?",
      folderId
    );
    if ((remainingFolderBookmarks?.count ?? 0) > 0) {
      throw new Error(
        "The folder changed while it was being moved. The source folder was preserved."
      );
    }
    const deleted = await main.runAsync("DELETE FROM folders WHERE id = ?", folderId);
    if (deleted.changes === 0) {
      throw new FolderNotFoundError();
    }
  });
  await main.execAsync("PRAGMA wal_checkpoint(TRUNCATE);");
  await main.execAsync("VACUUM;");
  await completeFolderTransfer(folderId);
}

function keyFor(id: string, prefix: string) {
  return `${prefix}:${id}`;
}

async function copyVaultBookmarkToPublic(
  vault: Awaited<ReturnType<typeof getPrivateVault>>,
  main: Awaited<ReturnType<typeof getDatabase>>,
  bookmark: VaultBookmarkRow,
  targetFolderId: string | null,
  restoredPreviewFiles: string[]
): Promise<void> {
  const previewImagePath = await writePreviewDataUri(
    bookmark.id,
    bookmark.previewDataUri,
    (relativePath) => restoredPreviewFiles.push(relativePath)
  );
  const normalized = normalizeUrlForComparison(bookmark.originalUrl);
  const existing = await main.getFirstAsync<{ id: string }>(
    "SELECT id FROM bookmarks WHERE normalized_url = ?",
    normalized
  );
  const normalizedUrl =
    existing && existing.id !== bookmark.id ? null : normalized;
  await main.runAsync(
    `INSERT INTO bookmarks
     (id, original_url, normalized_url, canonical_url, title, title_is_user_edited, description,
      note, folder_id, source_name, domain, preview_image_path, favicon_path,
      preview_status, is_favorite, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       original_url = excluded.original_url,
       normalized_url = excluded.normalized_url,
       canonical_url = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.canonical_url ELSE excluded.canonical_url END,
       title = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.title ELSE excluded.title END,
       title_is_user_edited = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.title_is_user_edited ELSE excluded.title_is_user_edited END,
       description = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.description ELSE excluded.description END,
       note = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.note ELSE excluded.note END,
       folder_id = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.folder_id ELSE excluded.folder_id END,
       source_name = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.source_name ELSE excluded.source_name END,
       domain = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.domain ELSE excluded.domain END,
       preview_image_path = excluded.preview_image_path,
       favicon_path = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.favicon_path ELSE excluded.favicon_path END,
       preview_status = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.preview_status ELSE excluded.preview_status END,
       is_favorite = CASE WHEN bookmarks.updated_at > excluded.updated_at THEN bookmarks.is_favorite ELSE excluded.is_favorite END,
       updated_at = MAX(bookmarks.updated_at, excluded.updated_at)`,
    bookmark.id,
    bookmark.originalUrl,
    normalizedUrl,
    bookmark.canonicalUrl,
    bookmark.title,
    bookmark.titleIsUserEdited,
    bookmark.description,
    bookmark.note,
    targetFolderId,
    bookmark.sourceName,
    bookmark.domain,
    previewImagePath,
    bookmark.faviconPath,
    bookmark.previewStatus,
    bookmark.isFavorite,
    bookmark.createdAt,
    bookmark.updatedAt
  );

  const article = await readArticle(vault, bookmark.id);
  if (article) {
    await main.runAsync(
      `INSERT INTO article_contents
       (bookmark_id, blocks, word_count, fetched_at, cache_version)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(bookmark_id) DO UPDATE SET
         blocks = excluded.blocks,
         word_count = excluded.word_count,
         fetched_at = excluded.fetched_at,
         cache_version = excluded.cache_version`,
      bookmark.id,
      stripPublicImageSources(article.blocks),
      article.wordCount,
      article.fetchedAt,
      article.cacheVersion
    );
  }

  for (const prefix of ["reader_progress", "reader_annotations"]) {
    const key = keyFor(bookmark.id, prefix);
    const setting = await readSetting(vault, key);
    if (setting) {
      await main.runAsync(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = CASE WHEN app_settings.updated_at > excluded.updated_at
                        THEN app_settings.value ELSE excluded.value END,
           updated_at = MAX(app_settings.updated_at, excluded.updated_at)`,
        key,
        setting.value,
        setting.updatedAt
      );
    }
  }
}

export async function moveVaultFolderToPublicSafe(
  folderId: string
): Promise<void> {
  const vault = await getPrivateVault();
  const folder = await vault.getFirstAsync<PublicFolderRow>(
    `SELECT id, name, icon_key AS iconKey, color_key AS colorKey,
            sort_order AS sortOrder, last_opened_at AS lastOpenedAt,
            created_at AS createdAt, updated_at AS updatedAt
     FROM folders WHERE id = ?`,
    folderId
  );
  if (!folder) {
    throw new FolderNotFoundError();
  }
  const bookmarks = await vault.getAllAsync<VaultBookmarkRow>(
    `SELECT id, original_url AS originalUrl, canonical_url AS canonicalUrl,
            title, title_is_user_edited AS titleIsUserEdited, description,
            note, folder_id AS folderId, source_name AS sourceName, domain,
            favicon_path AS faviconPath, preview_status AS previewStatus,
            is_favorite AS isFavorite, created_at AS createdAt, updated_at AS updatedAt,
            preview_data_uri AS previewDataUri
     FROM bookmarks WHERE folder_id = ?`,
    folderId
  );
  const main = await getDatabase();
  const restoredPreviewFiles: string[] = [];
  await beginFolderTransfer(
    folderId,
    "public",
    bookmarks.map((bookmark) => bookmark.id),
    folder.updatedAt
  );

  try {
    await main.withTransactionAsync(async () => {
      await main.runAsync(
        `INSERT INTO folders
         (id, name, icon_key, color_key, is_private, sort_order, last_opened_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           icon_key = excluded.icon_key,
           color_key = excluded.color_key,
           is_private = 0,
           sort_order = excluded.sort_order,
           last_opened_at = excluded.last_opened_at,
           updated_at = excluded.updated_at`,
        folder.id,
        folder.name,
        folder.iconKey,
        folder.colorKey,
        folder.sortOrder,
        folder.lastOpenedAt,
        folder.createdAt,
        folder.updatedAt
      );
      for (const bookmark of bookmarks) {
        await copyVaultBookmarkToPublic(
          vault,
          main,
          bookmark,
          folderId,
          restoredPreviewFiles
        );
      }
    });
  } catch (error) {
    for (const path of restoredPreviewFiles) {
      deletePreviewImage(path);
    }
    throw error;
  }

  await vault.withTransactionAsync(async () => {
    for (const bookmark of bookmarks) {
      await vault.runAsync("DELETE FROM bookmarks WHERE id = ?", bookmark.id);
      await vault.runAsync(
        "DELETE FROM app_settings WHERE key IN (?, ?)",
        keyFor(bookmark.id, "reader_progress"),
        keyFor(bookmark.id, "reader_annotations")
      );
    }
    const remaining = await vault.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM bookmarks WHERE folder_id = ?",
      folderId
    );
    if ((remaining?.count ?? 0) > 0) {
      throw new Error(
        "The private folder changed while it was being moved. No source data was deleted."
      );
    }
    await vault.runAsync("DELETE FROM folders WHERE id = ?", folderId);
  });
  await completeFolderTransfer(folderId);
}

export async function movePublicBookmarkToVaultSafe(
  id: string,
  folderId: string
): Promise<void> {
  const main = await getDatabase();
  const bookmark = await main.getFirstAsync<PublicBookmarkRow>(
    `SELECT id, original_url AS originalUrl, canonical_url AS canonicalUrl,
            title, title_is_user_edited AS titleIsUserEdited, description,
            note, folder_id AS folderId, source_name AS sourceName, domain,
            preview_image_path AS previewImagePath, favicon_path AS faviconPath,
            preview_status AS previewStatus, is_favorite AS isFavorite,
            created_at AS createdAt, updated_at AS updatedAt
     FROM bookmarks WHERE id = ?`,
    id
  );
  if (!bookmark) {
    throw new Error("This bookmark no longer exists.");
  }
  const vault = await getPrivateVault();
  const exists = await vault.getFirstAsync<{ id: string }>(
    "SELECT id FROM folders WHERE id = ?",
    folderId
  );
  if (!exists) {
    throw new FolderNotFoundError();
  }
  await beginBookmarkTransfer(id, "private", folderId, bookmark.updatedAt);
  const preview = await readPreviewDataUri(bookmark.previewImagePath);
  await vault.withTransactionAsync(async () => {
    await copyPublicBookmarkToVault(
      vault,
      { ...bookmark, folderId },
      preview
    );
  });
  const current = await main.getFirstAsync<{ updatedAt: number }>(
    "SELECT updated_at AS updatedAt FROM bookmarks WHERE id = ?",
    id
  );
  if (!current || current.updatedAt !== bookmark.updatedAt) {
    throw new Error(
      "The bookmark changed while it was being moved. No source data was deleted; retry the move."
    );
  }
  if (
    bookmark.previewImagePath &&
    !tryDeletePreviewImage(bookmark.previewImagePath)
  ) {
    await queuePendingCleanupFiles(main, [bookmark.previewImagePath]);
  }
  await main.execAsync("PRAGMA secure_delete = ON;");
  await main.withTransactionAsync(async () => {
    const current = await main.getFirstAsync<{ updatedAt: number }>(
      "SELECT updated_at AS updatedAt FROM bookmarks WHERE id = ?",
      id
    );
    if (!current || current.updatedAt !== bookmark.updatedAt) {
      throw new Error(
        "The bookmark changed while it was being moved. The source bookmark was preserved."
      );
    }
    await main.runAsync("DELETE FROM bookmarks WHERE id = ?", id);
    await main.runAsync(
      "DELETE FROM app_settings WHERE key IN (?, ?)",
      keyFor(id, "reader_progress"),
      keyFor(id, "reader_annotations")
    );
  });
  await main.execAsync("PRAGMA wal_checkpoint(TRUNCATE);");
  await main.execAsync("VACUUM;");
  await completeBookmarkTransfer(id);
}

export async function moveVaultBookmarkToPublicSafe(
  id: string,
  folderId: string | null
): Promise<void> {
  const vault = await getPrivateVault();
  const bookmark = await vault.getFirstAsync<VaultBookmarkRow>(
    `SELECT id, original_url AS originalUrl, canonical_url AS canonicalUrl,
            title, title_is_user_edited AS titleIsUserEdited, description,
            note, folder_id AS folderId, source_name AS sourceName, domain,
            favicon_path AS faviconPath, preview_status AS previewStatus,
            is_favorite AS isFavorite, created_at AS createdAt, updated_at AS updatedAt,
            preview_data_uri AS previewDataUri
     FROM bookmarks WHERE id = ?`,
    id
  );
  if (!bookmark) {
    throw new Error("Private bookmark not found.");
  }
  const main = await getDatabase();
  if (folderId) {
    const folder = await main.getFirstAsync<{ id: string }>(
      "SELECT id FROM folders WHERE id = ? AND is_private = 0",
      folderId
    );
    if (!folder) {
      throw new FolderNotFoundError();
    }
  }
  await beginBookmarkTransfer(id, "public", folderId, bookmark.updatedAt);
  const restoredPreviewFiles: string[] = [];
  try {
    await main.withTransactionAsync(async () => {
      await copyVaultBookmarkToPublic(
        vault,
        main,
        bookmark,
        folderId,
        restoredPreviewFiles
      );
    });
  } catch (error) {
    for (const path of restoredPreviewFiles) {
      deletePreviewImage(path);
    }
    throw error;
  }
  await vault.withTransactionAsync(async () => {
    await vault.runAsync("DELETE FROM bookmarks WHERE id = ?", id);
    await vault.runAsync(
      "DELETE FROM app_settings WHERE key IN (?, ?)",
      keyFor(id, "reader_progress"),
      keyFor(id, "reader_annotations")
    );
  });
  await completeBookmarkTransfer(id);
}

export async function recoverPendingTransfers(): Promise<void> {
  const main = await getDatabase();
  const vault = await getPrivateVault();
  const transfers = await listPendingTransfers();
  const processedFolders = new Set<string>();

  try {
  for (const transfer of transfers) {
    if (transfer.entityType !== "folder") {
      continue;
    }
    processedFolders.add(transfer.entityId);
    try {
      if (transfer.target === "private") {
        const publicFolder = await main.getFirstAsync<{ id: string }>(
          "SELECT id FROM folders WHERE id = ? AND is_private = 0",
          transfer.entityId
        );
        if (publicFolder) {
          await movePublicFolderToVaultSafe(transfer.entityId);
        } else {
          await completeFolderTransfer(transfer.entityId);
        }
        continue;
      }

      const sourceFolder = await vault.getFirstAsync<{ id: string }>(
        "SELECT id FROM folders WHERE id = ?",
        transfer.entityId
      );
      if (sourceFolder) {
        await moveVaultFolderToPublicSafe(transfer.entityId);
      } else {
        await completeFolderTransfer(transfer.entityId);
      }
    } catch (error) {
      console.warn("Skipping an unfinished folder transfer.", error);
    }
  }

  for (const transfer of transfers) {
    if (
      transfer.entityType !== "bookmark" ||
      (transfer.targetFolderId && processedFolders.has(transfer.targetFolderId))
    ) {
      continue;
    }

    if (transfer.target === "private") {
      try {
        const publicBookmark = await main.getFirstAsync<{ id: string }>(
          "SELECT id FROM bookmarks WHERE id = ?",
          transfer.entityId
        );
        if (publicBookmark) {
          if (!transfer.targetFolderId) {
            console.warn(
              "Dropping a private transfer marker without a destination folder."
            );
            await completeBookmarkTransfer(transfer.entityId);
            continue;
          }
          await movePublicBookmarkToVaultSafe(
            transfer.entityId,
            transfer.targetFolderId
          );
        } else {
          await completeBookmarkTransfer(transfer.entityId);
        }
      } catch (error) {
        console.warn("Skipping an unfinished bookmark transfer.", error);
      }
      continue;
    }

    try {
      const sourceBookmark = await vault.getFirstAsync<{ id: string }>(
        "SELECT id FROM bookmarks WHERE id = ?",
        transfer.entityId
      );
      if (sourceBookmark) {
        await moveVaultBookmarkToPublicSafe(
          transfer.entityId,
          transfer.targetFolderId
        );
      } else {
        await completeBookmarkTransfer(transfer.entityId);
      }
    } catch (error) {
      console.warn("Skipping an unfinished bookmark transfer.", error);
    }
  }
  } finally {
    if (transfers.length > 0) {
      bumpLibraryRevision();
    }
  }
}

export async function resetLegacyPrivateDataInPublicDatabase(): Promise<void> {
  return withPrivacyWriteLock(async () => {
    const main = await getDatabase();
    const privateBookmarks = await main.getAllAsync<{
      id: string;
      previewImagePath: string | null;
    }>(
      `SELECT b.id, b.preview_image_path AS previewImagePath
       FROM bookmarks b
       LEFT JOIN folders f ON f.id = b.folder_id
       WHERE f.is_private = 1
          OR EXISTS (
            SELECT 1 FROM vault_transfers t
            WHERE t.entity_type = 'bookmark'
              AND t.entity_id = b.id
              AND t.target = 'private'
          )
          OR EXISTS (
            SELECT 1 FROM vault_transfers ft
            WHERE ft.entity_type = 'folder'
              AND ft.entity_id = b.folder_id
              AND ft.target = 'private'
          )`
    );

    const previewPaths = privateBookmarks
      .map((bookmark) => bookmark.previewImagePath)
      .filter((path): path is string => Boolean(path));
    await queuePendingCleanupFiles(main, previewPaths);

    await main.execAsync("PRAGMA secure_delete = ON;");
    await main.withTransactionAsync(async () => {
      // Explicit dependency order so private dependent rows are always wiped
      // cleanly even if foreign_keys is disabled in a recovery context.
      for (const bookmark of privateBookmarks) {
        await main.runAsync(
          "DELETE FROM app_settings WHERE key IN (?, ?)",
          keyFor(bookmark.id, "reader_progress"),
          keyFor(bookmark.id, "reader_annotations")
        );
        await main.runAsync(
          "DELETE FROM article_contents WHERE bookmark_id = ?",
          bookmark.id
        );
      }
      await main.runAsync(
        `DELETE FROM article_contents WHERE bookmark_id IN (
           SELECT id FROM bookmarks
           WHERE folder_id IN (SELECT id FROM folders WHERE is_private = 1)
              OR id IN (
                SELECT entity_id FROM vault_transfers
                WHERE entity_type = 'bookmark' AND target = 'private'
              )
              OR folder_id IN (
                SELECT entity_id FROM vault_transfers
                WHERE entity_type = 'folder' AND target = 'private'
              )
         )`
      );
      await main.runAsync(
        "DELETE FROM bookmarks WHERE folder_id IN (SELECT id FROM folders WHERE is_private = 1)"
      );
      await main.runAsync(
        `DELETE FROM bookmarks WHERE id IN (
           SELECT entity_id FROM vault_transfers
           WHERE entity_type = 'bookmark' AND target = 'private'
         )`
      );
      await main.runAsync(
        `DELETE FROM bookmarks WHERE folder_id IN (
           SELECT entity_id FROM vault_transfers
           WHERE entity_type = 'folder' AND target = 'private'
         )`
      );
      await main.runAsync("DELETE FROM folders WHERE is_private = 1");
      await main.runAsync(
        `DELETE FROM folders WHERE id IN (
           SELECT entity_id FROM vault_transfers
           WHERE entity_type = 'folder' AND target = 'private'
         )`
      );
      await clearAllTransfers();
    });

    const undeletedPreviewPaths: string[] = [];
    for (const bookmark of privateBookmarks) {
      if (
        bookmark.previewImagePath &&
        !tryDeletePreviewImage(bookmark.previewImagePath)
      ) {
        undeletedPreviewPaths.push(bookmark.previewImagePath);
      }
    }
    if (undeletedPreviewPaths.length > 0) {
      await queuePendingCleanupFiles(main, undeletedPreviewPaths);
    }
    await removePendingCleanupFiles(
      main,
      previewPaths.filter((path) => !undeletedPreviewPaths.includes(path))
    );
    await Image.clearDiskCache().catch((error: unknown) => {
      console.warn("[vault-reset] clearDiskCache", error);
    });
    await Image.clearMemoryCache().catch((error: unknown) => {
      console.warn("[vault-reset] clearMemoryCache", error);
    });
    await main.execAsync("PRAGMA wal_checkpoint(TRUNCATE);").catch(
      (error: unknown) => {
        console.warn("[vault-reset] wal_checkpoint", error);
      }
    );
    await main.execAsync("VACUUM;").catch((error: unknown) => {
      console.warn("[vault-reset] vacuum", error);
    });
  });
}

export async function migrateLegacyPrivateFoldersToVault(): Promise<void> {  const main = await getDatabase();
  const folders = await main.getAllAsync<{ id: string }>(
    "SELECT id FROM folders WHERE is_private = 1"
  );
  for (const folder of folders) {
    // Source remains marked private until the encrypted copy and assets are
    // durable, so an interrupted run is safely retried on the next unlock.
    try {
      await movePublicFolderToVaultSafe(folder.id, true);
    } catch (error) {
      console.warn(
        "Skipping a legacy private folder that could not be migrated.",
        error
      );
    }
  }
  if (folders.length > 0) {
    await Image.clearDiskCache().catch(() => undefined);
    await Image.clearMemoryCache().catch(() => undefined);
  }
}

export async function deleteVaultFolderSafe(
  id: string,
  strategy: FolderDeleteStrategy
): Promise<void> {
  const vault = await getPrivateVault();
  const main = await getDatabase();
  const inboundTransfers = await main.getAllAsync<{ id: string }>(
    `SELECT t.entity_id AS id
     FROM vault_transfers t
     JOIN bookmarks b ON b.id = t.entity_id
     WHERE t.entity_type = 'bookmark'
       AND t.target = 'private'
       AND t.target_folder_id = ?
       AND b.folder_id IS NOT ?`,
    id,
    id
  );
  const publicBookmarks = await main.getAllAsync<
    PublicBookmarkRow & { previewImagePath: string | null }
  >(
    `SELECT id, original_url AS originalUrl, canonical_url AS canonicalUrl,
            title, title_is_user_edited AS titleIsUserEdited, description,
            note, folder_id AS folderId, source_name AS sourceName, domain,
            favicon_path AS faviconPath, preview_status AS previewStatus,
            is_favorite AS isFavorite, created_at AS createdAt,
            updated_at AS updatedAt,
            preview_image_path AS previewImagePath
     FROM bookmarks WHERE folder_id = ?`,
    id
  );

  if (strategy === "keepBookmarks") {
    for (const bookmark of publicBookmarks) {
      const previewDataUri = await readPreviewDataUri(bookmark.previewImagePath);
      await copyPublicBookmarkToVault(vault, bookmark, previewDataUri);
    }
  }

  await main.withTransactionAsync(async () => {
    for (const bookmark of publicBookmarks) {
      await main.runAsync(
        "DELETE FROM app_settings WHERE key IN (?, ?)",
        keyFor(bookmark.id, "reader_progress"),
        keyFor(bookmark.id, "reader_annotations")
      );
    }
    await main.runAsync("DELETE FROM bookmarks WHERE folder_id = ?", id);
    await main.runAsync("DELETE FROM folders WHERE id = ?", id);
  });
  const undeletedPreviewPaths: string[] = [];
  for (const bookmark of publicBookmarks) {
    if (
      bookmark.previewImagePath &&
      !tryDeletePreviewImage(bookmark.previewImagePath)
    ) {
      undeletedPreviewPaths.push(bookmark.previewImagePath);
    }
  }
  if (undeletedPreviewPaths.length > 0) {
    await queuePendingCleanupFiles(main, undeletedPreviewPaths);
  }

  await vault.withTransactionAsync(async () => {
    if (strategy === "keepBookmarks") {
      const rows = await vault.getAllAsync<{ id: string }>(
        "SELECT id FROM bookmarks WHERE folder_id = ?",
        id
      );
      if (rows.length > 0) {
        const sourceName = await vault.getFirstAsync<{ name: string }>(
          "SELECT name FROM folders WHERE id = ?",
          id
        );
        let destinationName = "Private kept links";
        if (sourceName?.name.trim().toLowerCase() === destinationName.toLowerCase()) {
          destinationName = "Private kept links (kept)";
        }
        let destination = await vault.getFirstAsync<{ id: string }>(
          "SELECT id FROM folders WHERE name = ? COLLATE NOCASE AND id <> ?",
          destinationName,
          id
        );
        if (!destination) {
          const now = Date.now();
          const destinationId = createId();
          await vault.runAsync(
            `INSERT INTO folders
             (id, name, icon_key, color_key, sort_order, last_opened_at, created_at, updated_at)
             VALUES (?, ?, NULL, 'lavender', 0, NULL, ?, ?)`,
            destinationId,
            destinationName,
            now,
            now
          );
          destination = { id: destinationId };
        }
        await vault.runAsync(
          "UPDATE bookmarks SET folder_id = ?, updated_at = ? WHERE folder_id = ?",
          destination.id,
          Date.now(),
          id
        );
      }
    } else {
      const rows = await vault.getAllAsync<{ id: string }>(
        "SELECT id FROM bookmarks WHERE folder_id = ?",
        id
      );
      for (const bookmark of rows) {
        await vault.runAsync(
          "DELETE FROM app_settings WHERE key IN (?, ?)",
          keyFor(bookmark.id, "reader_progress"),
          keyFor(bookmark.id, "reader_annotations")
        );
      }
      await vault.runAsync("DELETE FROM bookmarks WHERE folder_id = ?", id);
    }
    await vault.runAsync("DELETE FROM folders WHERE id = ?", id);
  });
  for (const transfer of inboundTransfers) {
    await completeBookmarkTransfer(transfer.id);
  }
  await completeFolderTransfer(id);
}
