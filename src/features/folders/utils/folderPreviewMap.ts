export const FOLDER_UNREAD_PROGRESS_THRESHOLD = 0.03;
export const FOLDER_PREVIEW_MAX_IMAGES = 3;

export type FolderPreviewEntry = {
  previewUrls: string[];
  totalCount: number;
  unreadCount: number;
};

export type FolderPreviewBookmarkInput = {
  folderId: string | null | undefined;
  previewImagePath?: string | null;
  imageUrl?: string | null;
  readingProgress?: number | null;
  readingProgressRaw?: string | null;
  isPrivate?: boolean | null;
};

export function isValidPreviewImagePath(
  value: string | null | undefined
): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (lower === "null" || lower === "undefined") {
    return null;
  }
  return trimmed;
}

export function parseReadingProgressValue(
  raw: string | null | undefined
): number | null {
  if (typeof raw !== "string" || !raw.trim()) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const value = (parsed as { progress?: unknown }).progress;
    if (typeof value === "number" && Number.isFinite(value)) {
      return Math.max(0, Math.min(1, value));
    }
    return null;
  } catch {
    return null;
  }
}

export function isFolderBookmarkUnread(
  progress: number | null | undefined
): boolean {
  if (typeof progress !== "number" || !Number.isFinite(progress) || progress <= 0) {
    return true;
  }
  return Math.min(1, progress) <= FOLDER_UNREAD_PROGRESS_THRESHOLD;
}

/**
 * Single O(N) pass building a Map of folder previews and unread counts.
 * - Filters out invalid/empty preview paths.
 * - Deduplicates preview URLs per folder and caps at 3.
 * - Always clears `previewUrls` to `[]` for private/locked folders so private
 *   imagery can never leak visually.
 */
export function buildFolderPreviewMap(
  bookmarks: readonly FolderPreviewBookmarkInput[],
  privateFolderIds?: ReadonlySet<string>
): Map<string, FolderPreviewEntry> {
  const map = new Map<string, FolderPreviewEntry>();
  const seenUrls = new Map<string, Set<string>>();

  for (const bookmark of bookmarks) {
    const folderId = bookmark.folderId;
    if (!folderId) {
      continue;
    }

    const isPrivateFolder =
      bookmark.isPrivate === true ||
      (privateFolderIds ? privateFolderIds.has(folderId) : false);

    let entry = map.get(folderId);
    if (!entry) {
      entry = { previewUrls: [], totalCount: 0, unreadCount: 0 };
      map.set(folderId, entry);
    }

    if (isPrivateFolder) {
      // Strictly mask previews for private/locked folders.
      entry.previewUrls = [];
      continue;
    }

    entry.totalCount += 1;

    const progress =
      typeof bookmark.readingProgress === "number" ||
      bookmark.readingProgress === null
        ? bookmark.readingProgress
        : parseReadingProgressValue(bookmark.readingProgressRaw);
    if (isFolderBookmarkUnread(progress)) {
      entry.unreadCount += 1;
    }

    if (entry.previewUrls.length >= FOLDER_PREVIEW_MAX_IMAGES) {
      continue;
    }

    const candidate =
      isValidPreviewImagePath(bookmark.previewImagePath) ??
      isValidPreviewImagePath(bookmark.imageUrl);
    if (!candidate) {
      continue;
    }

    let seen = seenUrls.get(folderId);
    if (!seen) {
      seen = new Set<string>();
      seenUrls.set(folderId, seen);
    }
    if (!seen.has(candidate)) {
      seen.add(candidate);
      entry.previewUrls.push(candidate);
    }
  }

  // Ensure any privateFolderIds passed explicitly have masked entries if present.
  if (privateFolderIds) {
    for (const folderId of privateFolderIds) {
      const existing = map.get(folderId);
      if (existing) {
        existing.previewUrls = [];
      }
    }
  }

  return map;
}

/**
 * Returns deduplicated preview paths capped at 3 for public folders, and
 * strictly `[]` for private/locked folders.
 */
export function resolveFolderPreviewPaths(
  folder: {
    id: string;
    isPrivate: boolean;
    previewThumbnails?: readonly string[];
  },
  previewMap?: ReadonlyMap<string, FolderPreviewEntry>
): string[] {
  if (folder.isPrivate) {
    return [];
  }
  const source =
    previewMap?.get(folder.id)?.previewUrls ?? folder.previewThumbnails ?? [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of source) {
    const valid = isValidPreviewImagePath(raw);
    if (!valid || seen.has(valid)) {
      continue;
    }
    seen.add(valid);
    result.push(valid);
    if (result.length >= FOLDER_PREVIEW_MAX_IMAGES) {
      break;
    }
  }
  return result;
}

/**
 * Formats secondary metadata inside a peeking folder pocket:
 *   - Private & masked count -> "Locked"
 *   - 0 items -> "Empty"
 *   - 1 item -> "1 link" / "1 link · 1 unread"
 *   - N items with unread -> "5 links · 2 unread"
 *   - N items, 0 unread -> "5 links"
 */
export function formatFolderPocketMeta(
  totalCount: number | null | undefined,
  unreadCount: number | null | undefined,
  isPrivate = false
): string {
  if (isPrivate && totalCount == null) {
    return "Locked";
  }
  const total = typeof totalCount === "number" && totalCount > 0 ? totalCount : 0;
  if (total === 0) {
    return "Empty";
  }
  const unit = total === 1 ? "link" : "links";
  const unread =
    typeof unreadCount === "number" && unreadCount > 0
      ? Math.min(total, unreadCount)
      : 0;
  if (unread > 0) {
    return `${total} ${unit} · ${unread} unread`;
  }
  return `${total} ${unit}`;
}
