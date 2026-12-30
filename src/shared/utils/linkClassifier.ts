export type LinkType = "article" | "post" | "video" | "link";

export type LinkOpenMode = "smart" | "reader" | "browser";

export type LinkOpenTarget = "reader" | "browser";

export type ClassifiableLink = {
  originalUrl?: string | null;
  canonicalUrl?: string | null;
  domain?: string | null;
  wordCount?: number | null;
  previewStatus?: string | null;
};

export type LinkTypeMeta = {
  type: LinkType;
  label: string;
  icon:
    | "text-box-outline"
    | "message-text-outline"
    | "play-circle-outline"
    | "open-in-new";
};

/** Minimum extracted Readability word count to treat a saved link as an article. */
export const MIN_ARTICLE_WORD_COUNT = 150;

const CODE_HOST_DOMAINS = [
  "github.com",
  "gist.github.com",
  "raw.githubusercontent.com",
  "gitlab.com",
  "bitbucket.org",
  "codeberg.org",
] as const;

const SOCIAL_POST_HOSTS = [
  "x.com",
  "twitter.com",
  "threads.net",
  "threads.com",
  "bsky.app",
  "instagram.com",
  "reddit.com",
  "old.reddit.com",
  "redd.it",
  "facebook.com",
] as const;

const LINK_TYPE_META: Record<LinkType, LinkTypeMeta> = {
  article: {
    type: "article",
    label: "Article",
    icon: "text-box-outline",
  },
  post: {
    type: "post",
    label: "Post",
    icon: "message-text-outline",
  },
  video: {
    type: "video",
    label: "Video",
    icon: "play-circle-outline",
  },
  link: {
    type: "link",
    label: "Link",
    icon: "open-in-new",
  },
};

function normalizeHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
}

function matchesHost(host: string, target: string): boolean {
  return host === target || host.endsWith(`.${target}`);
}

