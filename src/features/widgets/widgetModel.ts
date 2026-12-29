import type { HexColor, RgbaColor } from "react-native-android-widget/lib/typescript/widgets/utils/style.props";

export type WidgetColor = HexColor | RgbaColor;

export type WidgetThemeScheme = "light" | "dark";

export type WidgetAccentKey =
  | "violet"
  | "coral"
  | "moss"
  | "ocean"
  | "amber"
  | "black";

export type WidgetThemeMode = "system" | "light" | "dark";

export type WidgetThemePrefs = {
  mode: WidgetThemeMode;
  accent: WidgetAccentKey;
  amoled: boolean;
};

export type WidgetPalette = {
  background: WidgetColor;
  dockBackground: WidgetColor;
  surface: WidgetColor;
  surfaceMuted: WidgetColor;
  border: WidgetColor;
  borderWidth: number;
  text: WidgetColor;
  muted: WidgetColor;
  primary: WidgetColor;
  onPrimary: WidgetColor;
  primaryContainer: WidgetColor;
  onPrimaryContainer: WidgetColor;
  scrimTop: WidgetColor;
  scrimBottom: WidgetColor;
  track: WidgetColor;
  pillOnPhoto: WidgetColor;
  pillOnPhotoText: WidgetColor;
  textOnPhoto: WidgetColor;
  mutedOnPhoto: WidgetColor;
  isAmoled: boolean;
};

export type WidgetLinkType = "article" | "post" | "video" | "link";

export type WidgetBookmarkInput = {
  id: string;
  title: string;
  domain: string | null;
  sourceName?: string | null;
  originalUrl: string;
  canonicalUrl?: string | null;
  previewImagePath: string | null;
  previewStatus?: string | null;
  readingProgress?: number | null;
  readingUpdatedAt?: number | null;
  wordCount?: number | null;
  isPrivate?: boolean | null;
  folderIsPrivate?: boolean | null;
  transferTarget?: string | null;
  createdAt: number;
  updatedAt: number;
};

export type WidgetQueueItem = {
  id: string;
  title: string;
  domain: string;
  linkType: WidgetLinkType;
  readTimeMinutes: number | null;
  /** Reading progress in `[0, 1]`, ONLY populated for `article` items. */
  progress: number | null;
  monogram: string;
  openUri: string;
  thumbnail?: `data:image${string}`;
};

export type WidgetUpNextKind =
  | "continue"
  | "quick"
  | "rediscover"
  | "deep"
  | "worth"
  | "reread";

export type WidgetUpNextCard = {
  id: string;
  title: string;
  domain: string;
  kind: WidgetUpNextKind;
  badgeLabel: string;
  readTimeMinutes: number | null;
  progressPercent: number;
  readerUri: string;
  coverImage?: `data:image${string}`;
};

export type WidgetSnapshot = {
  unreadCount: number;
  totalCount: number;
  queueItems: WidgetQueueItem[];
  upNextArticle: WidgetUpNextCard | null;
  generatedAt: number;
};

export type WidgetHeroCardResult = {
  kind: string;
  bookmark?: WidgetBookmarkInput;
  progressPercent?: number;
  readTimeMinutes?: number | null;
};

export type WidgetSnapshotDeps = {
  classifyLink: (bookmark: WidgetBookmarkInput) => WidgetLinkType;
  buildSmartHeroDeck: (
    bookmarks: readonly WidgetBookmarkInput[],
    highlights?: readonly [],
    options?: {
      nowMs?: number;
      continueCandidates?: readonly WidgetBookmarkInput[];
      rediscoverCandidates?: readonly WidgetBookmarkInput[];
      classifier?: (bookmark: WidgetBookmarkInput) => string;
    }
  ) => { cards: readonly WidgetHeroCardResult[] };
  estimateReadTimeMinutes: (wordCount: number | null | undefined) => number | null;
  isUnreadBookmark: (bookmark: { readingProgress?: number | null }) => boolean;
};

export const WIDGET_CLIPBOARD_URI = "paperclip://clipboard-save";
export const WIDGET_SEARCH_URI = "paperclip://search";
export const WIDGET_HOME_URI = "paperclip://";

export const BENTO_MAX_IMAGE_EDGE = 320;
export const BENTO_MAX_IMAGE_BYTES = 42_000;
export const SPOTLIGHT_MAX_IMAGE_EDGE = 640;
export const SPOTLIGHT_MAX_IMAGE_BYTES = 120_000;
export const WIDGET_SAFE_TOTAL_BENTO_BYTES = 4 * BENTO_MAX_IMAGE_BYTES;

export function widgetOpenUri(id: string): string {
  return `paperclip://open/${encodeURIComponent(id)}`;
}

