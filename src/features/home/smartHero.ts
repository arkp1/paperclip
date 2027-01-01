export type HomeHighlightColor = "yellow" | "green" | "blue" | "pink";

export type HomeBookmarkLike = {
  id: string;
  title: string;
  domain: string | null;
  originalUrl: string;
  canonicalUrl?: string | null;
  previewImagePath: string | null;
  readingProgress?: number | null;
  readingUpdatedAt?: number | null;
  wordCount?: number | null;
  isPrivate?: boolean | null;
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
  isPrivate?: boolean | null;
  createdAt: number;
};

export type HeroArticleKind =
  | "continue"
  | "quick"
  | "rediscover"
  | "deep"
  | "worth"
  | "reread";

export type HeroArticleCard<T extends HomeBookmarkLike> = {
  kind: HeroArticleKind;
  key: string;
  bookmark: T;
  progressPercent: number;
  readTimeMinutes: number | null;
};

export type HeroHighlightCard = {
  kind: "highlight";
  key: string;
  highlight: HomeHighlightItem;
};

export type HeroCard<T extends HomeBookmarkLike> =
  | HeroArticleCard<T>
  | HeroHighlightCard;

export type HomeInboxFilter = "all" | "unread" | "quick";

export const HERO_MAX_CARDS = 4;
export const CONTINUE_MIN_PROGRESS = 0.03;
export const CONTINUE_MAX_PROGRESS = 0.95;
export const QUICK_READ_MAX_MINUTES = 5;
export const DEEP_DIVE_MIN_MINUTES = 8;
export const REDISCOVER_MIN_AGE_MS = 3 * 86_400_000;
export const MIN_ARTICLE_WORD_COUNT = 150;
export const WORDS_PER_MINUTE = 220;

const CODE_HOST_DOMAINS = [
  "github.com",
  "gist.github.com",
  "raw.githubusercontent.com",
  "gitlab.com",
  "bitbucket.org",
  "codeberg.org",
];

function parseHostPath(rawUrl: string | null | undefined): {
  host: string;
  path: string;
} | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return {
      host: parsed.hostname
        .trim()
        .toLowerCase()
        .replace(/^www\./, "")
        .replace(/\.+$/, ""),
      path: parsed.pathname.toLowerCase(),
    };
  } catch {
    return null;
  }
}

function isVideoUrl(rawUrl: string | null | undefined): boolean {
  const parsed = parseHostPath(rawUrl);
  if (!parsed) return false;
  const { host, path } = parsed;
  const match = (target: string) => host === target || host.endsWith(`.${target}`);
  if (match("youtube.com")) {
    return (
      path === "/watch" ||
      path.startsWith("/watch/") ||
      path === "/shorts" ||
      path.startsWith("/shorts/") ||
      path.startsWith("/live/")
    );
  }
  if (host === "youtu.be" || host === "dai.ly") return /^\/[^/]+/.test(path);
  if (host === "vimeo.com") return /^\/(?:video\/)?\d+(?:\/|$)/.test(path);
  if (host === "player.vimeo.com") return /^\/video\/\d+(?:\/|$)/.test(path);
  if (match("twitch.tv")) return true;
  if (match("dailymotion.com")) return path.startsWith("/video/");
  if (match("tiktok.com")) return /\/video\//.test(path);
  return false;
}

function isCodeHostUrl(rawUrl: string | null | undefined): boolean {
  const parsed = parseHostPath(rawUrl);
  if (!parsed) return false;
  const { host } = parsed;
  if (!host || host === "github.io" || host.endsWith(".github.io")) return false;
  return CODE_HOST_DOMAINS.includes(host);
}

function defaultIsArticle(bookmark: HomeBookmarkLike): boolean {
  if (isVideoUrl(bookmark.originalUrl) || isVideoUrl(bookmark.canonicalUrl)) {
    return false;
  }
  if (isCodeHostUrl(bookmark.originalUrl) || isCodeHostUrl(bookmark.canonicalUrl)) {
    return false;
  }
  return (
    typeof bookmark.wordCount === "number" &&
    Number.isFinite(bookmark.wordCount) &&
    bookmark.wordCount >= MIN_ARTICLE_WORD_COUNT
  );
}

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

function dailyJitter(todayKey: string, id: string): number {
  return (seededHash(`${todayKey}:${id}`) & 0xffff) / 0x10000;
}

