import { getDatabase } from "@/core/database/database";
import {
  countVaultFolders,
  createVaultFolder,
  deleteVaultFolder,
  getVaultFolderById,
  getVaultFolders,
  isVaultFolder,
  markVaultFolderOpened,
  movePublicFolderToVault,
  moveVaultFolderToPublic,
  updateVaultFolderColor,
  updateVaultFolderIcon,
  updateVaultFolderName,
} from "@/core/database/privateVaultRepository";
import { isPrivateVaultOpen } from "@/core/database/privateVault";
import { withPrivacyWriteLock } from "@/core/database/privacyWriteLock";
import {
  PUBLIC_BOOKMARK_TRANSFER_FILTER,
  PUBLIC_FOLDER_TRANSFER_FILTER,
} from "@/core/database/vaultTransferState";
import {
  cleanupUnreferencedArticleImages,
  deletePreviewImage,
} from "@/core/files/previewFileStore";
import { bumpLibraryRevision } from "@/core/database/libraryRevision";
import { emitBookmarkChanged } from "@/features/bookmarks/services/bookmarkEvents";
import { isPrivateSpaceUnlocked } from "@/core/security/privateSpaceSession";
import { createId } from "@/core/utils/id";
import {
  defaultFolderColorKey,
  resolveFolderColorKey,
  type FolderColorKey,
} from "@/theme/colors";
import {
  FolderNameTakenError,
  FolderNotFoundError,
  InvalidFolderNameError,
} from "@/features/folders/errors";
import type {
  CreateFolderInput,
  Folder,
  FolderDeleteStrategy,
} from "@/features/folders/types";
import {
  buildFolderPreviewMap,
  FOLDER_PREVIEW_MAX_IMAGES,
} from "@/features/folders/utils/folderPreviewMap";
import { validateFolderName } from "@/features/folders/validation";

type FolderRow = {
  id: string;
  name: string;
  iconKey: string | null;
  colorKey: string | null;
  isPrivate: number;
  sortOrder: number;
  lastOpenedAt: number | null;
  createdAt: number;
  updatedAt: number;
  bookmarkCount: number | null;
};

/**
 * Counts for private folders are masked at the query boundary. They are only
 * exposed once a private session can legitimately read that folder.
 */
const FOLDER_SELECT = `
SELECT
  f.id,
  f.name,
  f.icon_key AS iconKey,
  f.color_key AS colorKey,
  f.is_private AS isPrivate,
  f.sort_order AS sortOrder,
  f.last_opened_at AS lastOpenedAt,
  f.created_at AS createdAt,
  f.updated_at AS updatedAt,
  CASE WHEN f.is_private = 1 THEN NULL ELSE COUNT(b.id) END AS bookmarkCount
FROM folders f
LEFT JOIN bookmarks b
  ON b.folder_id = f.id
 AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}
`;

function mapFolderRow(row: FolderRow): Folder {
  const colorKey: FolderColorKey | null = resolveFolderColorKey(row.colorKey);

  return {
    id: row.id,
    name: row.name,
    iconKey: row.iconKey,
    colorKey,
    isPrivate: row.isPrivate === 1,
    sortOrder: row.sortOrder,
    lastOpenedAt: row.lastOpenedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    bookmarkCount: row.bookmarkCount,
  };
}

/**
 * Fetches up to 3 recent distinct non-null bookmark preview paths and unread
 * counts per public folder using batched SQLite queries (zero N+1 per card).
 * Private folders are strictly excluded and always receive `[]`.
 */