export function widgetReaderUri(id: string): string {
  return `paperclip://read/${encodeURIComponent(id)}`;
}

/** Strict privacy gate: excludes private bookmarks, locked folders, and in-flight private transfers. */
export function isWidgetBookmarkPublic(bookmark: WidgetBookmarkInput): boolean {
  if (bookmark.isPrivate === true) return false;
  if (bookmark.folderIsPrivate === true) return false;
  if (bookmark.transferTarget === "private") return false;
  return true;
}

export function extractWidgetDomain(bookmark: {
  domain?: string | null;
  sourceName?: string | null;
  originalUrl: string;
}): string {
  const raw = bookmark.domain?.trim();
  if (raw) {
    return raw.replace(/^www\./i, "");
  }
  try {
    return new URL(bookmark.originalUrl).hostname.replace(/^www\./i, "");
  } catch {
    return bookmark.sourceName?.trim() || "Saved link";
  }
}

export function formatWidgetMonogram(title: string, domain: string): string {
  const candidate = (title || domain || "P").trim();
  const match = candidate.match(/[A-Za-z0-9]/);
  return (match ? match[0] : "P").toUpperCase();
}

export function formatUpNextBadge(
  kind: WidgetUpNextKind,
  progressPercent: number
): string {
  switch (kind) {
    case "continue":
      return `CONTINUE READING · ${Math.max(1, Math.min(99, progressPercent))}%`;
    case "quick":
      return "QUICK READ";
    case "rediscover":
      return "REDISCOVER";
    case "deep":
      return "DEEP DIVE";
    case "reread":
      return "READ AGAIN";
    case "worth":
    default:
      return "WORTH A LOOK";
  }
}

export function formatLinkTypeLabel(linkType: WidgetLinkType): string {
  switch (linkType) {
    case "video":
      return "Video";
    case "post":
      return "Post";
    case "article":
      return "Article";
    case "link":
    default:
      return "Link";
  }
}

/**
 * Computes Binder-safe target resize dimensions so the longest edge never
 * exceeds `maxEdge` and aspect ratio is preserved without upscaling tiny images.
 */