export function normalizeTimestampMs(value: unknown): number {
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
    // Handle SQLite CURRENT_TIMESTAMP ("YYYY-MM-DD HH:MM:SS") as UTC too.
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

export function compareBookmarksByCreatedDesc(
  a: Pick<HomeBookmarkLike, "id" | "createdAt">,
  b: Pick<HomeBookmarkLike, "id" | "createdAt">
): number {
  const diff = normalizeTimestampMs(b.createdAt) - normalizeTimestampMs(a.createdAt);
  if (diff !== 0) return diff;
  if (b.id > a.id) return 1;
  if (b.id < a.id) return -1;
  return 0;
}

function normalizedProgress(bookmark: Pick<HomeBookmarkLike, "readingProgress">): number {
  const p = bookmark.readingProgress;
  if (typeof p !== "number" || !Number.isFinite(p) || p <= 0) return 0;
  return Math.min(1, p);
}

export function isUnreadBookmark(
  bookmark: Pick<HomeBookmarkLike, "readingProgress">
): boolean {
  return normalizedProgress(bookmark) <= CONTINUE_MIN_PROGRESS;
}

export function countUnreadBookmarks(
  bookmarks: readonly Pick<HomeBookmarkLike, "readingProgress">[]
): number {
  let count = 0;
  for (const bookmark of bookmarks) {
    if (isUnreadBookmark(bookmark)) count += 1;
  }
  return count;
}

/** Single O(N) linear scan picking the highest-scoring eligible entry. */
function pickBest<T>(
  pool: readonly T[],
  skip: (item: T) => boolean,
  predicate: (item: T) => boolean,
  scoreFn: (item: T) => number
): T | null {
  let winner: T | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < pool.length; i += 1) {
    const item = pool[i];
    if (skip(item) || !predicate(item)) continue;
    const score = scoreFn(item);
    if (score > bestScore) {
      bestScore = score;
      winner = item;
    }
  }
  return winner;
}

type TaggedArticle<T extends HomeBookmarkLike> = {
  bookmark: T;
  progress: number;
  readMinutes: number | null;
  lastOpenedAt: number;
  ageMs: number;
  baseScore: number;
};

/**
 * Compact 2-pass "4 Slots + Cross-Type Backfill" hero deck builder.
 * - Single-pass hard gate keeps strictly non-private `article` items.
 * - Pass 1: [continue, quick, rediscover, highlight].
 * - Pass 2: cycles [deep, rediscover, quick, continue, worth, reread] until
 *   4 unique cards or exhaustion.
 * - Final anchor order: `continue` first, `highlight` last.
 */
