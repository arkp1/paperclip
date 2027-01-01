import { getDatabase } from "@/core/database/database";
import { PUBLIC_BOOKMARK_TRANSFER_FILTER } from "@/core/database/vaultTransferState";
import type { BookmarkView, PreviewStatus } from "@/features/bookmarks/types";
import {
  compareBookmarksByCreatedDesc,
  normalizeTimestampMs,
  type HomeHighlightColor,
  type HomeHighlightItem,
} from "@/features/home/smartHero";

export type HomeBookmarkView = BookmarkView & {
  wordCount: number | null;
  readingUpdatedAt: number | null;
};

type HomeBookmarkRow = {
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
  folderName: string | null;
  readingProgressRaw: string | null;
  wordCount: number | null;
};

type AnnotationSettingRow = {
  key: string;
  value: string;
  bookmarkTitle: string;
  bookmarkDomain: string | null;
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

function toPreviewStatus(value: string): PreviewStatus {
  return PREVIEW_STATUSES.includes(value as PreviewStatus)
    ? (value as PreviewStatus)
    : "pending";
}

function parseProgressPayload(raw: string | null): {
  progress: number | null;
  updatedAt: number | null;
} {
  if (!raw) {
    return { progress: null, updatedAt: null };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return { progress: null, updatedAt: null };
    }
    const record = parsed as { progress?: unknown; updatedAt?: unknown };
    const progress =
      typeof record.progress === "number" && Number.isFinite(record.progress)
        ? Math.max(0, Math.min(1, record.progress))
        : null;
    const updatedAt =
      typeof record.updatedAt === "number" && Number.isFinite(record.updatedAt)
        ? record.updatedAt
        : null;
    return { progress, updatedAt };
  } catch {
    return { progress: null, updatedAt: null };
  }
}

function isHighlightColor(value: unknown): value is HomeHighlightColor {
  return (
    value === "yellow" ||
    value === "green" ||
    value === "blue" ||
    value === "pink"
  );
}

function extractHighlightText(entry: {
  selectedText?: unknown;
  quote?: unknown;
  blockKey?: unknown;
}): string {
  if (typeof entry.selectedText === "string" && entry.selectedText.trim()) {
    return entry.selectedText.trim();
  }
  if (typeof entry.quote === "string" && entry.quote.trim()) {
    return entry.quote.trim();
  }
  if (typeof entry.blockKey === "string") {
    const colon = entry.blockKey.indexOf(":");
    if (colon >= 0) {
      const candidate = entry.blockKey.slice(colon + 1).trim();
      if (candidate.length >= 16) {
        return candidate;
      }
    }
  }
  return "";
}

const HOME_BOOKMARK_SELECT = `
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
  f.name AS folderName,
  (SELECT value FROM app_settings WHERE key = 'reader_progress:' || b.id) AS readingProgressRaw,
  ac.word_count AS wordCount
FROM bookmarks b
LEFT JOIN folders f ON f.id = b.folder_id
LEFT JOIN article_contents ac ON ac.bookmark_id = b.id
`;

function mapHomeBookmarkRow(row: HomeBookmarkRow): HomeBookmarkView {
  const { progress, updatedAt } = parseProgressPayload(row.readingProgressRaw);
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
    createdAt: normalizeTimestampMs(row.createdAt),
    updatedAt: normalizeTimestampMs(row.updatedAt),
    folderName: row.folderName,
    readingProgress: progress,
    readingUpdatedAt: updatedAt,
    wordCount: typeof row.wordCount === "number" ? row.wordCount : null,
  };
}

/**
 * Read-only query for Home: loads public bookmarks enriched with cached
 * `article_contents.word_count` and parsed `reader_progress` timestamp.
 * Never touches schema and never exposes private vault rows.
 */
export async function listHomePublicBookmarks(
  limit = 60
): Promise<HomeBookmarkView[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<HomeBookmarkRow>(
    `${HOME_BOOKMARK_SELECT}
     WHERE ${PUBLIC_BOOKMARKS_FILTER}
     ORDER BY b.created_at DESC, b.id DESC
     LIMIT ?`,
    limit
  );

  return rows.map(mapHomeBookmarkRow).sort(compareBookmarksByCreatedDesc);
}

/**
 * Loads public bookmarks that have saved reading progress across the entire
 * public library so Continue reading is not restricted to the newest 60 saves.
 */
export async function listHomeContinueCandidates(): Promise<HomeBookmarkView[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<HomeBookmarkRow>(
    `${HOME_BOOKMARK_SELECT}
     INNER JOIN app_settings s ON s.key = 'reader_progress:' || b.id
     WHERE ${PUBLIC_BOOKMARKS_FILTER}`
  );

  return rows.map(mapHomeBookmarkRow);
}

/**
 * Loads public extracted articles (`word_count >= 150`) across the entire
 * public library so Rediscover is not restricted to the newest 60 saves.
 */
export async function listHomeRediscoverCandidates(): Promise<HomeBookmarkView[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<HomeBookmarkRow>(
    `${HOME_BOOKMARK_SELECT}
     WHERE ${PUBLIC_BOOKMARKS_FILTER}
       AND ac.word_count >= 150
     ORDER BY b.created_at DESC, b.id DESC`
  );

  return rows.map(mapHomeBookmarkRow).sort(compareBookmarksByCreatedDesc);
}

/**
 * Read-only query for public highlights stored in `app_settings` under
 * `reader_annotations:<bookmarkId>`. Strictly joined against public bookmarks
 * so private vault highlights can never appear on Home.
 */
export async function listHomePublicHighlights(): Promise<HomeHighlightItem[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<AnnotationSettingRow>(
    `SELECT
       s.key,
       s.value,
       b.title AS bookmarkTitle,
       b.domain AS bookmarkDomain
     FROM app_settings s
     INNER JOIN bookmarks b ON s.key = 'reader_annotations:' || b.id
     LEFT JOIN folders f ON f.id = b.folder_id
     WHERE ${PUBLIC_BOOKMARKS_FILTER}`
  );

  const items: HomeHighlightItem[] = [];
  for (const row of rows) {
    const bookmarkId = row.key.replace(/^reader_annotations:/, "");
    if (!bookmarkId) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.value);
    } catch {
      continue;
    }
    if (!Array.isArray(parsed)) {
      continue;
    }
    for (const raw of parsed) {
      if (!raw || typeof raw !== "object") {
        continue;
      }
      const entry = raw as {
        id?: unknown;
        color?: unknown;
        note?: unknown;
        createdAt?: unknown;
        selectedText?: unknown;
        quote?: unknown;
        blockKey?: unknown;
      };
      if (typeof entry.id !== "string" || !isHighlightColor(entry.color)) {
        continue;
      }
      const text = extractHighlightText(entry);
      if (!text) {
        continue;
      }
      items.push({
        id: entry.id,
        bookmarkId,
        bookmarkTitle: row.bookmarkTitle,
        bookmarkDomain: row.bookmarkDomain,
        text,
        note: typeof entry.note === "string" ? entry.note.trim() : "",
        color: entry.color,
        createdAt:
          typeof entry.createdAt === "number" && Number.isFinite(entry.createdAt)
            ? entry.createdAt
            : 0,
      });
    }
  }
  return items;
}
