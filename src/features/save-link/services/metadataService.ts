import { validateHttpUrl } from "@/shared/utils/url";
import {
  isSafeRemoteHttpUrl,
  resolveUrlAgainstBase,
} from "@/shared/utils/safeRemoteUrl";
import {
  BROWSER_HTML_HEADERS,
  fetchSafeRemote,
} from "@/shared/utils/safeFetch";
import { readBoundedText } from "@/shared/utils/boundedResponse";
import { githubRepositoryPreview } from "@/features/save-link/utils/githubPreview";

export type LinkMetadata = {
  title: string | null;
  description: string | null;
  siteName: string | null;
  canonicalUrl: string | null;
  /** True when `canonicalUrl` came from the fetched fallback URL rather than explicit metadata. */
  canonicalUrlIsFallback?: boolean;
  imageUrl: string | null;
};

export class MetadataUnavailableError extends Error {
  constructor(message = "Preview metadata is unavailable.") {
    super(message);
    this.name = "MetadataUnavailableError";
  }
}

const REQUEST_TIMEOUT_MS = 9_000;
const YOUTUBE_TIMEOUT_MS = 6_000;
const SOCIAL_TIMEOUT_MS = 5_000;
const MAX_HTML_CHARACTERS = 512_000;
const MAX_HTML_BYTES = 3_000_000;
const MAX_OEMBED_CHARACTERS = 64_000;
const MAX_OEMBED_BYTES = 256_000;
const MAX_JSON_CHARACTERS = 256_000;
const MAX_JSON_BYTES = 512_000;
const MAX_REDDIT_CHARACTERS = 512_000;
const MAX_TITLE_LENGTH = 300;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_SITE_NAME_LENGTH = 100;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
]);

const X_HOSTS = new Set(["x.com", "twitter.com", "mobile.twitter.com"]);

const APP_USER_AGENT = "Paperclip/1.0";
const INSTAGRAM_USER_AGENT =
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const REDDIT_PREVIEW_USER_AGENT = "Twitterbot/1.0";

/**
 * Bounded metadata retrieval used only from the Save Link screen. It never
 * runs page JavaScript. Every redirect is validated before it is followed.
 */
export async function fetchLinkMetadata(rawUrl: string): Promise<LinkMetadata> {
  const validation = validateHttpUrl(rawUrl);
  if (!validation.valid) {
    throw new MetadataUnavailableError(validation.message);
  }

  if (!isSafeRemoteHttpUrl(validation.url)) {
    throw new MetadataUnavailableError("That destination is not allowed.");
  }
  const target = new URL(validation.url);

  const githubPreview = githubRepositoryPreview(validation.url);
  if (githubPreview) {
    return githubPreview;
  }

  if (isYouTubeHost(target.hostname)) {
    try {
      return await fetchYouTubeMetadata(validation.url);
    } catch {
      // Fall through to the regular HTML fetch if oEmbed is unavailable.
    }
  }

  if (isXHost(target.hostname)) {
    const xMetadata = await fetchXMetadata(validation.url);
    if (xMetadata) {
      return xMetadata;
    }
  }

  if (isRedditHost(target.hostname)) {
    const redditMetadata = await fetchRedditMetadata(validation.url);
    if (redditMetadata) {
      return redditMetadata;
    }
  }

  if (isInstagramHost(target.hostname)) {
    const instagramMetadata = await fetchInstagramMetadata(validation.url);
    if (instagramMetadata) {
      return instagramMetadata;
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let { response, finalUrl } = await fetchSafeRemote(validation.url, {
      signal: controller.signal,
      headers: BROWSER_HTML_HEADERS,
    });

    // Some news CDNs (e.g. Fastly on theguardian.com) intermittently return
    // 403 to generic mobile browsers; retry once as a standard Open Graph
    // preview bot while keeping facebookexternalhit scoped to Instagram.
    if (response.status === 403) {
      await response.body?.cancel().catch(() => undefined);
      const retryResult = await fetchSafeRemote(validation.url, {
        signal: controller.signal,
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": REDDIT_PREVIEW_USER_AGENT,
        },
      });
      response = retryResult.response;
      finalUrl = retryResult.finalUrl;
    }

    if (!response.ok) {
      console.warn("[preview]", finalUrl, `HTTP ${response.status}`);
      throw new MetadataUnavailableError(`HTTP ${response.status}`);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("text/html")) {
      console.warn("[preview]", finalUrl, `non-HTML content-type: ${contentType}`);
      throw new MetadataUnavailableError("This link is not a web page.");
    }

    const html = await readBoundedText(
      response,
      MAX_HTML_BYTES,
      MAX_HTML_CHARACTERS
    );
    return parseMetadata(html, finalUrl);
  } catch (error) {
    console.warn("[preview]", validation.url, error);
    if (error instanceof MetadataUnavailableError) {
      throw error;
    }
    throw new MetadataUnavailableError();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchYouTubeMetadata(url: string): Promise<LinkMetadata> {
  const endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
    url
  )}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), YOUTUBE_TIMEOUT_MS);

  try {
    const { response } = await fetchSafeRemote(endpoint, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new MetadataUnavailableError();
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("json")) {
      throw new MetadataUnavailableError();
    }

    const body = await readBoundedText(
      response,
      MAX_OEMBED_BYTES,
      MAX_OEMBED_CHARACTERS
    );
    const data: unknown = JSON.parse(body);
    if (!isRecord(data)) {
      throw new MetadataUnavailableError();
    }

    const title =
      typeof data.title === "string" ? normalizeText(data.title) : null;
    if (!title) {
      throw new MetadataUnavailableError();
    }

    return {
      title: truncate(title, MAX_TITLE_LENGTH),
      description: null,
      siteName: "YouTube",
      canonicalUrl: url,
      imageUrl:
        typeof data.thumbnail_url === "string"
          ? normalizeYouTubeThumbnail(data.thumbnail_url, url)
          : null,
    };
  } catch (error) {
    if (error instanceof MetadataUnavailableError) {
      throw error;
    }
    throw new MetadataUnavailableError();
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeYouTubeThumbnail(
  candidate: string,
  fallbackUrl: string
): string | null {
  const safeUrl = readSafeRemoteUrl(candidate, fallbackUrl);
  if (!safeUrl) {
    return null;
  }

  try {
    const parsed = new URL(safeUrl);
    if (parsed.hostname.endsWith("ytimg.com")) {
      parsed.pathname = parsed.pathname.replace(
        /\/(hq|sd|)default\.jpg$/i,
        "/mqdefault.jpg"
      );
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isYouTubeHost(hostname: string): boolean {
  return YOUTUBE_HOSTS.has(hostname.toLowerCase().replace(/^www\./, ""));
}

function isXHost(hostname: string): boolean {
  return X_HOSTS.has(hostname.toLowerCase().replace(/^www\./, ""));
}

function isInstagramHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^(?:www|m)\./, "");
  return normalized === "instagram.com";
}

function isRedditHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "reddit.com" ||
    normalized.endsWith(".reddit.com") ||
    normalized === "redd.it"
  );
}

