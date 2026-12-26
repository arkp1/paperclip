export type BookmarkListFilter = "all" | "unread" | "quick";

export const BOOKMARK_LIST_FILTERS: {
  key: BookmarkListFilter;
  label: string;
}[] = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "quick", label: "Quick" },
];

export const UNREAD_MAX_PROGRESS = 0.03;
export const QUICK_MAX_MINUTES = 5;
export const READING_WPM = 220;

type FilterableBookmark = {
  readingProgress?: number | null;
  wordCount?: number | null;
};

export function estimateReadMinutes(
  wordCount: number | null | undefined
): number | null {
  if (
    typeof wordCount !== "number" ||
    !Number.isFinite(wordCount) ||
    wordCount <= 0
  ) {
    return null;
  }
  return Math.max(1, Math.round(wordCount / READING_WPM));
}

export function isUnreadBookmarkItem(bookmark: FilterableBookmark): boolean {
  const progress = bookmark.readingProgress;
  return (
    progress == null ||
    !Number.isFinite(progress) ||
    progress <= UNREAD_MAX_PROGRESS
  );
}

export function isQuickBookmarkItem(bookmark: FilterableBookmark): boolean {
  const minutes = estimateReadMinutes(bookmark.wordCount);
  return minutes != null && minutes <= QUICK_MAX_MINUTES;
}

export function filterBookmarkList<T extends FilterableBookmark>(
  bookmarks: readonly T[],
  filter: BookmarkListFilter
): T[] {
  if (filter === "unread") {
    return bookmarks.filter(isUnreadBookmarkItem);
  }
  if (filter === "quick") {
    return bookmarks.filter(isQuickBookmarkItem);
  }
  return [...bookmarks];
}
