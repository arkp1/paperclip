export type HomeHighlightColor = "yellow" | "green" | "blue" | "pink";

export type HomeBookmarkLike = {
  id: string;
  title: string;
  domain: string | null;
  originalUrl: string;
  previewImagePath: string | null;
  readingProgress?: number | null;
  readingUpdatedAt?: number | null;
  wordCount?: number | null;
  createdAt: number;
  updatedAt: number;
};

export type HomeHighlightItem = {
  id: string;
  bookmarkId: string;
  bookmarkTitle: string;
  bookmarkDomain: string | null;
  text: string;
  note: string;
  color: HomeHighlightColor;
  createdAt: number;
};

export type HeroContinueCard<T extends HomeBookmarkLike> = {
  kind: "continue";
  key: string;
  bookmark: T;
  progressPercent: number;
  readTimeMinutes: number | null;
};

export type HeroRediscoverCard<T extends HomeBookmarkLike> = {
  kind: "rediscover";
  key: string;
  bookmark: T;
  readTimeMinutes: number | null;
};

export type HeroHighlightCard = {
  kind: "highlight";
  key: string;
  highlight: HomeHighlightItem;
};

export type HeroCard<T extends HomeBookmarkLike> =
  | HeroContinueCard<T>
  | HeroRediscoverCard<T>
  | HeroHighlightCard;

export type HomeInboxFilter = "all" | "unread" | "quick";

export const CONTINUE_MIN_PROGRESS = 0.03;
export const CONTINUE_MAX_PROGRESS = 0.92;
export const QUICK_READ_MAX_MINUTES = 5;
export const WORDS_PER_MINUTE = 220;
export const MAX_REDISCOVER_CARDS = 2;

export function estimateReadTimeMinutes(
  wordCount: number | null | undefined
): number | null {
  if (typeof wordCount !== "number" || !Number.isFinite(wordCount) || wordCount <= 0) {
    return null;
  }
  return Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE));
}