function extractXStatus(
  rawUrl: string
): { handle: string; statusId: string; normalizedUrl: string } | null {
  try {
    const parsed = new URL(rawUrl);
    const webMatch = parsed.pathname.match(/^\/i\/web\/status\/(\d+)/i);
    if (webMatch?.[1]) {
      return {
        handle: "i",
        statusId: webMatch[1],
        normalizedUrl: `https://x.com/i/status/${webMatch[1]}`,
      };
    }

    const match = parsed.pathname.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/i);
    if (!match?.[1] || !match?.[2]) {
      return null;
    }

    const handle = match[1];
    const statusId = match[2];
    return {
      handle,
      statusId,
      normalizedUrl: `https://x.com/${handle}/status/${statusId}`,
    };
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout(
  endpoint: string,
  timeoutMs: number,
  userAgent: string,
  maxBytes = MAX_JSON_BYTES,
  maxCharacters = MAX_JSON_CHARACTERS
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const { response } = await fetchSafeRemote(endpoint, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": userAgent,
      },
    });

    if (!response.ok) {
      console.warn("[preview]", endpoint, `HTTP ${response.status}`);
      return null;
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("json")) {
      return null;
    }

    const body = await readBoundedText(response, maxBytes, maxCharacters);
    return JSON.parse(body);
  } catch (error) {
    console.warn("[preview]", endpoint, error);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function formatXAuthorLabel(
  name: string | null,
  screenName: string | null
): string | null {
  if (name && screenName) {
    return `${name} (@${screenName})`;
  }
  if (name) {
    return name;
  }
  if (screenName) {
    return `@${screenName}`;
  }
  return null;
}

function buildXMetadata(params: {
  authorName: string | null;
  screenName: string | null;
  text: string | null;
  imageCandidate: string | null;
  canonicalUrl: string;
}): LinkMetadata | null {
  const authorLabel = formatXAuthorLabel(params.authorName, params.screenName);
  const titleSource =
    authorLabel && params.text
      ? `${authorLabel}: ${params.text}`
      : authorLabel ?? params.text;

  if (!titleSource) {
    return null;
  }

  return {
    title: truncate(titleSource, MAX_TITLE_LENGTH),
    description: truncate(params.text, MAX_DESCRIPTION_LENGTH),
    siteName: "X",
    canonicalUrl: params.canonicalUrl,
    imageUrl: readSafeRemoteUrl(params.imageCandidate, params.canonicalUrl),
  };
}

async function fetchXMetadata(url: string): Promise<LinkMetadata | null> {
  const status = extractXStatus(url);
  if (!status) {
    return null;
  }

  const { handle, statusId, normalizedUrl } = status;

  // Primary: fxtwitter API
  const fxData = await fetchJsonWithTimeout(
    `https://api.fxtwitter.com/${encodeURIComponent(handle)}/status/${statusId}`,
    SOCIAL_TIMEOUT_MS,
    APP_USER_AGENT
  );
  if (isRecord(fxData) && isRecord(fxData.tweet)) {
    const tweet = fxData.tweet;
    const author = isRecord(tweet.author) ? tweet.author : null;
    const authorName =
      author && typeof author.name === "string"
        ? normalizeText(author.name)
        : null;
    const screenName =
      author && typeof author.screen_name === "string"
        ? normalizeText(author.screen_name)
        : null;
    const avatarUrl =
      author && typeof author.avatar_url === "string"
        ? author.avatar_url
        : null;
    const text =
      typeof tweet.text === "string" ? normalizeText(tweet.text) : null;
    const media = isRecord(tweet.media) ? tweet.media : null;
    const firstPhoto =
      media && Array.isArray(media.photos) && isRecord(media.photos[0])
        ? media.photos[0]
        : null;
    const firstVideo =
      media && Array.isArray(media.videos) && isRecord(media.videos[0])
        ? media.videos[0]
        : null;
    const firstAll =
      media && Array.isArray(media.all) && isRecord(media.all[0])
        ? media.all[0]
        : null;
    const mosaicFormats =
      media && isRecord(media.mosaic) && isRecord(media.mosaic.formats)
        ? media.mosaic.formats
        : null;

    const imageCandidate =
      (firstPhoto && typeof firstPhoto.url === "string"
        ? firstPhoto.url
        : null) ??
      (firstVideo && typeof firstVideo.thumbnail_url === "string"
        ? firstVideo.thumbnail_url
        : null) ??
      (firstAll && typeof firstAll.thumbnail_url === "string"
        ? firstAll.thumbnail_url
        : null) ??
      (firstAll && typeof firstAll.url === "string" ? firstAll.url : null) ??
      (mosaicFormats && typeof mosaicFormats.jpeg === "string"
        ? mosaicFormats.jpeg
        : null) ??
      (mosaicFormats && typeof mosaicFormats.webp === "string"
        ? mosaicFormats.webp
        : null) ??
      avatarUrl;

    const canonicalUrl =
      typeof tweet.url === "string"
        ? readSafeRemoteUrl(tweet.url, normalizedUrl) ?? normalizedUrl
        : normalizedUrl;

    const parsed = buildXMetadata({
      authorName,
      screenName,
      text,
      imageCandidate,
      canonicalUrl,
    });
    if (parsed) {
      return parsed;
    }
  }

  // Fallback 1: vxtwitter API
  const vxData = await fetchJsonWithTimeout(
    `https://api.vxtwitter.com/${encodeURIComponent(handle)}/status/${statusId}`,
    SOCIAL_TIMEOUT_MS,
    APP_USER_AGENT
  );
  if (isRecord(vxData)) {
    const authorName =
      typeof vxData.user_name === "string"
        ? normalizeText(vxData.user_name)
        : null;
    const screenName =
      typeof vxData.user_screen_name === "string"
        ? normalizeText(vxData.user_screen_name)
        : null;
    const avatarUrl =
      typeof vxData.user_profile_image_url === "string"
        ? vxData.user_profile_image_url
        : null;
    const text =
      typeof vxData.text === "string" ? normalizeText(vxData.text) : null;

    let mediaCandidate: string | null = null;
    if (Array.isArray(vxData.media_extended) && isRecord(vxData.media_extended[0])) {
      const firstMedia = vxData.media_extended[0];
      if (firstMedia.type === "image" && typeof firstMedia.url === "string") {
        mediaCandidate = firstMedia.url;
      } else if (typeof firstMedia.thumbnail_url === "string") {
        mediaCandidate = firstMedia.thumbnail_url;
      } else if (typeof firstMedia.url === "string") {
        mediaCandidate = firstMedia.url;
      }
    }
    if (
      !mediaCandidate &&
      Array.isArray(vxData.mediaURLs) &&
      typeof vxData.mediaURLs[0] === "string"
    ) {
      mediaCandidate = vxData.mediaURLs[0];
    }

    const canonicalUrl =
      typeof vxData.tweetURL === "string"
        ? readSafeRemoteUrl(vxData.tweetURL, normalizedUrl) ?? normalizedUrl
        : normalizedUrl;

    const parsed = buildXMetadata({
      authorName,
      screenName,
      text,
      imageCandidate: mediaCandidate ?? avatarUrl,
      canonicalUrl,
    });
    if (parsed) {
      return parsed;
    }
  }

  // Fallback 2: X oEmbed
  const oembedData = await fetchJsonWithTimeout(
    `https://publish.x.com/oembed?url=${encodeURIComponent(
      normalizedUrl
    )}&omit_script=true`,
    SOCIAL_TIMEOUT_MS,
    APP_USER_AGENT,
    MAX_OEMBED_BYTES,
    MAX_OEMBED_CHARACTERS
  );
  if (isRecord(oembedData)) {
    const authorName =
      typeof oembedData.author_name === "string"
        ? normalizeText(oembedData.author_name)
        : null;
    let screenName: string | null = null;
    if (typeof oembedData.author_url === "string") {
      const authorMatch = oembedData.author_url.match(
        /\/([A-Za-z0-9_]+)\/?$/
      );
      screenName = authorMatch?.[1] ?? null;
    }
    let text: string | null = null;
    if (typeof oembedData.html === "string") {
      const paragraphMatch = oembedData.html.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      if (paragraphMatch?.[1]) {
        text = normalizeText(decodeHtmlEntities(stripTags(paragraphMatch[1])));
      }
    }
    const parsed = buildXMetadata({
      authorName,
      screenName,
      text,
      imageCandidate: null,
      canonicalUrl: normalizedUrl,
    });
    if (parsed) {
      return parsed;
    }
  }

  return null;
}

function isGenericRedditImage(imageUrl: string): boolean {
  const lowered = imageUrl.toLowerCase();
  return (
    lowered.includes("redditstatic.com") ||
    lowered.includes("redditinc.com") ||
    lowered.includes("reddit_logo") ||
    lowered.includes("share-card") ||
    lowered.includes("/brand/") ||
    /\/(?:logo|icon|snoo|avatar)[_-]?/i.test(lowered)
  );
}

function buildRedditJsonUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host === "redd.it") {
      const id = parsed.pathname.replace(/^\/+|\/+$/g, "");
      return id
        ? `https://www.reddit.com/comments/${encodeURIComponent(id)}.json?raw_json=1`
        : null;
    }
    if (!parsed.pathname.includes("/comments/")) {
      return null;
    }
    const trimmedPath = parsed.pathname.replace(/\/+$/, "").replace(/\.json$/i, "");
    return `https://www.reddit.com${trimmedPath}.json?raw_json=1`;
  } catch {
    return null;
  }
}