async function attachFolderPreviewThumbnails(
  folders: Folder[]
): Promise<Folder[]> {
  if (folders.length === 0) {
    return folders;
  }
  const publicIds = folders
    .filter((folder) => !folder.isPrivate)
    .map((folder) => folder.id);
  if (publicIds.length === 0) {
    return folders.map((folder) => ({
      ...folder,
      previewThumbnails: [],
      unreadCount: null,
    }));
  }

  const database = await getDatabase();
  const placeholders = publicIds.map(() => "?").join(", ");
  try {
    const [previewRows, progressRows] = await Promise.all([
      database.getAllAsync<{
        folderId: string;
        previewImagePath: string;
      }>(
        `SELECT folderId, previewImagePath
         FROM (
           SELECT
             b.folder_id AS folderId,
             b.preview_image_path AS previewImagePath,
             ROW_NUMBER() OVER (
               PARTITION BY b.folder_id
               ORDER BY MAX(b.created_at) DESC
             ) AS rn
           FROM bookmarks b
           INNER JOIN folders f ON f.id = b.folder_id
           WHERE f.is_private = 0
             AND b.folder_id IN (${placeholders})
             AND b.preview_image_path IS NOT NULL
             AND TRIM(b.preview_image_path) != ''
             AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}
           GROUP BY b.folder_id, b.preview_image_path
         )
         WHERE rn <= 3
         ORDER BY folderId, rn ASC`,
        ...publicIds
      ),
      database
        .getAllAsync<{
          folderId: string;
          readingProgressRaw: string | null;
        }>(
          `SELECT
             b.folder_id AS folderId,
             s.value AS readingProgressRaw
           FROM bookmarks b
           INNER JOIN folders f ON f.id = b.folder_id
           LEFT JOIN app_settings s ON s.key = 'reader_progress:' || b.id
           WHERE f.is_private = 0
             AND b.folder_id IN (${placeholders})
             AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}`,
          ...publicIds
        )
        .catch(() => []),
    ]);

    const byFolder = new Map<string, string[]>();
    for (const row of previewRows) {
      const trimmed = row.previewImagePath.trim();
      if (!trimmed) {
        continue;
      }
      const list = byFolder.get(row.folderId);
      if (list) {
        if (list.length < FOLDER_PREVIEW_MAX_IMAGES && !list.includes(trimmed)) {
          list.push(trimmed);
        }
      } else {
        byFolder.set(row.folderId, [trimmed]);
      }
    }

    const previewStats = buildFolderPreviewMap(progressRows);

    return folders.map((folder) => {
      if (folder.isPrivate) {
        return {
          ...folder,
          previewThumbnails: [],
          unreadCount: null,
        };
      }
      const stats = previewStats.get(folder.id);
      return {
        ...folder,
        previewThumbnails: byFolder.get(folder.id) ?? [],
        unreadCount: stats ? stats.unreadCount : 0,
      };
    });
  } catch {
    // Graceful fallback if window functions are unavailable on an older build.
    return folders;
  }
}

export async function getAllFolders(): Promise<Folder[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<FolderRow>(
    `${FOLDER_SELECT}
     WHERE f.is_private = 0
       AND ${PUBLIC_FOLDER_TRANSFER_FILTER}
     GROUP BY f.id
     ORDER BY f.sort_order ASC, f.name COLLATE NOCASE ASC`
  );
  return attachFolderPreviewThumbnails(rows.map(mapFolderRow));
}

export async function getPrivateFolders(): Promise<Folder[]> {
  if (!isPrivateSpaceUnlocked()) {
    throw new Error("Private folders are locked.");
  }
  return getVaultFolders();
}

export async function countPrivateFolders(): Promise<number | null> {
  if (!isPrivateVaultOpen()) {
    return null;
  }
  return countVaultFolders();
}

/**
 * Home shows recently opened folders first. Folders that have never been
 * opened fall back to their creation time so a freshly created folder is still
 * reachable from Home; the written specification allows this documented
 * fallback and it is applied consistently by this single query.
 */
export async function getRecentFolders(limit: number): Promise<Folder[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<FolderRow>(
    `${FOLDER_SELECT}
     WHERE f.is_private = 0
       AND ${PUBLIC_FOLDER_TRANSFER_FILTER}
     GROUP BY f.id
     ORDER BY COALESCE(f.last_opened_at, f.created_at) DESC
     LIMIT ?`,
    limit
  );
  return attachFolderPreviewThumbnails(rows.map(mapFolderRow));
}

export async function setFolderColor(
  folderId: string,
  colorKey: FolderColorKey | null
): Promise<void> {
  return withPrivacyWriteLock(async () => {
    if (await isVaultFolder(folderId)) {
      await updateVaultFolderColor(folderId, colorKey);
      bumpLibraryRevision();
      return;
    }
    const database = await getDatabase();
    const result = await database.runAsync(
      "UPDATE folders SET color_key = ?, updated_at = ? WHERE id = ?",
      colorKey,
      Date.now(),
      folderId
    );

    if (result.changes === 0) {
      throw new FolderNotFoundError();
    }
    bumpLibraryRevision();
  });
}

