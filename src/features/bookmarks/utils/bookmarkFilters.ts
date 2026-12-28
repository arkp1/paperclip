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
export const MIN_ARTICLE_WORD_COUNT = 150;
export const READING_WPM = 220;

type FilterableBookmark = {
  originalUrl?: string | null;
  canonicalUrl?: string | null;
  readingProgress?: number | null;
  wordCount?: number | null;
};

function isVideoUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") {
    return false;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.trim().toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
    const path = parsed.pathname.toLowerCase();
    const matches = (target: string) => host === target || host.endsWith(`.${target}`);
    if (matches("youtube.com")) {
      return (
        path === "/watch" ||
        path.startsWith("/watch/") ||
        path === "/shorts" ||
        path.startsWith("/shorts/") ||
        path.startsWith("/live/")
      );
    }
    if (host === "youtu.be") return /^\/[^/]+/.test(path);
    if (host === "vimeo.com") return /^\/\d+(?:\/|$)/.test(path) || /^\/video\/\d+(?:\/|$)/.test(path);
    if (host === "player.vimeo.com") return /^\/video\/\d+(?:\/|$)/.test(path);
    if (matches("twitch.tv")) return true;
    if (matches("dailymotion.com")) return path.startsWith("/video/");
    if (host === "dai.ly") return /^\/[^/]+/.test(path);
    if (matches("tiktok.com")) return /\/video\//.test(path);
    return false;
  } catch {
    return false;
  }
}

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

const CODE_HOST_DOMAINS = [
  "github.com",
  "gist.github.com",
  "raw.githubusercontent.com",
  "gitlab.com",
  "bitbucket.org",
  "codeberg.org",
];

function isCodeHostUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") {
    return false;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.trim().toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
    if (!host || host === "github.io" || host.endsWith(".github.io")) {
      return false;
    }
    return CODE_HOST_DOMAINS.includes(host);
  } catch {
    return false;
  }
}

export function isQuickBookmarkItem(bookmark: FilterableBookmark): boolean {
  if (isVideoUrl(bookmark.originalUrl) || isVideoUrl(bookmark.canonicalUrl)) {
    return false;
  }
  if (isCodeHostUrl(bookmark.originalUrl) || isCodeHostUrl(bookmark.canonicalUrl)) {
    return false;
  }
  if (
    typeof bookmark.wordCount !== "number" ||
    !Number.isFinite(bookmark.wordCount) ||
    bookmark.wordCount < MIN_ARTICLE_WORD_COUNT
  ) {
    return false;
  }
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