function pickRedditPostImage(
  post: Record<string, unknown>,
  fallbackUrl: string
): string | null {
  const candidates: string[] = [];

  for (const field of ["url_overridden_by_dest", "url"] as const) {
    const raw = post[field];
    if (typeof raw === "string") {
      const lower = raw.toLowerCase();
      if (
        lower.includes("://i.redd.it/") ||
        /\.(jpe?g|png|webp|gif)(\?|$)/i.test(lower)
      ) {
        candidates.push(raw);
      }
    }
  }

  if (
    isRecord(post.preview) &&
    Array.isArray(post.preview.images) &&
    isRecord(post.preview.images[0]) &&
    isRecord(post.preview.images[0].source) &&
    typeof post.preview.images[0].source.url === "string"
  ) {
    candidates.push(post.preview.images[0].source.url);
  }

  if (isRecord(post.media_metadata)) {
    for (const entry of Object.values(post.media_metadata)) {
      if (isRecord(entry) && isRecord(entry.s)) {
        if (typeof entry.s.u === "string") {
          candidates.push(entry.s.u);
          break;
        }
        if (typeof entry.s.gif === "string") {
          candidates.push(entry.s.gif);
          break;
        }
      }
    }
  }

  if (typeof post.thumbnail === "string" && /^https?:\/\//i.test(post.thumbnail)) {
    candidates.push(post.thumbnail);
  }

  let fallbackLogo: string | null = null;
  for (const candidate of candidates) {
    const safeUrl = readSafeRemoteUrl(decodeHtmlEntities(candidate), fallbackUrl);
    if (!safeUrl) {
      continue;
    }
    if (!isGenericRedditImage(safeUrl)) {
      return safeUrl;
    }
    if (!fallbackLogo) {
      fallbackLogo = safeUrl;
    }
  }

  return fallbackLogo;
}