export function localDateKey(nowMs: number = Date.now()): string {
  const date = new Date(nowMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Deterministic FNV-1a 32-bit hash for daily edition ordering. */
export function seededHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function isContinueReadingCandidate(
  bookmark: Pick<HomeBookmarkLike, "readingProgress">
): boolean {
  const p = bookmark.readingProgress;
  return (
    typeof p === "number" &&
    Number.isFinite(p) &&
    p > CONTINUE_MIN_PROGRESS &&
    p < CONTINUE_MAX_PROGRESS
  );
}

export function isUnreadBookmark(
  bookmark: Pick<HomeBookmarkLike, "readingProgress">
): boolean {
  const p = bookmark.readingProgress;
  return p == null || !Number.isFinite(p) || p <= CONTINUE_MIN_PROGRESS;
}

export function countUnreadBookmarks(
  bookmarks: readonly Pick<HomeBookmarkLike, "readingProgress">[]
): number {
  let count = 0;
  for (const bookmark of bookmarks) {
    if (isUnreadBookmark(bookmark)) {
      count += 1;
    }
  }
  return count;
}

function rediscoverTier(bookmark: HomeBookmarkLike): number {
  const hasImage = Boolean(bookmark.previewImagePath);
  const hasText = typeof bookmark.wordCount === "number" && bookmark.wordCount > 0;
  if (hasImage && hasText) {
    return 0;
  }
  if (hasImage || hasText) {
    return 1;
  }
  return 2;
}

/**
 * Pure selector for Home's Smart Hero Deck.
 * - Card 1: Most recently opened in-progress public link (0.03 < progress < 0.92).
 * - Cards 2–3: Up to 2 unread public links saved earlier, preferring items with
 *   preview image + extracted article text, ordered deterministically by local date.
 * - Optional Highlight Slip card: 1 public highlight slip when available.
 * Returns `heroBookmarkIds` so the default "Recently saved" preview never repeats them.
 */
export function buildSmartHeroDeck<T extends HomeBookmarkLike>(
  bookmarks: readonly T[],
  highlights: readonly HomeHighlightItem[] = [],
  options?: {
    dateKey?: string;
    nowMs?: number;
    continueCandidates?: readonly T[];
  }
): { cards: HeroCard<T>[]; heroBookmarkIds: Set<string> } {
  const dateKey = options?.dateKey ?? localDateKey(options?.nowMs);
  const cards: HeroCard<T>[] = [];
  const heroBookmarkIds = new Set<string>();

  const continuePool =
    options?.continueCandidates && options.continueCandidates.length > 0
      ? options.continueCandidates
      : bookmarks;

  if (bookmarks.length === 0 && continuePool.length === 0) {
    return { cards, heroBookmarkIds };
  }

  // 1. Continue reading (scans full public continue candidates when provided)
  const continueCandidates = continuePool
    .filter(isContinueReadingCandidate)
    .sort((a, b) => {
      const aTime = a.readingUpdatedAt || a.updatedAt || a.createdAt;
      const bTime = b.readingUpdatedAt || b.updatedAt || b.createdAt;
      if (bTime !== aTime) {
        return bTime - aTime;
      }
      return a.id.localeCompare(b.id);
    });

  const continuePick = continueCandidates[0];
  if (continuePick) {
    const rawProgress = continuePick.readingProgress ?? 0;
    cards.push({
      kind: "continue",
      key: `continue:${continuePick.id}`,
      bookmark: continuePick,
      progressPercent: Math.round(Math.max(0, Math.min(1, rawProgress)) * 100),
      readTimeMinutes: estimateReadTimeMinutes(continuePick.wordCount),
    });
    heroBookmarkIds.add(continuePick.id);
  }

  // 2. Rediscover (up to 2 unread public links saved earlier)
  const unreadPool = bookmarks.filter(
    (bookmark) => !heroBookmarkIds.has(bookmark.id) && isUnreadBookmark(bookmark)
  );

  // If the library has plenty of unread items, skip the single newest saved item
  // so Rediscover favors earlier saves over what the user just clipped.
  const newestUnreadId =
    unreadPool.length >= 4
      ? unreadPool.reduce((newest, current) =>
          current.createdAt > newest.createdAt ? current : newest
        ).id
      : null;

  const rediscoverPool = newestUnreadId
    ? unreadPool.filter((bookmark) => bookmark.id !== newestUnreadId)
    : unreadPool;

  const rankedRediscover = [...rediscoverPool].sort((a, b) => {
    const tierDiff = rediscoverTier(a) - rediscoverTier(b);
    if (tierDiff !== 0) {
      return tierDiff;
    }
    const hashA = seededHash(`${dateKey}:rediscover:${a.id}`);
    const hashB = seededHash(`${dateKey}:rediscover:${b.id}`);
    if (hashA !== hashB) {
      return hashA - hashB;
    }
    return a.id.localeCompare(b.id);
  });

  for (const pick of rankedRediscover.slice(0, MAX_REDISCOVER_CARDS)) {
    cards.push({
      kind: "rediscover",
      key: `rediscover:${pick.id}`,
      bookmark: pick,
      readTimeMinutes: estimateReadTimeMinutes(pick.wordCount),
    });
    heroBookmarkIds.add(pick.id);
  }

  // 3. Optional Highlight Slip card (only for valid public highlights with quote text)
  const publicBookmarkIds = new Set(bookmarks.map((bookmark) => bookmark.id));
  const validHighlights = highlights.filter(
    (highlight) =>
      publicBookmarkIds.has(highlight.bookmarkId) &&
      highlight.text.trim().length > 0
  );

  if (validHighlights.length > 0) {
    const rankedHighlights = [...validHighlights].sort((a, b) => {
      const hashA = seededHash(`${dateKey}:highlight:${a.id}`);
      const hashB = seededHash(`${dateKey}:highlight:${b.id}`);
      if (hashA !== hashB) {
        return hashA - hashB;
      }
      return a.id.localeCompare(b.id);
    });

    const chosen = rankedHighlights[0];
    if (chosen) {
      cards.push({
        kind: "highlight",
        key: `highlight:${chosen.id}`,
        highlight: chosen,
      });
      heroBookmarkIds.add(chosen.bookmarkId);
    }
  }

  return { cards, heroBookmarkIds };
}

/**
 * Filters bookmarks for Home's segmented inbox.
 * - `all`: excludes IDs surfaced in the Smart Hero Deck so nothing repeats on Home.
 * - `unread`: shows all matching unread items (including those featured in hero).
 * - `quick`: shows all matching articles with estimated read time <= 5 min.
 */
export function filterHomeBookmarks<T extends HomeBookmarkLike>(
  bookmarks: readonly T[],
  filter: HomeInboxFilter,
  heroBookmarkIds: ReadonlySet<string>,
  limit?: number
): T[] {
  let result: T[];
  if (filter === "unread") {
    result = bookmarks.filter(isUnreadBookmark);
  } else if (filter === "quick") {
    result = bookmarks.filter((bookmark) => {
      const minutes = estimateReadTimeMinutes(bookmark.wordCount);
      return minutes != null && minutes <= QUICK_READ_MAX_MINUTES;
    });
  } else {
    result = bookmarks.filter((bookmark) => !heroBookmarkIds.has(bookmark.id));
  }
  return typeof limit === "number" ? result.slice(0, limit) : result;
}