export async function setFolderIcon(
  folderId: string,
  iconKey: string | null
): Promise<void> {
  const normalized = iconKey && iconKey !== "none" ? iconKey : null;
  return withPrivacyWriteLock(async () => {
    if (await isVaultFolder(folderId)) {
      await updateVaultFolderIcon(folderId, normalized);
      bumpLibraryRevision();
      return;
    }
    const database = await getDatabase();
    const result = await database.runAsync(
      "UPDATE folders SET icon_key = ?, updated_at = ? WHERE id = ?",
      normalized,
      Date.now(),
      folderId
    );

    if (result.changes === 0) {
      throw new FolderNotFoundError();
    }
    bumpLibraryRevision();
  });
}

export async function setFolderPrivate(
  folderId: string,
  isPrivate: boolean
): Promise<void> {
  return withPrivacyWriteLock(async () => {
    if (isPrivate) {
      if (!isPrivateSpaceUnlocked()) {
        throw new Error("Unlock the private space first.");
      }
      if (await isVaultFolder(folderId)) {
        const database = await getDatabase();
        const publicSource = await database.getFirstAsync<{ id: string }>(
          "SELECT id FROM folders WHERE id = ? AND is_private = 0",
          folderId
        );
        if (!publicSource) {
          return;
        }
      }
      try {
        await movePublicFolderToVault(folderId);
      } finally {
        // beginFolderTransfer commits before copying, so even a failed move
        // changes which rows public queries return and must immediately evict
        // cached Home snapshots (including rediscoverCandidates & highlights).
        emitBookmarkChanged(`folder:${folderId}`);
      }
      return;
    }

    if (await isVaultFolder(folderId)) {
      try {
        await moveVaultFolderToPublic(folderId);
      } finally {
        emitBookmarkChanged(`folder:${folderId}`);
      }
      return;
    }

    const database = await getDatabase();
    const result = await database.runAsync(
      "UPDATE folders SET is_private = 0, updated_at = ? WHERE id = ?",
      Date.now(),
      folderId
    );

    if (result.changes === 0) {
      throw new FolderNotFoundError();
    }
    emitBookmarkChanged(`folder:${folderId}`);
  });
}

export async function getFolderById(id: string): Promise<Folder | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<FolderRow>(
    `${FOLDER_SELECT}
     WHERE f.id = ?
       AND ${PUBLIC_FOLDER_TRANSFER_FILTER}
     GROUP BY f.id`,
    id
  );
  if (row) {
    return mapFolderRow(row);
  }
  if (isPrivateVaultOpen()) {
    return getVaultFolderById(id);
  }
  return null;
}

export async function createFolder(input: CreateFolderInput): Promise<Folder> {
  const validation = validateFolderName(input.name);
  if (!validation.valid) {
    throw new InvalidFolderNameError(validation.message);
  }

  const database = await getDatabase();
  const now = Date.now();
  const id = createId();

  try {
    await database.withTransactionAsync(async () => {
      const nextOrderRow = await database.getFirstAsync<{ nextSortOrder: number }>(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 AS nextSortOrder FROM folders"
      );

      await database.runAsync(
        `INSERT INTO folders
           (id, name, icon_key, color_key, is_private, sort_order, last_opened_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, NULL, ?, ?)`,
        id,
        validation.name,
        input.iconKey ?? null,
        input.colorKey ?? null,
        nextOrderRow?.nextSortOrder ?? 0,
        now,
        now
      );
    });
  } catch (error) {
    throw mapFolderWriteError(error);
  }

  // The insert transaction has committed; bump revision before read-back so
  // mounted views reconcile even if reading the new row back fails.
  bumpLibraryRevision();

  const folder = await getFolderById(id);
  if (!folder) {
    throw new Error("The folder was saved but could not be read back.");
  }
  return folder;
}