async function fetchRedditPostJson(url: string): Promise<LinkMetadata | null> {
  const jsonUrl = buildRedditJsonUrl(url);
  if (!jsonUrl) {
    return null;
  }

  const data = await fetchJsonWithTimeout(
    jsonUrl,
    SOCIAL_TIMEOUT_MS,
    APP_USER_AGENT
  );
  if (!Array.isArray(data) || !isRecord(data[0])) {
    return null;
  }
  const listing = isRecord(data[0].data) ? data[0].data : null;
  const firstChild =
    listing && Array.isArray(listing.children) && isRecord(listing.children[0])
      ? listing.children[0]
      : null;
  const post =
    firstChild && isRecord(firstChild.data) ? firstChild.data : null;
  if (!post) {
    return null;
  }

  const title =
    typeof post.title === "string" ? normalizeText(post.title) : null;
  if (!title) {
    return null;
  }

  const subreddit =
    typeof post.subreddit_name_prefixed === "string"
      ? normalizeText(post.subreddit_name_prefixed)
      : typeof post.subreddit === "string"
        ? normalizeText(`r/${post.subreddit}`)
        : null;
  const description =
    typeof post.selftext === "string" ? normalizeText(post.selftext) : null;
  const canonicalUrl =
    typeof post.permalink === "string"
      ? readSafeRemoteUrl(`https://www.reddit.com${post.permalink}`, url) ?? url
      : url;
  const imageUrl = pickRedditPostImage(post, canonicalUrl);

  return {
    title: truncate(title, MAX_TITLE_LENGTH),
    description: truncate(description, MAX_DESCRIPTION_LENGTH),
    siteName: subreddit ? truncate(subreddit, MAX_SITE_NAME_LENGTH) : "Reddit",
    canonicalUrl,
    imageUrl,
  };
}