function parseHttpUrl(rawUrl: string | null | undefined): URL | null {
  if (!rawUrl || typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Matches explicit video URLs so video descriptions never get misclassified as
 * long-form articles.
 */
export function isVideoLinkUrl(rawUrl: string | null | undefined): boolean {
  const url = parseHttpUrl(rawUrl);
  if (!url) {
    return false;
  }

  const host = normalizeHostname(url.hostname);
  const path = url.pathname.toLowerCase();

  if (matchesHost(host, "youtube.com")) {
    return (
      path === "/watch" ||
      path.startsWith("/watch/") ||
      path === "/shorts" ||
      path.startsWith("/shorts/") ||
      path.startsWith("/live/")
    );
  }
  if (host === "youtu.be") {
    return /^\/[^/]+/.test(path);
  }
  if (host === "vimeo.com") {
    return /^\/\d+(?:\/|$)/.test(path) || /^\/video\/\d+(?:\/|$)/.test(path);
  }
  if (host === "player.vimeo.com") {
    return /^\/video\/\d+(?:\/|$)/.test(path);
  }
  if (matchesHost(host, "twitch.tv")) {
    return true;
  }
  if (matchesHost(host, "dailymotion.com")) {
    return path.startsWith("/video/");
  }
  if (host === "dai.ly") {
    return /^\/[^/]+/.test(path);
  }
  if (matchesHost(host, "tiktok.com")) {
    return /\/video\//.test(path);
  }

  return false;
}

export function hasExtractedArticleBody(
  bookmark: Pick<ClassifiableLink, "wordCount">
): boolean {
  return (
    typeof bookmark.wordCount === "number" &&
    Number.isFinite(bookmark.wordCount) &&
    bookmark.wordCount >= MIN_ARTICLE_WORD_COUNT
  );
}

function isPostUrl(rawUrl: string | null | undefined): boolean {
  const url = parseHttpUrl(rawUrl);
  if (!url) {
    return false;
  }

  const host = normalizeHostname(url.hostname);
  const path = url.pathname.toLowerCase();

  if (matchesHost(host, "linkedin.com")) {
    return (
      path === "/posts" ||
      path.startsWith("/posts/") ||
      path === "/feed" ||
      path.startsWith("/feed/")
    );
  }

  return SOCIAL_POST_HOSTS.some((target) => matchesHost(host, target));
}

function isPostDomain(domain: string | null | undefined): boolean {
  if (!domain || typeof domain !== "string") {
    return false;
  }
  const host = normalizeHostname(domain.replace(/^https?:\/\//i, "").split("/")[0] ?? "");
  if (!host) {
    return false;
  }
  return SOCIAL_POST_HOSTS.some((target) => matchesHost(host, target));
}

function isCodeHostDomain(domain: string | null | undefined): boolean {
  if (!domain || typeof domain !== "string") {
    return false;
  }
  const host = normalizeHostname(domain.replace(/^https?:\/\//i, "").split("/")[0] ?? "");
  if (!host || host === "github.io" || host.endsWith(".github.io")) {
    return false;
  }
  return CODE_HOST_DOMAINS.includes(host as (typeof CODE_HOST_DOMAINS)[number]);
}

export function isCodeHostUrl(rawUrl: string | null | undefined): boolean {
  const url = parseHttpUrl(rawUrl);
  if (!url) {
    return false;
  }
  const host = normalizeHostname(url.hostname);
  if (!host || host === "github.io" || host.endsWith(".github.io")) {
    return false;
  }
  return CODE_HOST_DOMAINS.includes(host as (typeof CODE_HOST_DOMAINS)[number]);
}

const LIKELY_ARTICLE_HOSTS = new Set([
  "nytimes.com",
  "mobile.nytimes.com",
  "cn.nytimes.com",
  "es.nytimes.com",
  "nl.nytimes.com",
]);

const NYTIMES_NON_ARTICLE_SEGMENT =
  /\/(?:interactive|live|video|videos|games|crosswords|puzzles|recipes|slideshow|podcasts|section|wirecutter|athletic|audio|graphics|spotlight)\//i;

const NYTIMES_ARTICLE_PATH = /^\/\d{4}\/\d{2}\/\d{2}\/.+\.html$/i;

/**
 * Matches well-known news article URLs whose initial Tier 1 fetch may be
 * blocked by bot challenges (e.g. DataDome 403 on NYTimes) so Smart mode
 * opens them in Reader where Tier 2 WebView extraction can run instead of
 * bypassing directly to the external browser.
 *
 * Intentionally excludes homepages, section indexes, interactive tools,
 * live blogs, games, recipes, podcasts, and unexpanded shortlinks.
 */
export function isLikelyArticleUrl(rawUrl: string | null | undefined): boolean {
  const url = parseHttpUrl(rawUrl);
  if (!url) {
    return false;
  }
  const host = normalizeHostname(url.hostname);
  if (!LIKELY_ARTICLE_HOSTS.has(host)) {
    return false;
  }
  const path = url.pathname;
  if (!NYTIMES_ARTICLE_PATH.test(path)) {
    return false;
  }
  return !NYTIMES_NON_ARTICLE_SEGMENT.test(path);
}

/**
 * Deterministic, read-time link classifier.
 * Priority: Video -> Code Host Link -> Extracted Article Body -> Social/Post Domain -> Likely Article URL (when unextracted) -> Fallback Link.
 */
export function classifyLink(bookmark: ClassifiableLink): LinkType {
  if (
    isVideoLinkUrl(bookmark.originalUrl) ||
    isVideoLinkUrl(bookmark.canonicalUrl)
  ) {
    return "video";
  }

  const originalParsed = parseHttpUrl(bookmark.originalUrl);
  const canonicalParsed = parseHttpUrl(bookmark.canonicalUrl);

  // Code hosts stay "link" even when a repo README has 500+ extracted words.
  // Personal sites on *.github.io are intentionally excluded from this list.
  if (
    isCodeHostUrl(bookmark.originalUrl) ||
    isCodeHostUrl(bookmark.canonicalUrl) ||
    (!originalParsed && !canonicalParsed && isCodeHostDomain(bookmark.domain))
  ) {
    return "link";
  }

  if (hasExtractedArticleBody(bookmark)) {
    return "article";
  }

  if (
    isPostUrl(bookmark.originalUrl) ||
    isPostUrl(bookmark.canonicalUrl) ||
    (!originalParsed && !canonicalParsed && isPostDomain(bookmark.domain))
  ) {
    return "post";
  }

  if (
    bookmark.wordCount == null &&
    (isLikelyArticleUrl(bookmark.originalUrl) ||
      isLikelyArticleUrl(bookmark.canonicalUrl))
  ) {
    return "article";
  }

  return "link";
}

export function getLinkTypeMeta(type: LinkType): LinkTypeMeta {
  return LINK_TYPE_META[type];
}

export function normalizeOpenMode(
  value: string | null | undefined
): LinkOpenMode {
  if (value === "browser") {
    return "browser";
  }
  if (value === "reader") {
    return "reader";
  }
  return "smart";
}

/**
 * Resolves where a saved link should open.
 * Private bookmarks ALWAYS resolve to the protected in-app Reader.
 */
export function resolveOpenTarget(
  bookmark: ClassifiableLink & { isPrivate?: boolean | null },
  openMode: LinkOpenMode
): LinkOpenTarget {
  if (bookmark.isPrivate === true) {
    return "reader";
  }
  if (openMode === "reader") {
    return "reader";
  }
  if (openMode === "browser") {
    return "browser";
  }
  return classifyLink(bookmark) === "article" ? "reader" : "browser";
}