export function computeWidgetImageResize(
  width: number,
  height: number,
  maxEdge: number
): { width: number; height: number } {
  const safeMax = Math.max(64, Math.round(maxEdge));
  const safeW = Number.isFinite(width) && width > 0 ? width : safeMax;
  const safeH = Number.isFinite(height) && height > 0 ? height : safeMax;
  const longest = Math.max(safeW, safeH);
  if (longest <= safeMax) {
    return {
      width: Math.max(1, Math.round(safeW)),
      height: Math.max(1, Math.round(safeH)),
    };
  }
  const scale = safeMax / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/** Checks whether a resized widget image stays safely under its byte budget. */
export function isWidgetImageWithinBudget(
  byteSize: number,
  maxBytes: number
): boolean {
  return Number.isFinite(byteSize) && byteSize > 0 && byteSize <= maxBytes;
}

const UP_NEXT_PRIORITY: readonly WidgetUpNextKind[] = [
  "continue",
  "quick",
  "rediscover",
  "deep",
  "worth",
  "reread",
];

function isUpNextKind(value: string): value is WidgetUpNextKind {
  return UP_NEXT_PRIORITY.includes(value as WidgetUpNextKind);
}

/**
 * Pure snapshot builder shared across all 3 Paperclip Android widgets and unit tests.
 * Reuses `classifyLink` and `buildSmartHeroDeck` directly with zero duplicated rules.
 */
export function buildWidgetSnapshot(
  recentBookmarks: readonly WidgetBookmarkInput[],
  deps: WidgetSnapshotDeps,
  options?: {
    continueCandidates?: readonly WidgetBookmarkInput[];
    rediscoverCandidates?: readonly WidgetBookmarkInput[];
    totalCount?: number;
    unreadCount?: number;
    queueLimit?: number;
    nowMs?: number;
  }
): WidgetSnapshot {
  const nowMs = options?.nowMs ?? Date.now();
  const queueLimit = Math.max(1, options?.queueLimit ?? 4);

  const publicRecent = recentBookmarks.filter(isWidgetBookmarkPublic);
  const publicContinue = (options?.continueCandidates ?? []).filter(
    isWidgetBookmarkPublic
  );
  const publicRediscover = (options?.rediscoverCandidates ?? []).filter(
    isWidgetBookmarkPublic
  );

  // Deduplicate public bookmarks across pools when computing fallback counts.
  const seenPublic = new Map<string, WidgetBookmarkInput>();
  for (const item of publicRecent) {
    seenPublic.set(item.id, item);
  }
  for (const item of publicContinue) {
    if (!seenPublic.has(item.id)) {
      seenPublic.set(item.id, item);
    }
  }
  for (const item of publicRediscover) {
    if (!seenPublic.has(item.id)) {
      seenPublic.set(item.id, item);
    }
  }

  let unreadCount = 0;
  if (typeof options?.unreadCount === "number") {
    unreadCount = Math.max(0, options.unreadCount);
  } else {
    for (const item of seenPublic.values()) {
      if (deps.isUnreadBookmark(item)) {
        unreadCount += 1;
      }
    }
  }

  const totalCount =
    typeof options?.totalCount === "number"
      ? Math.max(0, options.totalCount)
      : seenPublic.size;

  const queueItems: WidgetQueueItem[] = publicRecent
    .slice(0, queueLimit)
    .map((bookmark) => {
      const linkType = deps.classifyLink(bookmark);
      const isArticle = linkType === "article";
      const domain = extractWidgetDomain(bookmark);
      const title = bookmark.title.trim() || domain || "Saved link";
      const rawProgress = bookmark.readingProgress;
      const clampedProgress =
        isArticle &&
        typeof rawProgress === "number" &&
        Number.isFinite(rawProgress) &&
        rawProgress > 0
          ? Math.min(1, rawProgress)
          : null;

      return {
        id: bookmark.id,
        title,
        domain,
        linkType,
        readTimeMinutes: isArticle
          ? deps.estimateReadTimeMinutes(bookmark.wordCount)
          : null,
        progress: clampedProgress,
        monogram: formatWidgetMonogram(title, domain),
        openUri: widgetOpenUri(bookmark.id),
      };
    });

  // Select the single best article using Home's Hero Deck rules.
  const deck = deps.buildSmartHeroDeck(publicRecent, [], {
    nowMs,
    continueCandidates: publicContinue,
    rediscoverCandidates: publicRediscover,
    classifier: (item) => deps.classifyLink(item),
  });

  let upNextArticle: WidgetUpNextCard | null = null;
  const articleCards = deck.cards.filter(
    (
      card
    ): card is WidgetHeroCardResult & {
      kind: WidgetUpNextKind;
      bookmark: WidgetBookmarkInput;
    } =>
      Boolean(card.bookmark) &&
      isUpNextKind(card.kind) &&
      isWidgetBookmarkPublic(card.bookmark!) &&
      deps.classifyLink(card.bookmark!) === "article"
  );

  // Follow priority: continue -> quick -> rediscover -> deep -> worth -> reread.
  articleCards.sort(
    (a, b) =>
      UP_NEXT_PRIORITY.indexOf(a.kind) - UP_NEXT_PRIORITY.indexOf(b.kind)
  );

  const chosen = articleCards[0];
  if (chosen) {
    const domain = extractWidgetDomain(chosen.bookmark);
    const title = chosen.bookmark.title.trim() || domain || "Saved article";
    const progressPercent = Math.round(chosen.progressPercent ?? 0);
    upNextArticle = {
      id: chosen.bookmark.id,
      title,
      domain,
      kind: chosen.kind,
      badgeLabel: formatUpNextBadge(chosen.kind, progressPercent),
      readTimeMinutes:
        chosen.readTimeMinutes ??
        deps.estimateReadTimeMinutes(chosen.bookmark.wordCount),
      progressPercent,
      readerUri: widgetReaderUri(chosen.bookmark.id),
    };
  }

  return {
    unreadCount,
    totalCount,
    queueItems,
    upNextArticle,
    generatedAt: nowMs,
  };
}

export type BentoGridMode = "grid2x2" | "row1x2" | "col2x1" | "single";

export type MagazineBentoLayout = {
  mode: BentoGridMode;
  maxTiles: number;
  rows: number;
  cols: number;
  showUnreadPill: boolean;
  padding: number;
  headerHeight: number;
  gap: number;
  cornerRadius: number;
  tileRadius: number;
  tileWidthDp: number;
  tileHeightDp: number;
  titleFontSize: number;
  titleLineHeight: number;
  titleMaxLines: number;
};

/**
 * Selects weighted grid geometry for Magazine Bento (`PaperclipLarge`):
 * - `grid2x2`: standard (`4×3`, `4×4`, `4×5`, `3×3`) — 4 equal-weight cover tiles.
 * - `row1x2`: short wide (`height < 210` & `width >= 220`, e.g. `4×2` / `3×2`) — 2 side-by-side tiles.
 * - `col2x1`: narrow tall (`width < 220` & `height >= 180`) — 2 stacked tiles.
 * - `single`: ultra-compact narrow (`width < 220` & `height < 180`) — 1 tile so stacked covers never clip.
 */
export function getMagazineBentoLayout(
  widthDp: number,
  heightDp: number
): MagazineBentoLayout {
  const safeWidth = Number.isFinite(widthDp) && widthDp > 0 ? widthDp : 320;
  const safeHeight = Number.isFinite(heightDp) && heightDp > 0 ? heightDp : 240;

  const mode: BentoGridMode =
    safeWidth < 220
      ? safeHeight < 180
        ? "single"
        : "col2x1"
      : safeHeight < 210
        ? "row1x2"
        : "grid2x2";

  const rows = mode === "row1x2" || mode === "single" ? 1 : 2;
  const cols = mode === "col2x1" || mode === "single" ? 1 : 2;
  const maxTiles = rows * cols;
  const showUnreadPill = safeWidth >= 235;
  const padding = safeWidth < 220 ? 12 : 13;
  const headerHeight = 36;
  const headerGap = 8;
  const gap = 8;
  const cornerRadius = 26;
  const tileRadius = 16;

  const gridWidth = Math.max(40, safeWidth - padding * 2);
  const gridHeight = Math.max(
    40,
    safeHeight - padding * 2 - headerHeight - headerGap
  );
  const tileWidthDp = Math.max(
    40,
    Math.floor((gridWidth - gap * (cols - 1)) / cols)
  );
  const tileHeightDp = Math.max(
    32,
    Math.floor((gridHeight - gap * (rows - 1)) / rows)
  );

  const isCompactTile = tileHeightDp < 96 || tileWidthDp < 115;

  return {
    mode,
    maxTiles,
    rows,
    cols,
    showUnreadPill,
    padding,
    headerHeight,
    gap,
    cornerRadius,
    tileRadius,
    tileWidthDp,
    tileHeightDp,
    titleFontSize: isCompactTile ? 11 : 12,
    titleLineHeight: isCompactTile ? 14 : 15.5,
    titleMaxLines: 2,
  };
}

export type SpotlightLayout = {
  isCompact: boolean;
  showWatermark: boolean;
  headlineMaxLines: number;
  headlineFontSize: number;
  headlineLineHeight: number;
  showFooterReadTime: boolean;
  padding: number;
  cornerRadius: number;
  badgeFontSize: number;
};

export function getSpotlightLayout(
  widthDp: number,
  heightDp: number
): SpotlightLayout {
  const safeWidth = Number.isFinite(widthDp) && widthDp > 0 ? widthDp : 320;
  const safeHeight = Number.isFinite(heightDp) && heightDp > 0 ? heightDp : 160;
  const isCompact = safeWidth < 220 || safeHeight < 130;
  const isTall = safeHeight >= 195 && safeWidth >= 245;

  return {
    isCompact,
    showWatermark: safeWidth >= 245,
    headlineMaxLines: isCompact ? 2 : 3,
    headlineFontSize: isCompact ? 14 : isTall ? 19.5 : 17,
    headlineLineHeight: isCompact ? 18 : isTall ? 24.5 : 21.5,
    showFooterReadTime: safeWidth >= 175,
    padding: isCompact ? 12 : 16,
    cornerRadius: 26,
    badgeFontSize: isCompact ? 9 : 9.5,
  };
}

export type DockMode = "compactPill" | "square" | "wideBar";

export type PaperclipDockLayout = {
  mode: DockMode;
  showSearch: boolean;
  showSavedCaption: boolean;
  padding: number;
  cornerRadius: number;
  statFontSize: number;
  actionHeight: number;
};

/**
 * Responsive layout selector for Paperclip Dock (`PaperclipSmall`):
 * - `square`: `2×2` default — giant numeral + `UNREAD` + `X saved` + dock bar (`+ Paste` + circular `Search`).
 * - `wideBar`: `4×1` / `3×1` (`height < 110` & `width >= 245`) — single-row `[Paperclip · 15] [Search] [+ Paste]`.
 * - `compactPill`: `2×1` (`height < 110` & `width < 245`) — `[Paperclip · 15] [+ Paste]`.
 */
export function getPaperclipDockLayout(
  widthDp: number,
  heightDp: number
): PaperclipDockLayout {
  const safeWidth = Number.isFinite(widthDp) && widthDp > 0 ? widthDp : 160;
  const safeHeight = Number.isFinite(heightDp) && heightDp > 0 ? heightDp : 160;
  const isCompactHeight = safeHeight < 110;
  const isWide = safeWidth >= 245;

  const mode: DockMode = isCompactHeight
    ? isWide
      ? "wideBar"
      : "compactPill"
    : "square";

  return {
    mode,
    showSearch: mode === "square" || mode === "wideBar",
    showSavedCaption: mode === "square",
    padding: isCompactHeight ? 10 : 14,
    cornerRadius: isCompactHeight ? 24 : 26,
    statFontSize: mode === "square" ? (safeHeight >= 150 ? 38 : 32) : 20,
    actionHeight: mode === "square" ? 40 : 34,
  };
}