async function fetchRedditSocialPreview(
  url: string
): Promise<LinkMetadata | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SOCIAL_TIMEOUT_MS);

  try {
    // Reddit serves compact Open Graph tags and its generated share card to
    // social crawlers. This is the same preview X/Twitter shows for the link.
    const { response, finalUrl } = await fetchSafeRemote(url, {
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": REDDIT_PREVIEW_USER_AGENT,
      },
    });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("text/html")) {
      return null;
    }

    const html = await readBoundedText(
      response,
      MAX_HTML_BYTES,
      MAX_HTML_CHARACTERS
    );
    const metadata = parseMetadata(html, finalUrl);
    if (!metadata.imageUrl) {
      return null;
    }

    const subredditMatch = metadata.title?.match(
      /^From the (.+?) community on Reddit:\s*/i
    );
    const cleanedTitle = metadata.title
      ? metadata.title.replace(/^From the .+? community on Reddit:\s*/i, "")
      : null;

    return {
      ...metadata,
      title: cleanedTitle ?? metadata.title,
      siteName: subredditMatch?.[1] ? `r/${subredditMatch[1]}` : "Reddit",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchRedditMetadata(url: string): Promise<LinkMetadata | null> {
  const jsonMetadata = await fetchRedditPostJson(url);
  if (jsonMetadata?.imageUrl && !isGenericRedditImage(jsonMetadata.imageUrl)) {
    return jsonMetadata;
  }

  const preview = await fetchRedditSocialPreview(url);
  if (preview?.imageUrl && !isGenericRedditImage(preview.imageUrl)) {
    return {
      title: jsonMetadata?.title ?? preview.title,
      description: jsonMetadata?.description ?? preview.description,
      siteName: jsonMetadata?.siteName ?? preview.siteName,
      canonicalUrl: jsonMetadata?.canonicalUrl ?? preview.canonicalUrl,
      imageUrl: preview.imageUrl,
    };
  }

  const oembedData = await fetchJsonWithTimeout(
    `https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`,
    SOCIAL_TIMEOUT_MS,
    APP_USER_AGENT,
    MAX_OEMBED_BYTES,
    MAX_OEMBED_CHARACTERS
  );

  let title = jsonMetadata?.title ?? null;
  let canonicalUrl = jsonMetadata?.canonicalUrl ?? url;
  let siteName = jsonMetadata?.siteName ?? "Reddit";

  if (isRecord(oembedData)) {
    if (!title && typeof oembedData.title === "string") {
      title = normalizeText(oembedData.title);
    }
    if (typeof oembedData.provider_name === "string" && siteName === "Reddit") {
      siteName = normalizeText(oembedData.provider_name) ?? siteName;
    }
    if (typeof oembedData.html === "string") {
      const href = oembedData.html.match(/href="([^"]*\/comments\/[^"]+)"/i)?.[1];
      if (href) {
        canonicalUrl =
          readSafeRemoteUrl(decodeHtmlEntities(href), url) ?? canonicalUrl;
      }
      const subredditMatch = oembedData.html.match(/\/r\/([A-Za-z0-9_]+)/i);
      if (subredditMatch?.[1] && siteName === "Reddit") {
        siteName = `r/${subredditMatch[1]}`;
      }
    }
  }

  if (!title) {
    return preview ?? jsonMetadata;
  }

  let imageUrl: string | null = jsonMetadata?.imageUrl ?? null;
  if (!imageUrl || isGenericRedditImage(imageUrl)) {
    const embedController = new AbortController();
    const embedTimeout = setTimeout(
      () => embedController.abort(),
      SOCIAL_TIMEOUT_MS
    );

    try {
      const pathMatch = canonicalUrl.match(/^https?:\/\/[^/?#]+([^?#]*)/i);
      const embedUrl = pathMatch
        ? `https://embed.reddit.com${pathMatch[1] || "/"}`
        : null;
      if (!embedUrl) {
        throw new Error("Could not build Reddit embed URL.");
      }

      const { response } = await fetchSafeRemote(embedUrl, {
        signal: embedController.signal,
        headers: {
          Accept: "text/html",
          "User-Agent": APP_USER_AGENT,
        },
      });

      if (response.ok) {
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType.toLowerCase().includes("text/html")) {
          const html = (await readBoundedText(
            response,
            MAX_HTML_BYTES,
            MAX_REDDIT_CHARACTERS
          ))
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, "&");
          const candidates =
            html.match(/https:\/\/(?:preview|i)\.redd\.it\/[^"'\s\\]+/g) ?? [];
          const selected =
            candidates.find((candidate) =>
              /\.(jpe?g|png|webp|gif)(\?|$)/i.test(candidate)
            ) ?? candidates[0];
          const safeSelected = selected
            ? readSafeRemoteUrl(selected, canonicalUrl)
            : null;
          if (safeSelected && !isGenericRedditImage(safeSelected)) {
            imageUrl = safeSelected;
          }
        }
      }
    } catch {
      // The title is still useful if the embed page is unavailable.
    } finally {
      clearTimeout(embedTimeout);
    }
  }

  return {
    title: truncate(title, MAX_TITLE_LENGTH),
    description: jsonMetadata?.description ?? preview?.description ?? null,
    siteName: truncate(siteName, MAX_SITE_NAME_LENGTH) ?? "Reddit",
    canonicalUrl,
    imageUrl: imageUrl ?? preview?.imageUrl ?? null,
  };
}

function stripInstagramTrackingParams(rawUrl: string): string {
  const hashIndex = rawUrl.indexOf("#");
  const withoutHash = hashIndex >= 0 ? rawUrl.slice(0, hashIndex) : rawUrl;
  const hash = hashIndex >= 0 ? rawUrl.slice(hashIndex) : "";
  const queryIndex = withoutHash.indexOf("?");
  if (queryIndex < 0) {
    return rawUrl;
  }

  const base = withoutHash.slice(0, queryIndex);
  const query = withoutHash.slice(queryIndex + 1);
  if (!query) {
    return `${base}${hash}`;
  }

  const kept = query.split("&").filter((pair) => {
    if (!pair) {
      return false;
    }
    const eqIndex = pair.indexOf("=");
    const rawKey = eqIndex >= 0 ? pair.slice(0, eqIndex) : pair;
    let key = rawKey;
    try {
      key = decodeURIComponent(rawKey);
    } catch {
      // Keep raw key when malformed percent-encoding is present.
    }
    const lowered = key.toLowerCase();
    return !(
      lowered === "igsh" ||
      lowered === "igshid" ||
      lowered === "fbclid" ||
      lowered === "gclid" ||
      lowered.startsWith("utm_")
    );
  });

  return kept.length > 0 ? `${base}?${kept.join("&")}${hash}` : `${base}${hash}`;
}

function extractInstagramMediaInfo(
  rawUrl: string
): { type: "p" | "reel"; shortcode: string } | null {
  try {
    const parsed = new URL(rawUrl);
    const match = parsed.pathname.match(
      /\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i
    );
    if (!match?.[1] || !match?.[2]) {
      return null;
    }
    const kind = match[1].toLowerCase();
    return {
      type: kind === "reel" || kind === "reels" ? "reel" : "p",
      shortcode: match[2],
    };
  } catch {
    return null;
  }
}

function isInstagramLoginWall(metadata: LinkMetadata, finalUrl: string): boolean {
  if (finalUrl.toLowerCase().includes("/accounts/login")) {
    return true;
  }
  const title = metadata.title?.trim() ?? "";
  const isGenericTitle =
    !title ||
    /^instagram$/i.test(title) ||
    /^login\s*[•·-]\s*instagram$/i.test(title) ||
    /^log in to instagram$/i.test(title);
  return isGenericTitle && !metadata.imageUrl;
}

function parseInstagramEmbed(html: string, canonicalUrl: string): LinkMetadata | null {
  const imageMatch =
    html.match(
      /<img[^>]*class="[^"]*EmbeddedMediaImage[^"]*"[^>]*src="([^"]+)"/i
    )?.[1] ??
    html.match(
      /<img[^>]*src="([^"]+)"[^>]*class="[^"]*EmbeddedMediaImage[^"]*"/i
    )?.[1] ??
    readMetaContent(html, "og:image") ??
    html.match(
      /https:\/\/[^"'\s\\]*(?:cdninstagram\.com|fbcdn\.net)\/[^"'\s\\]+/i
    )?.[0] ??
    null;

  const usernameMatch = html.match(
    /<span[^>]*class="[^"]*UsernameText[^"]*"[^>]*>([\s\S]*?)<\/span>/i
  )?.[1];
  const username = usernameMatch
    ? normalizeText(decodeHtmlEntities(stripTags(usernameMatch)))
    : null;

  const captionBlock = html.match(
    /<div[^>]*class="[^"]*Caption[^"]*"[^>]*>([\s\S]*?)<\/div>/i
  )?.[1];
  const rawCaption = captionBlock
    ? normalizeText(
        decodeHtmlEntities(
          stripTags(captionBlock.replace(/<div[^>]*class="[^"]*CaptionComments[\s\S]*$/i, ""))
        )
      )
    : readMetaContent(html, "og:description");

  let caption = rawCaption;
  if (username && caption?.startsWith(username)) {
    caption = normalizeText(caption.slice(username.length));
  }

  const imageUrl = readSafeRemoteUrl(
    imageMatch ? decodeHtmlEntities(imageMatch) : null,
    canonicalUrl
  );

  const titleSource =
    username && caption
      ? `${username} on Instagram: ${caption}`
      : caption ?? (username ? `${username} on Instagram` : null);

  if (!imageUrl && !titleSource) {
    return null;
  }

  return {
    title: truncate(titleSource ?? "Instagram", MAX_TITLE_LENGTH),
    description: truncate(caption, MAX_DESCRIPTION_LENGTH),
    siteName: "Instagram",
    canonicalUrl,
    imageUrl,
  };
}