export function buildSmartHeroDeck<T extends HomeBookmarkLike>(
  bookmarks: readonly T[],
  highlights: readonly HomeHighlightItem[] = [],
  options?: {
    dateKey?: string;
    nowMs?: number;
    continueCandidates?: readonly T[];
    rediscoverCandidates?: readonly T[];
    recentTop3Ids?: ReadonlySet<string>;
    classifier?: (bookmark: T) => string;
  }
): { cards: HeroCard<T>[]; heroBookmarkIds: Set<string> } {
  const nowMs = options?.nowMs ?? Date.now();
  const todayKey = options?.dateKey ?? localDateKey(nowMs);
  const recentTop3Ids =
    options?.recentTop3Ids ??
    new Set(bookmarks.slice(0, 3).map((bookmark) => bookmark.id));
  const isArticle = options?.classifier
    ? (b: T) => options.classifier!(b) === "article"
    : defaultIsArticle;

  // Single-pass dedupe + classify once per bookmark across all candidate pools.
  const seenIds = new Set<string>();
  const articlePool: TaggedArticle<T>[] = [];
  const articleIdSet = new Set<string>();
  const ingest = (list?: readonly T[]) => {
    if (!list) return;
    for (let i = 0; i < list.length; i += 1) {
      const bookmark = list[i];
      if (seenIds.has(bookmark.id)) continue;
      seenIds.add(bookmark.id);
      if (bookmark.isPrivate === true || !isArticle(bookmark)) continue;
      const progress = normalizedProgress(bookmark);
      const baseScore =
        (progress === 0 ? 4 : 0) +
        (bookmark.previewImagePath ? 3 : 0) +
        (!recentTop3Ids.has(bookmark.id) ? 2 : 0) +
        dailyJitter(todayKey, bookmark.id);
      articleIdSet.add(bookmark.id);
      articlePool.push({
        bookmark,
        progress,
        readMinutes: estimateReadTimeMinutes(bookmark.wordCount),
        lastOpenedAt: bookmark.readingUpdatedAt || bookmark.updatedAt || bookmark.createdAt,
        ageMs: Math.max(0, nowMs - bookmark.createdAt),
        baseScore,
      });
    }
  };
  ingest(options?.continueCandidates);
  ingest(bookmarks);
  ingest(options?.rediscoverCandidates);

  const cards: HeroCard<T>[] = [];
  const usedIds = new Set<string>();
  if (articlePool.length === 0) {
    return { cards, heroBookmarkIds: usedIds };
  }

  const skipArticle = (entry: TaggedArticle<T>) => usedIds.has(entry.bookmark.id);
  const makeArticleCard = (
    kind: HeroArticleKind,
    entry: TaggedArticle<T>
  ): HeroArticleCard<T> => ({
    kind,
    key: `${kind}:${entry.bookmark.id}`,
    bookmark: entry.bookmark,
    progressPercent: Math.round(entry.progress * 100),
    readTimeMinutes: entry.readMinutes,
  });

  const articlePickers: Record<HeroArticleKind, () => HeroArticleCard<T> | null> = {
    continue: () => {
      const hit = pickBest(
        articlePool,
        skipArticle,
        (e) =>
          e.progress > CONTINUE_MIN_PROGRESS &&
          e.progress < CONTINUE_MAX_PROGRESS,
        (e) => e.lastOpenedAt
      );
      return hit ? makeArticleCard("continue", hit) : null;
    },
    quick: () => {
      const hit = pickBest(
        articlePool,
        skipArticle,
        (e) =>
          e.progress < CONTINUE_MAX_PROGRESS &&
          e.readMinutes != null &&
          e.readMinutes > 0 &&
          e.readMinutes <= QUICK_READ_MAX_MINUTES,
        (e) => e.baseScore
      );
      return hit ? makeArticleCard("quick", hit) : null;
    },
    rediscover: () => {
      const hit = pickBest(
        articlePool,
        skipArticle,
        (e) => e.progress < CONTINUE_MAX_PROGRESS && e.ageMs >= REDISCOVER_MIN_AGE_MS,
        (e) => e.baseScore
      );
      return hit ? makeArticleCard("rediscover", hit) : null;
    },
    deep: () => {
      const hit = pickBest(
        articlePool,
        skipArticle,
        (e) =>
          e.progress < CONTINUE_MAX_PROGRESS &&
          e.readMinutes != null &&
          e.readMinutes >= DEEP_DIVE_MIN_MINUTES,
        (e) => e.baseScore
      );
      return hit ? makeArticleCard("deep", hit) : null;
    },
    worth: () => {
      const hit = pickBest(
        articlePool,
        skipArticle,
        (e) => e.progress < CONTINUE_MAX_PROGRESS,
        (e) => e.baseScore
      );
      return hit ? makeArticleCard("worth", hit) : null;
    },
    reread: () => {
      const hit = pickBest(
        articlePool,
        skipArticle,
        (e) => e.progress >= CONTINUE_MAX_PROGRESS,
        (e) => e.baseScore
      );
      return hit ? makeArticleCard("reread", hit) : null;
    },
  };

  const pickHighlight = (): HeroHighlightCard | null => {
    const chosen = pickBest(
      highlights,
      (h) => usedIds.has(h.bookmarkId),
      (h) =>
        h.isPrivate !== true &&
        articleIdSet.has(h.bookmarkId) &&
        h.text.trim().length > 0,
      (h) => dailyJitter(todayKey, `highlight:${h.id}`)
    );
    return chosen
      ? { kind: "highlight", key: `highlight:${chosen.id}`, highlight: chosen }
      : null;
  };

  const pushCard = (card: HeroCard<T> | null): boolean => {
    if (!card || cards.length >= HERO_MAX_CARDS) return false;
    cards.push(card);
    usedIds.add(card.kind === "highlight" ? card.highlight.bookmarkId : card.bookmark.id);
    return true;
  };

  // Pass 1: primary variety (pick highlight before quick/rediscover so a single
  // highlighted article isn't consumed first and lost; anchor order runs last)
  pushCard(articlePickers.continue());
  pushCard(pickHighlight());
  pushCard(articlePickers.quick());
  pushCard(articlePickers.rediscover());

  // Pass 2: cross-type backfill until full or exhausted
  const backfillOrder: readonly HeroArticleKind[] = [
    "deep",
    "rediscover",
    "quick",
    "continue",
    "worth",
    "reread",
  ];
  while (cards.length < HERO_MAX_CARDS) {
    let added = false;
    for (const kind of backfillOrder) {
      if (cards.length >= HERO_MAX_CARDS) break;
      if (pushCard(articlePickers[kind]())) added = true;
    }
    if (!added) break;
  }

  // Final anchor order: `continue` cards first (preserving selection order),
  // `highlight` last.
  const continueCards: HeroCard<T>[] = [];
  const middleCards: HeroCard<T>[] = [];
  let highlightCard: HeroHighlightCard | null = null;
  for (const card of cards) {
    if (card.kind === "continue") continueCards.push(card);
    else if (card.kind === "highlight") highlightCard = card;
    else middleCards.push(card);
  }
  const ordered: HeroCard<T>[] = [...continueCards, ...middleCards];
  if (highlightCard) ordered.push(highlightCard);

  return { cards: ordered, heroBookmarkIds: usedIds };
}

/**
 * Filters bookmarks for Home's `Recently saved` list.
 * Always sorted strictly by `created_at DESC, id DESC` across all tabs.
 * Never excludes bookmarks surfaced in `Continue reading` / Smart Hero Deck so
 * opening or reading an article never shifts or reorders `Recently saved`.
 */
export function filterHomeBookmarks<T extends HomeBookmarkLike>(
  bookmarks: readonly T[],
  filter: HomeInboxFilter,
  _heroBookmarkIds?: ReadonlySet<string>,
  limit?: number
): T[] {
  let result: T[];
  if (filter === "unread") {
    result = bookmarks.filter(isUnreadBookmark);
  } else if (filter === "quick") {
    result = bookmarks.filter((bookmark) => {
      if (!defaultIsArticle(bookmark)) return false;
      const minutes = estimateReadTimeMinutes(bookmark.wordCount);
      return minutes != null && minutes <= QUICK_READ_MAX_MINUTES;
    });
  } else {
    result = [...bookmarks];
  }
  result.sort(compareBookmarksByCreatedDesc);
  return typeof limit === "number" ? result.slice(0, limit) : result;
}
