import { getDatabase } from "@/core/database/database";
import { bumpLibraryRevision } from "@/core/database/libraryRevision";
import {
  deleteVaultBookmark,
  getBookmarkPrivacy,
  getVaultBookmarkById,
  isVaultBookmark,
  isVaultFolder,
  listVaultBookmarksInFolder,
  movePublicBookmarkToVault,
  moveVaultBookmark,
  moveVaultBookmarkToPublic,
  updateVaultBookmarkContent,
  updateVaultBookmarkFavorite,
} from "@/core/database/privateVaultRepository";
import {
  getPrivateVaultGeneration,
  isPrivateVaultGenerationCurrent,
  isPrivateVaultOpen,
} from "@/core/database/privateVault";
import { withPrivacyWriteLock } from "@/core/database/privacyWriteLock";
import {
  cleanupUnreferencedArticleImages,
  deletePreviewImage,
} from "@/core/files/previewFileStore";
import {
  PUBLIC_BOOKMARK_TRANSFER_FILTER,
  completeBookmarkTransfer,
  isFolderPendingPrivate,
} from "@/core/database/vaultTransferState";
import { isPrivateSpaceUnlocked } from "@/core/security/privateSpaceSession";
import { createId } from "@/core/utils/id";
import {
  FolderNotFoundError,
  PrivateFolderLockedError,
} from "@/features/folders/errors";
import type {
  Bookmark,
  BookmarkCollection,
  BookmarkSortMode,
  BookmarkView,
  CreateBookmarkInput,
  PreviewStatus,
} from "@/features/bookmarks/types";
import {
  filterBookmarkList,
  type BookmarkListFilter,
} from "@/features/bookmarks/utils/bookmarkFilters";
import { normalizeUrlForComparison } from "@/shared/utils/url";

type BookmarkRow = {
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
  previewImagePath: string | null;
  faviconPath: string | null;
  previewStatus: string;
  isFavorite: number;
  createdAt: number;
  updatedAt: number;
  readingProgress: string | null;
  wordCount: number | null;
};

type BookmarkListRow = BookmarkRow & {
  folderName: string | null;
};

const PREVIEW_STATUSES: readonly PreviewStatus[] = [
  "pending",
  "success",
  "partial",
  "unavailable",
  "failed",
];

const PUBLIC_BOOKMARKS_FILTER = `(f.is_private IS NULL OR f.is_private = 0)
  AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}`;

const BOOKMARK_SELECT = `
SELECT
  b.id,
  b.original_url AS originalUrl,
  b.canonical_url AS canonicalUrl,
  b.title,
  b.title_is_user_edited AS titleIsUserEdited,
  b.description,
  b.note,
  b.folder_id AS folderId,
  b.source_name AS sourceName,
  b.domain,
  b.preview_image_path AS previewImagePath,
  b.favicon_path AS faviconPath,
  b.preview_status AS previewStatus,
  b.is_favorite AS isFavorite,
  b.created_at AS createdAt,
  b.updated_at AS updatedAt,
  (SELECT value FROM app_settings WHERE key = 'reader_progress:' || b.id) AS readingProgress,
  (SELECT word_count FROM article_contents WHERE bookmark_id = b.id) AS wordCount,
  f.name AS folderName
FROM bookmarks b
LEFT JOIN folders f ON f.id = b.folder_id
`;

function toPreviewStatus(value: string): PreviewStatus {
  return PREVIEW_STATUSES.includes(value as PreviewStatus)
    ? (value as PreviewStatus)
    : "pending";
}

function parseReadingProgress(raw: string | null): number | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as { progress?: unknown }).progress === "number"
    ) {
      const progress = (parsed as { progress: number }).progress;
      return Math.max(0, Math.min(1, progress));
    }
  } catch {
    // Ignore malformed progress; the card simply omits the line.
  }
  return null;
}