async function fetchInstagramMetadata(url: string): Promise<LinkMetadata | null> {
  const cleanedInitialUrl = stripInstagramTrackingParams(url);
  let resolvedUrl = cleanedInitialUrl;
  let initialMetadata: LinkMetadata | null = null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SOCIAL_TIMEOUT_MS);

  try {
    const { response, finalUrl } = await fetchSafeRemote(cleanedInitialUrl, {
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": INSTAGRAM_USER_AGENT,
      },
    });
    resolvedUrl = stripInstagramTrackingParams(finalUrl);

    if (response.ok) {
      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.toLowerCase().includes("text/html")) {
        const html = await readBoundedText(
          response,
          MAX_HTML_BYTES,
          MAX_HTML_CHARACTERS
        );
        const parsed = parseMetadata(html, resolvedUrl);
        initialMetadata = {
          ...parsed,
          canonicalUrl: parsed.canonicalUrl
            ? stripInstagramTrackingParams(parsed.canonicalUrl)
            : resolvedUrl,
          siteName: "Instagram",
        };
      }
    }
  } catch {
    // Fall through to the captioned embed attempt when a shortcode is known.
  } finally {
    clearTimeout(timeout);
  }

  if (initialMetadata && !isInstagramLoginWall(initialMetadata, resolvedUrl)) {
    return initialMetadata;
  }

  const mediaInfo =
    extractInstagramMediaInfo(resolvedUrl) ??
    extractInstagramMediaInfo(cleanedInitialUrl);
  if (!mediaInfo) {
    return initialMetadata;
  }

  const embedUrl = `https://www.instagram.com/${mediaInfo.type}/${encodeURIComponent(
    mediaInfo.shortcode
  )}/embed/captioned/`;
  const canonicalUrl = `https://www.instagram.com/${mediaInfo.type}/${mediaInfo.shortcode}/`;
  const embedController = new AbortController();
  const embedTimeout = setTimeout(
    () => embedController.abort(),
    SOCIAL_TIMEOUT_MS
  );

  try {
    const { response } = await fetchSafeRemote(embedUrl, {
      signal: embedController.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": INSTAGRAM_USER_AGENT,
      },
    });

    if (response.ok) {
      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.toLowerCase().includes("text/html")) {
        const html = await readBoundedText(
          response,
          MAX_HTML_BYTES,
          MAX_HTML_CHARACTERS
        );
        const embedMetadata = parseInstagramEmbed(html, canonicalUrl);
        if (embedMetadata) {
          return embedMetadata;
        }
      }
    }
  } catch {
    // Return any partial metadata already collected.
  } finally {
    clearTimeout(embedTimeout);
  }

  return initialMetadata;
}