export async function createPrivateFolder(
  input: CreateFolderInput
): Promise<Folder> {
  const validation = validateFolderName(input.name);
  if (!validation.valid) {
    throw new InvalidFolderNameError(validation.message);
  }
  try {
    const folder = await createVaultFolder(
      validation.name,
      input.colorKey ?? defaultFolderColorKey,
      input.iconKey && input.iconKey !== "none" ? input.iconKey : null
    );
    bumpLibraryRevision();
    return folder;
  } catch (error) {
    throw mapFolderWriteError(error);
  }
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const validation = validateFolderName(name);
  if (!validation.valid) {
    throw new InvalidFolderNameError(validation.message);
  }

  return withPrivacyWriteLock(async () => {
    if (await isVaultFolder(id)) {
      await updateVaultFolderName(id, validation.name);
      bumpLibraryRevision();
      return;
    }

    const database = await getDatabase();

    try {
      const result = await database.runAsync(
        "UPDATE folders SET name = ?, updated_at = ? WHERE id = ?",
        validation.name,
        Date.now(),
        id
      );
      if (result.changes === 0) {
        throw new FolderNotFoundError();
      }
      bumpLibraryRevision();
    } catch (error) {
      if (error instanceof FolderNotFoundError) {
        throw error;
      }
      throw mapFolderWriteError(error);
    }
  });
}

export async function deleteFolder(
  id: string,
  strategy: FolderDeleteStrategy
): Promise<void> {
  return withPrivacyWriteLock(async () => {
    if (await isVaultFolder(id)) {
      await deleteVaultFolder(id, strategy);
      return;
    }

    const database = await getDatabase();
    let previewPaths: string[] = [];

    await database.withTransactionAsync(async () => {
      if (strategy === "deleteBookmarks") {
        const rows = await database.getAllAsync<{
          id: string;
          previewImagePath: string | null;
        }>(
          `SELECT id, preview_image_path AS previewImagePath
           FROM bookmarks
           WHERE folder_id = ?`,
          id
        );
        previewPaths = [
          ...new Set(
            rows
              .map((row) => row.previewImagePath)
              .filter((path): path is string => Boolean(path))
          ),
        ];
        for (const row of rows) {
          await database.runAsync(
            "DELETE FROM app_settings WHERE key IN (?, ?)",
            `reader_progress:${row.id}`,
            `reader_annotations:${row.id}`
          );
        }
        await database.runAsync("DELETE FROM bookmarks WHERE folder_id = ?", id);
      } else {
        await database.runAsync(
          "UPDATE bookmarks SET folder_id = NULL, updated_at = ? WHERE folder_id = ?",
          Date.now(),
          id
        );
      }

      const result = await database.runAsync("DELETE FROM folders WHERE id = ?", id);
      if (result.changes === 0) {
        throw new FolderNotFoundError();
      }
    });

    if (strategy === "deleteBookmarks") {
      for (const path of previewPaths) {
        try {
          const refRow = await database.getFirstAsync<{ count: number }>(
            "SELECT COUNT(*) AS count FROM bookmarks WHERE preview_image_path = ?",
            path
          );
          if ((refRow?.count ?? 0) === 0) {
            deletePreviewImage(path);
          }
        } catch (error) {
          console.warn("Could not verify preview image references after folder delete.", error);
        }
      }
      await cleanupUnreferencedArticleImages(database);
    }
    emitBookmarkChanged(`folder:${id}`);
  });
}

/**
 * Records a successful folder open for Home's recent ordering. This does not
 * touch updated_at because access history is not a content change.
 */
export async function markFolderOpened(id: string, openedAt: number): Promise<void> {
  if (await isVaultFolder(id)) {
    await markVaultFolderOpened(id, openedAt);
    bumpLibraryRevision();
    return;
  }
  const database = await getDatabase();
  await database.runAsync(
    "UPDATE folders SET last_opened_at = ? WHERE id = ?",
    openedAt,
    id
  );
  bumpLibraryRevision();
}

function mapFolderWriteError(error: unknown): Error {
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    if (message.includes("unique") && message.includes("folders.name")) {
      return new FolderNameTakenError();
    }
    return error;
  }
  return new Error("The folder could not be saved.");
}