function normalizeBookmarkTimestamp(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) {
      return numeric;
    }
    const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(trimmed)
      ? `${trimmed.replace(" ", "T")}Z`
      : trimmed;
    const parsed = Date.parse(isoCandidate);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
}

function mapBookmarkRow(row: BookmarkRow): Bookmark {
  return {
    id: row.id,
    originalUrl: row.originalUrl,
    canonicalUrl: row.canonicalUrl,
    title: row.title,
    titleIsUserEdited: row.titleIsUserEdited === 1,
    description: row.description,
    note: row.note,
    folderId: row.folderId,
    sourceName: row.sourceName,
    domain: row.domain,
    previewImagePath: row.previewImagePath,
    faviconPath: row.faviconPath,
    previewStatus: toPreviewStatus(row.previewStatus),
    isFavorite: row.isFavorite === 1,
    createdAt: normalizeBookmarkTimestamp(row.createdAt),
    updatedAt: normalizeBookmarkTimestamp(row.updatedAt),
    readingProgress: parseReadingProgress(row.readingProgress),
    wordCount: typeof row.wordCount === "number" ? row.wordCount : null,
  };
}

function collectionFilter(collection: BookmarkCollection): string {
  if (collection === "uncategorized") {
    return "AND b.folder_id IS NULL";
  }
  if (collection === "favorites") {
    return "AND b.is_favorite = 1";
  }
  return "";
}

function bookmarkOrderBy(sort: BookmarkSortMode): string {
  switch (sort) {
    case "oldest":
      return "b.created_at ASC, b.id ASC";
    case "title":
      return "b.title COLLATE NOCASE ASC, b.created_at DESC, b.id DESC";
    case "recent":
    default:
      return "b.created_at DESC, b.id DESC";
  }
}