function parseMetadata(html: string, fallbackUrl: string): LinkMetadata {
  const documentTitle = readElementText(html, "title");
  const ogTitle = readMetaContent(html, "og:title") ?? readMetaContent(html, "twitter:title");
  const description =
    readMetaContent(html, "og:description") ??
    readMetaContent(html, "twitter:description") ??
    readMetaContent(html, "description");
  const siteName = readMetaContent(html, "og:site_name");
  const imageCandidate =
    readMetaContent(html, "og:image") ??
    readMetaContent(html, "og:image:secure_url") ??
    readMetaContent(html, "twitter:image") ??
    readLinkHref(html, "image_src");
  const canonicalCandidate =
    readLinkHref(html, "canonical") ?? readMetaContent(html, "og:url");
  const explicitCanonicalUrl = readSafeRemoteUrl(
    canonicalCandidate,
    fallbackUrl
  );
  const inferredCanonicalUrl =
    !explicitCanonicalUrl && isSafeRemoteHttpUrl(fallbackUrl)
      ? fallbackUrl
      : null;
  const canonicalUrl = explicitCanonicalUrl ?? inferredCanonicalUrl;

  return {
    title: truncate(ogTitle ?? documentTitle, MAX_TITLE_LENGTH),
    description: truncate(description, MAX_DESCRIPTION_LENGTH),
    siteName: truncate(siteName, MAX_SITE_NAME_LENGTH),
    canonicalUrl,
    canonicalUrlIsFallback: Boolean(inferredCanonicalUrl),
    imageUrl: readSafeRemoteUrl(imageCandidate, fallbackUrl),
  };
}