export async function countPublicBookmarks(
  collection: BookmarkCollection
): Promise<number> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) AS count
     FROM bookmarks b
     LEFT JOIN folders f ON f.id = b.folder_id
     WHERE ${PUBLIC_BOOKMARKS_FILTER}
     ${collectionFilter(collection)}`
  );
  return row?.count ?? 0;
}

export async function listPublicBookmarks(
  collection: BookmarkCollection,
  limit = 100,
  offset = 0,
  sort: BookmarkSortMode = "recent"
): Promise<BookmarkView[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<BookmarkListRow>(
    `${BOOKMARK_SELECT}
     WHERE ${PUBLIC_BOOKMARKS_FILTER}
     ${collectionFilter(collection)}
     ORDER BY ${bookmarkOrderBy(sort)}
     LIMIT ? OFFSET ?`,
    limit,
    offset
  );
  return rows.map((row) => ({ ...mapBookmarkRow(row), folderName: row.folderName }));
}

export async function getPublicBookmarkById(
  id: string
): Promise<BookmarkView | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<BookmarkListRow>(
    `${BOOKMARK_SELECT}
     WHERE b.id = ? AND ${PUBLIC_BOOKMARKS_FILTER}`,
    id
  );

  return row
    ? { ...mapBookmarkRow(row), folderName: row.folderName ?? null }
    : null;
}

/**
 * Reader access: public bookmarks always, private bookmarks only while the
 * private-space session is unlocked.
 */
export async function getReadableBookmarkById(
  id: string
): Promise<Bookmark | null> {
  const generation = getPrivateVaultGeneration();
  const wasOpen = isPrivateVaultOpen();
  const bookmark = await getBookmarkById(id);
  if (!bookmark) {
    return null;
  }

  if (bookmark.folderId) {
    if (await isVaultFolder(bookmark.folderId)) {
      return isPrivateSpaceUnlocked() ? bookmark : null;
    }
    const database = await getDatabase();
    const folder = await database.getFirstAsync<{ isPrivate: number }>(
      "SELECT is_private AS isPrivate FROM folders WHERE id = ?",
      bookmark.folderId
    );
    if (folder?.isPrivate === 1 && !isPrivateSpaceUnlocked()) {
      return null;
    }
  }

  if (wasOpen && !isPrivateVaultGenerationCurrent(generation)) {
    return null;
  }
  return bookmark;
}

export async function listBookmarksInFolder(
  folderId: string,
  sort: BookmarkSortMode = "recent"
): Promise<Bookmark[]> {
  if (await isFolderPendingPrivate(folderId)) {
    if (!isPrivateSpaceUnlocked()) {
      throw new PrivateFolderLockedError();
    }
    return listVaultBookmarksInFolder(folderId, sort);
  }

  const database = await getDatabase();

  const folder = await database.getFirstAsync<{ isPrivate: number }>(
    "SELECT is_private AS isPrivate FROM folders WHERE id = ?",
    folderId
  );
  if (!folder) {
    if (await isVaultFolder(folderId)) {
      if (!isPrivateSpaceUnlocked()) {
        throw new PrivateFolderLockedError();
      }
      return listVaultBookmarksInFolder(folderId, sort);
    }
    throw new FolderNotFoundError();
  }
  if (folder.isPrivate === 1 && !isPrivateSpaceUnlocked()) {
    throw new PrivateFolderLockedError();
  }

  const rows = await database.getAllAsync<BookmarkRow>(
    `${BOOKMARK_SELECT}
     WHERE b.folder_id = ?
       AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}
     ORDER BY ${bookmarkOrderBy(sort)}
     LIMIT ? OFFSET ?`,
    folderId,
    200,
    0
  );
  return rows.map(mapBookmarkRow);
}

export async function createBookmark(input: CreateBookmarkInput): Promise<Bookmark> {
  if (input.folderId && (await isFolderPendingPrivate(input.folderId))) {
    throw new Error(
      "This folder is still moving to the private vault. Retry after the move finishes."
    );
  }
  const database = await getDatabase();
  const id = createId();
  const now = Date.now();

  try {
    await database.runAsync(
      `INSERT INTO bookmarks
         (id, normalized_url, original_url, canonical_url, title, title_is_user_edited, description,
          note, folder_id, source_name, domain, preview_image_path, favicon_path,
          preview_status, preview_fetched_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL, ?, ?)`,
      id,
      normalizeUrlForComparison(input.originalUrl),
      input.originalUrl,
      input.canonicalUrl,
      input.title,
      input.titleIsUserEdited ? 1 : 0,
      input.description,
      input.note,
      input.folderId,
      input.sourceName,
      input.domain,
      input.previewStatus,
      now,
      now
    );
  } catch (error) {
    const existing = await findBookmarkByUrl(input.originalUrl);
    if (existing) {
      return existing;
    }
    throw error;
  }

  const bookmark = await getBookmarkById(id);
  if (!bookmark) {
    throw new Error("The link was saved but could not be read back.");
  }
  bumpLibraryRevision();
  return bookmark;
}

export async function getBookmarkById(id: string): Promise<Bookmark | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<BookmarkRow>(
    `${BOOKMARK_SELECT}
     WHERE b.id = ? AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}`,
    id
  );
  const bookmark = row ? mapBookmarkRow(row) : null;
  if (bookmark) {
    return bookmark;
  }
  if (isPrivateVaultOpen()) {
    return getVaultBookmarkById(id);
  }
  return null;
}

/**
 * Duplicate detection is a product-level check, not a unique constraint. Only
 * public bookmarks are considered so a locked private folder cannot be probed.
 */
export async function findBookmarkByUrl(rawUrl: string): Promise<Bookmark | null> {
  const database = await getDatabase();
  const normalized = normalizeUrlForComparison(rawUrl);
  const row = await database.getFirstAsync<BookmarkRow>(
    `${BOOKMARK_SELECT}
     WHERE ${PUBLIC_BOOKMARKS_FILTER}
       AND b.normalized_url = ?
     LIMIT 1`,
    normalized
  );
  return row ? mapBookmarkRow(row) : null;
}

export async function setBookmarkFavorite(
  id: string,
  isFavorite: boolean
): Promise<void> {
  return withPrivacyWriteLock(async () => {
    const privacy = await getBookmarkPrivacy(id);
    if (privacy === "unavailable") {
      throw new Error("The private vault is locked.");
    }
    if (privacy === "private") {
      await updateVaultBookmarkFavorite(id, isFavorite);
      bumpLibraryRevision();
      return;
    }
    const database = await getDatabase();
    const result = await database.runAsync(
      "UPDATE bookmarks SET is_favorite = ?, updated_at = ? WHERE id = ?",
      isFavorite ? 1 : 0,
      Date.now(),
      id
    );

    if (result.changes === 0) {
      throw new Error("This bookmark no longer exists.");
    }
    bumpLibraryRevision();
  });
}

export async function updateBookmarkContent(
  id: string,
  input: { title: string; note: string | null }
): Promise<void> {
  const title = input.title.trim();
  if (title.length === 0) {
    throw new Error("A bookmark needs a title.");
  }

  return withPrivacyWriteLock(async () => {
    const privacy = await getBookmarkPrivacy(id);
    if (privacy === "unavailable") {
      throw new Error("The private vault is locked.");
    }
    if (privacy === "private") {
      await updateVaultBookmarkContent(id, { title, note: input.note });
      bumpLibraryRevision();
      return;
    }

    const database = await getDatabase();
    const result = await database.runAsync(
      `UPDATE bookmarks
       SET title = ?, title_is_user_edited = 1, note = ?, updated_at = ?
       WHERE id = ?`,
      title,
      input.note,
      Date.now(),
      id
    );

    if (result.changes === 0) {
      throw new Error("This bookmark no longer exists.");
    }
    bumpLibraryRevision();
  });
}

/**
 * Updates only the note without flipping title_is_user_edited, so background
 * metadata enrichment can still replace the placeholder domain title.
 */
export async function updateBookmarkNote(
  id: string,
  note: string | null
): Promise<void> {
  return withPrivacyWriteLock(async () => {
    const privacy = await getBookmarkPrivacy(id);
    if (privacy === "unavailable") {
      throw new Error("The private vault is locked.");
    }
    if (privacy === "private") {
      const existing = await getVaultBookmarkById(id);
      if (!existing) {
        throw new Error("This bookmark no longer exists.");
      }
      await updateVaultBookmarkContent(id, { title: existing.title, note });
      bumpLibraryRevision();
      return;
    }

    const database = await getDatabase();
    const result = await database.runAsync(
      "UPDATE bookmarks SET note = ?, updated_at = ? WHERE id = ?",
      note,
      Date.now(),
      id
    );

    if (result.changes === 0) {
      throw new Error("This bookmark no longer exists.");
    }
    bumpLibraryRevision();
  });
}

export async function moveBookmark(
  id: string,
  folderId: string | null
): Promise<void> {
  return withPrivacyWriteLock(async () => {
    const privacy = await getBookmarkPrivacy(id);
    if (privacy === "unavailable") {
      throw new Error("The private vault is locked.");
    }
    if (privacy === "private") {
      const database = await getDatabase();
      const publicSource = await database.getFirstAsync<{ id: string }>(
        "SELECT id FROM bookmarks WHERE id = ?",
        id
      );
      const targetIsVault = Boolean(folderId && (await isVaultFolder(folderId)));

      if (publicSource) {
        if (targetIsVault && folderId) {
          await movePublicBookmarkToVault(id, folderId);
        } else {
          await moveVaultBookmarkToPublic(id, folderId);
        }
        bumpLibraryRevision();
        return;
      }

      if (targetIsVault && folderId) {
        await moveVaultBookmark(id, folderId);
        bumpLibraryRevision();
        return;
      }
      await moveVaultBookmarkToPublic(id, folderId);
      bumpLibraryRevision();
      return;
    }

    if (folderId && (await isVaultFolder(folderId))) {
      await movePublicBookmarkToVault(id, folderId);
      bumpLibraryRevision();
      return;
    }

    const database = await getDatabase();
    const result = await database.runAsync(
      "UPDATE bookmarks SET folder_id = ?, updated_at = ? WHERE id = ?",
      folderId,
      Date.now(),
      id
    );

    if (result.changes === 0) {
      throw new Error("This bookmark no longer exists.");
    }
    bumpLibraryRevision();
  });
}

export async function updateBookmarkPreviewAsset(
  id: string,
  input: {
    previewImagePath: string | null;
    previewStatus: PreviewStatus;
    previewFetchedAt: number;
  }
): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `UPDATE bookmarks
     SET preview_image_path = ?, preview_status = ?, preview_fetched_at = ?, updated_at = ?
     WHERE id = ?`,
    input.previewImagePath,
    input.previewStatus,
    input.previewFetchedAt,
    Date.now(),
    id
  );
}

/**
 * Records a failed preview refresh without touching the image or metadata.
 */
export async function markBookmarkPreviewFailed(id: string): Promise<void> {
  const database = await getDatabase();
  const now = Date.now();
  await database.runAsync(
    `UPDATE bookmarks
     SET preview_status = 'failed', preview_fetched_at = ?, updated_at = ?
     WHERE id = ?`,
    now,
    now,
    id
  );
}

export async function updateBookmarkMetadata(
  id: string,
  input: {
    title: string | null;
    description: string | null;
    sourceName: string | null;
    canonicalUrl: string | null;
    previewStatus: PreviewStatus;
    previewFetchedAt: number;
    previewImagePath: string | null;
  }
): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `UPDATE bookmarks
     SET title = CASE
           WHEN title_is_user_edited = 0 AND ? IS NOT NULL THEN ?
           ELSE title
         END,
         description = COALESCE(?, description),
         source_name = COALESCE(?, source_name),
         canonical_url = COALESCE(?, canonical_url),
         preview_status = ?,
         preview_fetched_at = ?,
         preview_image_path = ?,
         updated_at = ?
     WHERE id = ?`,
    input.title,
    input.title,
    input.description,
    input.sourceName,
    input.canonicalUrl,
    input.previewStatus,
    input.previewFetchedAt,
    input.previewImagePath,
    Date.now(),
    id
  );
}

export async function deleteBookmark(id: string): Promise<void> {
  return withPrivacyWriteLock(async () => {
    const generation = getPrivateVaultGeneration();
    const privacy = await getBookmarkPrivacy(id);
    if (privacy === "unavailable") {
      throw new Error("The private vault is locked.");
    }
    const database = await getDatabase();
    const publicRow = await database.getFirstAsync<{
      previewImagePath: string | null;
    }>(
      "SELECT preview_image_path AS previewImagePath FROM bookmarks WHERE id = ?",
      id
    );

    if (publicRow) {
      try {
        await database.withTransactionAsync(async () => {
          await database.runAsync(
            "DELETE FROM article_contents WHERE bookmark_id = ?",
            id
          );
          await database.runAsync(
            "DELETE FROM app_settings WHERE key IN (?, ?)",
            `reader_progress:${id}`,
            `reader_annotations:${id}`
          );
          await database.runAsync("DELETE FROM bookmarks WHERE id = ?", id);
        });
      } catch (error) {
        console.warn("[delete]", id, error);
        throw error;
      }
      if (publicRow.previewImagePath) {
        try {
          const refRow = await database.getFirstAsync<{ count: number }>(
            "SELECT COUNT(*) AS count FROM bookmarks WHERE preview_image_path = ?",
            publicRow.previewImagePath
          );
          if ((refRow?.count ?? 0) === 0) {
            deletePreviewImage(publicRow.previewImagePath);
          }
        } catch (error) {
          console.warn("Could not verify preview image references after delete.", error);
        }
      }
      await cleanupUnreferencedArticleImages(database);
    }

    if (await isVaultBookmark(id)) {
      await deleteVaultBookmark(id);
    } else if (!publicRow) {
      throw new Error("This bookmark no longer exists.");
    }

    if (privacy === "private" && !isPrivateVaultGenerationCurrent(generation)) {
      throw new Error(
        "The private session ended during deletion. The deletion is incomplete; retry after unlocking."
      );
    }

    await completeBookmarkTransfer(id);
    bumpLibraryRevision();
  });
}

export async function searchPublicBookmarks(
  rawQuery: string,
  limit = 60,
  filter: BookmarkListFilter = "all"
): Promise<BookmarkView[]> {
  const query = rawQuery.trim();
  if (query.length === 0) {
    return [];
  }

  // Apply Unread/Quick filters before limiting results so older matching
  // bookmarks are never hidden by the top-60 cap.
  const applyFilter = (rows: BookmarkListRow[]): BookmarkView[] => {
    const mapped = rows.map((row) => ({
      ...mapBookmarkRow(row),
      folderName: row.folderName,
    }));
    const filtered =
      filter === "all" ? mapped : filterBookmarkList(mapped, filter);
    return filtered.slice(0, limit);
  };

  const database = await getDatabase();
  if (query.length >= 3 && (await hasBookmarkFts(database))) {
    const phrase = `"${query.replace(/"/g, '""')}"`;
    try {
      const ftsSql = `${BOOKMARK_SELECT}
         JOIN bookmark_search bs ON bs.bookmark_id = b.id
         WHERE ${PUBLIC_BOOKMARKS_FILTER}
           AND bookmark_search MATCH ?
         ORDER BY bm25(bookmark_search), b.created_at DESC, b.id DESC${
           filter === "all" ? "\n         LIMIT ?" : ""
         }`;
      const rows =
        filter === "all"
          ? await database.getAllAsync<BookmarkListRow>(ftsSql, phrase, limit)
          : await database.getAllAsync<BookmarkListRow>(ftsSql, phrase);
      return applyFilter(rows);
    } catch {
      // A missing or malformed FTS index must not break search.
    }
  }

  const pattern = `%${escapeLikePattern(query)}%`;
  const likeSql = `${BOOKMARK_SELECT}
     WHERE ${PUBLIC_BOOKMARKS_FILTER}
       AND (
         b.title LIKE ? ESCAPE '\\'
         OR b.original_url LIKE ? ESCAPE '\\'
         OR b.domain LIKE ? ESCAPE '\\'
         OR b.description LIKE ? ESCAPE '\\'
         OR b.note LIKE ? ESCAPE '\\'
         OR f.name LIKE ? ESCAPE '\\'
       )
     ORDER BY b.created_at DESC, b.id DESC${filter === "all" ? "\n     LIMIT ?" : ""}`;

  const rows =
    filter === "all"
      ? await database.getAllAsync<BookmarkListRow>(
          likeSql,
          pattern,
          pattern,
          pattern,
          pattern,
          pattern,
          pattern,
          limit
        )
      : await database.getAllAsync<BookmarkListRow>(
          likeSql,
          pattern,
          pattern,
          pattern,
          pattern,
          pattern,
          pattern
        );

  return applyFilter(rows);
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

let bookmarkFtsAvailable: boolean | null = null;

async function hasBookmarkFts(
  database: Awaited<ReturnType<typeof getDatabase>>
): Promise<boolean> {
  if (bookmarkFtsAvailable !== null) {
    return bookmarkFtsAvailable;
  }
  const row = await database.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'bookmark_search'"
  );
  bookmarkFtsAvailable = Boolean(row);
  return bookmarkFtsAvailable;
}