function readMetaContent(html: string, key: string): string | null {
  const tagPattern = new RegExp(
    `<meta\\s+[^>]*(?:property|name)\\s*=\\s*["']${escapeRegExp(key)}["'][^>]*>`,
    "i"
  );
  const tag = html.match(tagPattern)?.[0];
  if (!tag) {
    return null;
  }

  const content = tag.match(/content\s*=\s*["']([^"']*)["']/i)?.[1];
  return content ? normalizeText(decodeHtmlEntities(content)) : null;
}

function readElementText(html: string, tagName: string): string | null {
  const match = html.match(
    new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`, "i")
  );
  if (!match?.[1]) {
    return null;
  }
  return normalizeText(decodeHtmlEntities(stripTags(match[1])));
}

function readLinkHref(html: string, rel: string): string | null {
  const tagPattern = new RegExp(
    `<link\\s+[^>]*rel\\s*=\\s*["']${escapeRegExp(rel)}["'][^>]*>`,
    "i"
  );
  const tag = html.match(tagPattern)?.[0];
  if (!tag) {
    return null;
  }

  const href = tag.match(/href\s*=\s*["']([^"']*)["']/i)?.[1];
  return href ? decodeHtmlEntities(href).trim() : null;
}

function readSafeRemoteUrl(candidate: string | null, fallbackUrl: string): string | null {
  if (!candidate) {
    return null;
  }

  const resolved = resolveUrlAgainstBase(candidate, fallbackUrl);
  if (!resolved || !isSafeRemoteHttpUrl(resolved)) {
    return null;
  }
  return resolved;
}

function normalizeText(value: string): string | null {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized : null;
}

function truncate(value: string | null, maxLength: number): string | null {
  if (!value) {
    return null;
  }
  if (value.length <= maxLength) {
    return value;
  }
  const budget = Math.max(1, maxLength - 1);
  if (/\s/.test(value[budget] ?? "")) {
    return `${value.slice(0, budget).replace(/[\s,.;:!?-]+$/, "")}…`;
  }
  const sliced = value.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(" ");
  const trimmed =
    lastSpace >= Math.floor(budget * 0.5)
      ? sliced.slice(0, lastSpace)
      : sliced;
  return `${trimmed.replace(/[\s,.;:!?-]+$/, "")}…`;
}

function stripTags(value: string): string {
  return value.replace(/<[^>]*>/g, " ");
}

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    const lowered = entity.toLowerCase();
    if (lowered.startsWith("#x")) {
      const codePoint = Number.parseInt(lowered.slice(2), 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    if (lowered.startsWith("#")) {
      const codePoint = Number.parseInt(lowered.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }

    switch (lowered) {
      case "amp":
        return "&";
      case "quot":
        return '"';
      case "apos":
      case "#39":
        return "'";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "nbsp":
        return " ";
      default:
        return match;
    }
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
