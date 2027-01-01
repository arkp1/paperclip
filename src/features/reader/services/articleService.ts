import { getDatabase } from "@/core/database/database";
import { withPrivacyWriteLock } from "@/core/database/privacyWriteLock";
import {
  getVaultSetting,
  setVaultSetting,
} from "@/core/database/privateVault";
import {
  getBookmarkPrivacy,
  getVaultArticle,
  saveVaultArticle,
} from "@/core/database/privateVaultRepository";
import {
  getSetting,
  setSetting,
} from "@/core/preferences/appSettingsRepository";
import { contentAnnotationKey } from "@/features/reader/services/annotationService";
import { stableBlockKey } from "@/features/reader/utils/paginate";
import {
  getReadableBookmarkById,
  updateBookmarkMetadata,
} from "@/features/bookmarks/data/bookmarkRepository";
import { emitBookmarkChanged } from "@/features/bookmarks/services/bookmarkEvents";
import { isReadableArticleUrl } from "@/features/reader/utils/isReadableArticleUrl";
import {
  cleanExtractedText,
  convertDoubleBrToParagraphs,
  deduplicateImageBlocks,
  extractNyTimesPreloadedBlocks,
  extractOuterTagHtml,
  extractPlainTextFromHtml,
  hasRichInlineFormatting,
  isAccessCheckBoilerplate,
  isBotChallengeHtml,
  isNyTimesHost,
  isRecirculationHeadingText,
  isShortBoilerplateText,
  isShortlinkHost,
  measureHtmlLinkMetrics,
  pickPreferredImageSource,
  sanitizeInlineSemanticHtml,
  shouldRejectRootLandingPage,
  stripArticleNoisePreservingInlineStyles,
  stripGalleryThumbnailStrips,
  stripHeadingAnchoredRecirculation,
  stripRecirculationContainers,
} from "@/features/reader/utils/cleanArticleHtml";
import { isVideoMediaUrl } from "@/features/reader/utils/readerWebViewHtml";
import type { WebViewExtractionPayload } from "@/features/reader/utils/webViewExtractionScript";
import { isLikelyArticleUrl } from "@/shared/utils/linkClassifier";
import {
  isSafeRemoteHttpUrl,
  resolveUrlAgainstBase,
} from "@/shared/utils/safeRemoteUrl";
import {
  BROWSER_HTML_HEADERS,
  fetchSafeRemote,
} from "@/shared/utils/safeFetch";
import { readBoundedText } from "@/shared/utils/boundedResponse";
import {
  beginArticleImagePublication,
  cacheArticleImage,
  resolvePreviewImageUri,
} from "@/core/files/previewFileStore";
import { runWithConcurrency } from "@/shared/utils/runWithConcurrency";

export type ArticleListItem = {
  text: string;
  html?: string;
};

export type ArticleBlock =
  | {
      type: "heading" | "paragraph" | "quote";
      text: string;
      /** Optional sanitized safe semantic inline HTML (`<strong>`, `<em>`, `<a>`, etc.). */
      html?: string;
      /** Heading level mapped to Reader hierarchy (`h1`/`h2` -> 2, `h3` -> 3, `h4` -> 4). */
      level?: 2 | 3 | 4;
      sourceKey?: string;
      /** UTF-16 start offset within the unpaginated original block text. */
      sourceOffset?: number;
    }
  | {
      type: "list";
      ordered?: boolean;
      items: ArticleListItem[];
      /** Plain-text concatenation of list items for word count, TTS, and annotations. */
      text: string;
      sourceKey?: string;
    }
  | {
      type: "code";
      text: string;
      sourceKey?: string;
    }
  | {
      type: "hr";
      sourceKey?: string;
    }
  | {
      type: "image";
      src: string;
      alt: string;
      caption?: string;
      captionHtml?: string;
      localSrc?: string;
      poster?: string;
      mediaType?: "image" | "video";
      sourceKey?: string;
    };

export type ArticleExtractionMethod =
  | "html"
  | "nytimes-preloaded"
  | "double-br"
  | "json-ld";

export type CachedArticle = {
  blocks: ArticleBlock[];
  wordCount: number;
  fetchedAt: number;
  /** In-memory diagnostic label for the pipeline path that produced `blocks`. */
  extractionMethod?: ArticleExtractionMethod;
};

const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const ARTICLE_CACHE_VERSION = 6;
const MAX_ARTICLE_IMAGES = 20;
const MAX_HTML_CHARACTERS = 1_500_000;
const MAX_HTML_BYTES = 3_000_000;
const REQUEST_TIMEOUT_MS = 10_000;
export const MIN_ARTICLE_WORDS = 150;

export class NeedsWebViewError extends Error {
  constructor(message = "Article requires browser rendering.") {
    super(message);
    this.name = "NeedsWebViewError";
  }
}

class NonArticlePageError extends Error {
  constructor(message = "This link is not an article page.") {
    super(message);
    this.name = "NonArticlePageError";
  }
}

/**
 * Loads cached article text for a bookmark, or downloads and caches it.
 * Access is checked before reading the cache so a locked private bookmark
 * cannot return previously cached text.
 */
export async function loadArticle(
  bookmarkId: string,
  force = false
): Promise<CachedArticle> {
  const bookmark = await getReadableBookmarkById(bookmarkId);
  if (!bookmark) {
    throw new Error("This saved link no longer exists.");
  }

  if (!force) {
    const cached = await getCachedArticle(bookmarkId);
    if (cached) {
      void hydrateCachedArticleImages(bookmarkId, cached);
      return cached;
    }
  }

  let fetched: CachedArticle;
  try {
    fetched = await fetchArticle(bookmark.originalUrl, (finalUrl) => {
      void backfillCanonicalUrl(bookmarkId, finalUrl);
    });
  } catch (error) {
    if (error instanceof NonArticlePageError) {
      throw error;
    }
    const stale = await getCachedArticle(bookmarkId, true);
    if (stale) {
      return stale;
    }
    throw error;
  }

  await saveArticle(bookmarkId, fetched);
  void cacheArticleImagesForBookmark(bookmarkId, fetched).catch(() => {
    // Text remains available even if image caching fails.
  });
  return fetched;
}

/**
 * Best-effort article cache warm-up for a newly saved bookmark.
 */
export async function cacheArticleInBackground(bookmarkId: string): Promise<void> {
  try {
    await loadArticle(bookmarkId, true);
  } catch {
    // Reading view can retry later; saving the bookmark is unaffected.
  }
}

async function getCachedArticle(
  bookmarkId: string,
  allowStale = false
): Promise<CachedArticle | null> {
  const privacy = await getBookmarkPrivacy(bookmarkId);
  if (privacy === "unavailable") {
    throw new Error("The private vault is locked.");
  }
  const row = (privacy === "private")
    ? await getVaultArticle(bookmarkId)
    : await (
        await getDatabase()
      ).getFirstAsync<{
        blocks: string;
        wordCount: number;
        fetchedAt: number;
        cacheVersion: number;
      }>(
        `SELECT blocks, word_count AS wordCount, fetched_at AS fetchedAt,
                cache_version AS cacheVersion
         FROM article_contents
         WHERE bookmark_id = ?`,
        bookmarkId
      );

  if (
    !row ||
    (!allowStale &&
      (row.cacheVersion < ARTICLE_CACHE_VERSION ||
        Date.now() - row.fetchedAt > CACHE_MAX_AGE_MS))
  ) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(row.blocks);
    if (!Array.isArray(parsed)) {
      return null;
    }
    const blocks = parsed.filter(isArticleBlock);
    return blocks.length > 0
      ? { blocks, wordCount: row.wordCount, fetchedAt: row.fetchedAt }
      : null;
  } catch {
    return null;
  }
}

function normalizeBlockSignature(block: ArticleBlock): string {
  if (block.type === "image") {
    return `image:${block.src}`;
  }
  if (block.type === "hr") {
    return "hr";
  }
  return `${block.type}:${block.text.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
}

function computeStableKeys(blocks: ArticleBlock[]): string[] {
  const occurrences = new Map<string, number>();
  return blocks.map((block) => {
    const identity =
      block.type === "image"
        ? `image:${block.src}:${block.alt}`
        : block.type === "hr"
          ? "hr"
          : `${block.type}:${block.text}`;
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return stableBlockKey(identity, occurrence);
  });
}

async function migrateAnnotationKeysLocked(
  bookmarkId: string,
  privacy: "public" | "private",
  previousBlocksRaw: string | null,
  nextBlocks: ArticleBlock[]
): Promise<void> {
  if (!previousBlocksRaw) {
    return;
  }
  const settingKey = `reader_annotations:${bookmarkId}` as const;
  const rawAnnotations =
    privacy === "private"
      ? await getVaultSetting(settingKey)
      : await getSetting(settingKey);
  if (!rawAnnotations) {
    return;
  }
  const parsedOldBlocks = JSON.parse(previousBlocksRaw);
  const parsedAnnotations = JSON.parse(rawAnnotations);
  if (!Array.isArray(parsedOldBlocks) || !Array.isArray(parsedAnnotations)) {
    return;
  }
  const oldBlocks = parsedOldBlocks.filter(isArticleBlock);
  if (oldBlocks.length === 0 || parsedAnnotations.length === 0) {
    return;
  }

  const nextKeys = computeStableKeys(nextBlocks);
  const nextBySig = new Map<string, string[]>();
  nextBlocks.forEach((block, index) => {
    if (block.type === "image" || block.type === "hr") return;
    const sig = normalizeBlockSignature(block);
    const list = nextBySig.get(sig);
    if (list) {
      list.push(nextKeys[index]!);
    } else {
      nextBySig.set(sig, [nextKeys[index]!]);
    }
  });

  const oldKeys = computeStableKeys(oldBlocks);
  const remap = new Map<string, string>();
  const oldSigOccurrences = new Map<string, number>();
  oldBlocks.forEach((block, index) => {
    if (block.type === "image" || block.type === "hr") return;
    const sig = normalizeBlockSignature(block);
    const occ = oldSigOccurrences.get(sig) ?? 0;
    oldSigOccurrences.set(sig, occ + 1);
    const candidates = nextBySig.get(sig);
    const targetKey = candidates?.[occ];
    if (!targetKey) return;
    const oldStable = oldKeys[index]!;
    if (oldStable !== targetKey) {
      remap.set(oldStable, targetKey);
    }
    const oldContent = contentAnnotationKey(block);
    if (oldContent !== targetKey) {
      remap.set(oldContent, targetKey);
    }
  });

  if (remap.size === 0) {
    return;
  }

  let changed = false;
  const migrated = parsedAnnotations.map((entry: unknown) => {
    if (!entry || typeof entry !== "object" || !("blockKey" in entry)) {
      return entry;
    }
    const blockKey = (entry as { blockKey?: unknown }).blockKey;
    if (typeof blockKey !== "string") {
      return entry;
    }
    const nextKey = remap.get(blockKey);
    if (!nextKey || nextKey === blockKey) {
      return entry;
    }
    changed = true;
    return { ...(entry as Record<string, unknown>), blockKey: nextKey };
  });

  if (!changed) {
    return;
  }

  const serialized = JSON.stringify(migrated);
  if (privacy === "private") {
    await setVaultSetting(settingKey, serialized);
  } else {
    await setSetting(settingKey, serialized);
  }
}

async function saveArticle(
  bookmarkId: string,
  article: CachedArticle
): Promise<void> {
  let wrotePublic = false;
  await withPrivacyWriteLock(async () => {
    const privacy = await getBookmarkPrivacy(bookmarkId);
    if (privacy === "unavailable") {
      throw new Error("The private vault is locked.");
    }
    if (privacy === "private") {
      const previous = await getVaultArticle(bookmarkId).catch(() => null);
      if (previous?.blocks) {
        await migrateAnnotationKeysLocked(
          bookmarkId,
          "private",
          previous.blocks,
          article.blocks
        ).catch(() => undefined);
      }
      await saveVaultArticle(
        bookmarkId,
        JSON.stringify(article.blocks),
        article.wordCount,
        article.fetchedAt,
        ARTICLE_CACHE_VERSION
      );
      return;
    }
    const database = await getDatabase();
    const previous = await database
      .getFirstAsync<{ blocks: string | null }>(
        "SELECT blocks FROM article_contents WHERE bookmark_id = ?",
        bookmarkId
      )
      .catch(() => null);
    if (previous?.blocks) {
      await migrateAnnotationKeysLocked(
        bookmarkId,
        "public",
        previous.blocks,
        article.blocks
      ).catch(() => undefined);
    }
    await database.runAsync(
      `INSERT INTO article_contents (bookmark_id, blocks, word_count, fetched_at, cache_version)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(bookmark_id) DO UPDATE SET
         blocks = excluded.blocks,
         word_count = excluded.word_count,
         fetched_at = excluded.fetched_at,
         cache_version = excluded.cache_version`,
      bookmarkId,
      JSON.stringify(article.blocks),
      article.wordCount,
      article.fetchedAt,
      ARTICLE_CACHE_VERSION
    );
    wrotePublic = true;
  });
  if (wrotePublic) {
    emitBookmarkChanged(bookmarkId);
  }
}

function countArticleWords(blocks: ArticleBlock[]): number {
  return blocks.reduce(
    (count, block) =>
      count +
      (block.type === "image" || block.type === "hr"
        ? 0
        : block.text.trim()
          ? block.text.trim().split(/\s+/).length
          : 0),
    0
  );
}

function pickJsonLdImage(value: unknown): string | null {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = pickJsonLdImage(item);
      if (found) {
        return found;
      }
    }
    return null;
  }
  if (
    value &&
    typeof value === "object" &&
    "url" in value &&
    typeof (value as { url?: unknown }).url === "string"
  ) {
    return (value as { url: string }).url;
  }
  return null;
}

function extractJsonLdArticle(
  html: string,
  baseUrl: string
): { blocks: ArticleBlock[]; title: string | null; leadImage: string | null; wordCount: number } | null {
  const scriptPattern =
    /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let bestText = "";
  let bestTitle: string | null = null;
  let bestImage: string | null = null;

  const walk = (node: unknown): void => {
    if (!node) {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item);
      }
      return;
    }
    if (typeof node !== "object") {
      return;
    }
    const record = node as Record<string, unknown>;
    if (Array.isArray(record["@graph"])) {
      walk(record["@graph"]);
    }
    if (typeof record.articleBody === "string") {
      const decoded = normalizeText(decodeEntities(stripTags(record.articleBody)));
      const words = decoded ? decoded.split(/\s+/).length : 0;
      const bestWords = bestText ? bestText.split(/\s+/).length : 0;
      if (words > bestWords) {
        bestText = decodeEntities(record.articleBody).trim();
        if (typeof record.headline === "string") {
          bestTitle = normalizeText(decodeEntities(record.headline)) || bestTitle;
        }
        const img = pickJsonLdImage(record.image);
        if (img) {
          bestImage = safeImageUrl(img, baseUrl) ?? bestImage;
        }
      }
    }
  };

  let match: RegExpExecArray | null;
  while ((match = scriptPattern.exec(html))) {
    const raw = (match[1] ?? "").trim();
    if (!raw) {
      continue;
    }
    try {
      walk(JSON.parse(raw));
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }

  if (!bestText) {
    return null;
  }

  let paragraphs = bestText
    .split(/\n\s*\n|\r\n\s*\r\n/)
    .map((p) => normalizeText(stripTags(p)))
    .filter((p) => p.length > 0);
  if (paragraphs.length === 1 && bestText.length > 600) {
    const splitLines = bestText
      .split(/\n+/)
      .map((p) => normalizeText(stripTags(p)))
      .filter((p) => p.length > 0);
    if (splitLines.length > 1) {
      paragraphs = splitLines;
    }
  }

  const blocks: ArticleBlock[] = [];
  if (bestImage) {
    blocks.push({
      type: "image",
      src: bestImage,
      alt: bestTitle ?? "Article image",
    });
  }
  for (const text of paragraphs) {
    blocks.push({ type: "paragraph", text });
  }
  const wordCount = countArticleWords(blocks);
  return blocks.length > 0
    ? { blocks, title: bestTitle, leadImage: bestImage, wordCount }
    : null;
}

function sanitizeExtractedHtml(rawHtml: string): string {
  return stripArticleNoisePreservingInlineStyles(rawHtml).replace(
    /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    ""
  );
}

/**
 * Converts a Tier 2 or interactive WebView extraction payload into sanitized
 * offline blocks, persists them in SQLite `article_contents`, and backfills
 * missing/bare-domain bookmark metadata.
 */
export async function saveWebViewExtractedArticle(
  bookmarkId: string,
  payload: WebViewExtractionPayload,
  minWords = 60
): Promise<CachedArticle | null> {
  const bookmark = await getReadableBookmarkById(bookmarkId);
  if (!bookmark) {
    throw new Error("This saved link no longer exists.");
  }

  const baseUrl = payload.url || bookmark.originalUrl;
  const sanitized = sanitizeExtractedHtml(payload.content ?? "");
  let blocks = extractBlocks(sanitized, baseUrl);
  let wordCount = countArticleWords(blocks);

  if (wordCount < minWords && payload.textContent) {
    const fallbackBlocks = payload.textContent
      .split(/\n\s*\n|\n+/)
      .map((p) => normalizeText(p))
      .filter((p) => p.length >= 25)
      .map<ArticleBlock>((text) => ({ type: "paragraph", text }));
    const fallbackWords = countArticleWords(fallbackBlocks);
    if (fallbackWords > wordCount) {
      blocks = fallbackBlocks;
      wordCount = fallbackWords;
    }
  }

  if (blocks.length === 0 || wordCount < minWords) {
    return null;
  }

  const safeLead = payload.leadImage
    ? safeImageUrl(payload.leadImage, baseUrl)
    : null;
  if (safeLead && !blocks.some((block) => block.type === "image")) {
    const isVideo =
      payload.leadMediaType === "video" || isVideoMediaUrl(safeLead);
    blocks = [
      {
        type: "image",
        src: safeLead,
        alt: payload.title?.trim() || bookmark.title || "Article image",
        ...(isVideo ? { mediaType: "video" as const } : {}),
      },
      ...blocks,
    ];
  }

  const article: CachedArticle = {
    blocks,
    wordCount,
    fetchedAt: Date.now(),
  };

  await saveArticle(bookmarkId, article);

  // Backfill bare-domain title / excerpt when missing (public bookmarks only).
  void withPrivacyWriteLock(async () => {
    if ((await getBookmarkPrivacy(bookmarkId)) !== "public") {
      return;
    }
    const current = await getReadableBookmarkById(bookmarkId);
    if (!current) {
      return;
    }
    const normalize = (v: string | null | undefined) =>
      (v ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
    const titleIsDomain =
      !current.title.trim() ||
      normalize(current.title) === normalize(current.domain);
    const extractedTitle =
      titleIsDomain && payload.title?.trim() ? payload.title.trim() : null;
    const excerpt =
      !current.description && payload.excerpt?.trim()
        ? payload.excerpt.trim().slice(0, 400)
        : null;
    if (!extractedTitle && !excerpt) {
      return;
    }
    await updateBookmarkMetadata(bookmarkId, {
      title: extractedTitle,
      description: excerpt,
      sourceName: null,
      canonicalUrl: null,
      previewStatus: current.previewStatus,
      previewFetchedAt: Date.now(),
      previewImagePath: current.previewImagePath,
    });
    emitBookmarkChanged(bookmarkId);
  }).catch(() => undefined);

  void cacheArticleImagesForBookmark(bookmarkId, article).catch(() => {
    // Text remains readable offline even if image caching fails.
  });

  return article;
}

async function backfillCanonicalUrl(
  bookmarkId: string,
  finalUrl: string
): Promise<void> {
  if (!isSafeRemoteHttpUrl(finalUrl)) {
    return;
  }
  await withPrivacyWriteLock(async () => {
    if ((await getBookmarkPrivacy(bookmarkId)) !== "public") {
      return;
    }
    const current = await getReadableBookmarkById(bookmarkId);
    if (!current || current.originalUrl === finalUrl) {
      return;
    }
    const shouldUpdate =
      !current.canonicalUrl || isShortlinkHost(current.canonicalUrl);
    if (!shouldUpdate || current.canonicalUrl === finalUrl) {
      return;
    }
    await updateBookmarkMetadata(bookmarkId, {
      title: null,
      description: null,
      sourceName: null,
      canonicalUrl: finalUrl,
      previewStatus: current.previewStatus,
      previewFetchedAt: Date.now(),
      previewImagePath: current.previewImagePath,
    });
    emitBookmarkChanged(bookmarkId);
  }).catch(() => undefined);
}

async function fetchArticle(
  url: string,
  onResolvedUrl?: (finalUrl: string) => void
): Promise<CachedArticle> {
  assertFetchableArticleUrl(url);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const { response, finalUrl } = await fetchSafeRemote(url, {
      signal: controller.signal,
      headers: BROWSER_HTML_HEADERS,
    });

    const isNyTimes = isNyTimesHost(finalUrl);
    const persistValidatedCanonical = () => {
      if (finalUrl !== url && isSafeRemoteHttpUrl(finalUrl)) {
        onResolvedUrl?.(finalUrl);
      }
    };

    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 429
    ) {
      await response.body?.cancel().catch(() => undefined);
      if (isNyTimes && isLikelyArticleUrl(finalUrl)) {
        persistValidatedCanonical();
      }
      throw new NeedsWebViewError(`HTTP ${response.status}`);
    }
    if (!response.ok) {
      throw new NeedsWebViewError(`HTTP ${response.status}`);
    }
    if (!isReadableArticleUrl(finalUrl)) {
      throw new Error("This link cannot be read in the app.");
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("html")) {
      throw new NonArticlePageError("This link is not an article page.");
    }

    const html = await readBoundedText(
      response,
      MAX_HTML_BYTES,
      MAX_HTML_CHARACTERS
    );

    const htmlBlocks = extractBlocks(html, finalUrl).filter((block) =>
      block.type === "image" || block.type === "hr"
        ? true
        : !(isNyTimes && isAccessCheckBoilerplate(block.text))
    );
    let blocks = htmlBlocks;
    let wordCount = countArticleWords(blocks);
    let extractionMethod: ArticleExtractionMethod = "html";

    if (isNyTimes) {
      const preloadedBlocks = extractNyTimesPreloadedBlocks(html);
      if (preloadedBlocks && preloadedBlocks.length > 0) {
        const preloadedWordCount = countArticleWords(preloadedBlocks);
        if (
          wordCount < MIN_ARTICLE_WORDS
            ? preloadedWordCount > wordCount
            : preloadedWordCount > wordCount * 1.5
        ) {
          const existingMedia = htmlBlocks.filter(
            (block) => block.type === "image"
          );
          blocks =
            existingMedia.length > 0
              ? [...existingMedia, ...preloadedBlocks]
              : preloadedBlocks;
          wordCount = preloadedWordCount;
          extractionMethod = "nytimes-preloaded";
        }
      }
    }

    if (wordCount < MIN_ARTICLE_WORDS && !isBotChallengeHtml(html)) {
      const convertedHtml = convertDoubleBrToParagraphs(html);
      if (convertedHtml !== html) {
        const brBlocks = extractBlocks(convertedHtml, finalUrl).filter((block) =>
          block.type === "image" || block.type === "hr"
            ? true
            : !(isNyTimes && isAccessCheckBoilerplate(block.text))
        );
        const brWords = countArticleWords(brBlocks);
        if (brWords > wordCount) {
          blocks = brBlocks;
          wordCount = brWords;
          extractionMethod = "double-br";
        }
      }
    }

    const jsonLd = extractJsonLdArticle(html, finalUrl);
    if (shouldPreferJsonLdFallback(wordCount, jsonLd?.wordCount ?? 0)) {
      if (jsonLd) {
        const existingMedia = htmlBlocks.filter(
          (block) => block.type === "image"
        );
        const jsonLdHasMedia = jsonLd.blocks.some(
          (block) => block.type === "image"
        );
        blocks =
          !jsonLdHasMedia && existingMedia.length > 0
            ? [...existingMedia, ...jsonLd.blocks]
            : jsonLd.blocks;
        wordCount = jsonLd.wordCount;
        extractionMethod = "json-ld";
      }
    }

    if (isBotChallengeHtml(html) && wordCount < MIN_ARTICLE_WORDS) {
      if (isNyTimes && isLikelyArticleUrl(finalUrl)) {
        persistValidatedCanonical();
      }
      throw new NeedsWebViewError("Bot challenge or JavaScript required.");
    }

    if (blocks.length === 0 || wordCount < MIN_ARTICLE_WORDS) {
      throw new NeedsWebViewError(
        `Insufficient article text (${wordCount} words).`
      );
    }

    if (shouldRejectRootLandingPage(finalUrl, html, blocks)) {
      throw new NonArticlePageError("This link is not an article page.");
    }

    persistValidatedCanonical();

    if (!blocks.some((block) => block.type === "image")) {
      const heroMedia = extractHeroMediaMeta(html, finalUrl);
      if (heroMedia) {
        blocks = [
          {
            type: "image",
            src: heroMedia.url,
            alt: "Article image",
            ...(heroMedia.mediaType === "video" ||
            isVideoMediaUrl(heroMedia.url)
              ? { mediaType: "video" as const }
              : {}),
          },
          ...blocks,
        ];
      }
    }

    return { blocks, wordCount, fetchedAt: Date.now(), extractionMethod };
  } finally {
    clearTimeout(timeout);
  }
}

function assertFetchableArticleUrl(rawUrl: string): void {
  if (!isSafeRemoteHttpUrl(rawUrl) || !isReadableArticleUrl(rawUrl)) {
    throw new Error("This link cannot be read in the app.");
  }
}

/**
 * Determines whether plain-text JSON-LD `articleBody` should replace HTML DOM
 * extraction. Rich semantic HTML ALWAYS wins once it clears the valid article
 * threshold unless HTML appears severely truncated by a paywall stub while
 * JSON-LD carries substantially more text.
 */
export function shouldPreferJsonLdFallback(
  htmlWordCount: number,
  jsonLdWordCount: number
): boolean {
  if (jsonLdWordCount <= 0) {
    return false;
  }
  if (htmlWordCount < MIN_ARTICLE_WORDS) {
    return jsonLdWordCount > htmlWordCount;
  }
  return (
    jsonLdWordCount > htmlWordCount * 2.5 &&
    jsonLdWordCount - htmlWordCount >= 250
  );
}

function findBalancedClosingTag(
  html: string,
  tagName: string,
  openIndex: number,
  innerStart: number
): { innerEnd: number; endIndex: number } | null {
  const tagPattern = new RegExp(`<(\\/?)(${tagName})(?=\\s|>|\\/)[^>]*>`, "gi");
  tagPattern.lastIndex = openIndex;
  let depth = 0;
  let m: RegExpExecArray | null;
  while ((m = tagPattern.exec(html))) {
    const isClosing = m[1] === "/";
    const selfClosing = !isClosing && m[0].trimEnd().endsWith("/>");
    if (selfClosing) {
      continue;
    }
    if (isClosing) {
      depth -= 1;
      if (depth === 0) {
        return { innerEnd: m.index, endIndex: tagPattern.lastIndex };
      }
    } else {
      depth += 1;
    }
  }
  return { innerEnd: html.length, endIndex: html.length };
}

function buildImageBlockFromAttrs(
  attributes: string,
  baseUrl: string,
  seenImages: Set<string>,
  caption?: string,
  captionHtml?: string
): ArticleBlock | null {
  const declaredWidth = Number.parseInt(
    readAttribute(attributes, "width") ?? "",
    10
  );
  const declaredHeight = Number.parseInt(
    readAttribute(attributes, "height") ?? "",
    10
  );
  if (
    (Number.isFinite(declaredWidth) && declaredWidth > 0 && declaredWidth < 120) ||
    (Number.isFinite(declaredHeight) && declaredHeight > 0 && declaredHeight < 120)
  ) {
    return null;
  }
  const src = pickPreferredImageSource(attributes);
  const safeSrc = src ? safeImageUrl(src, baseUrl) : null;
  if (!safeSrc || seenImages.has(safeSrc)) {
    return null;
  }
  const alt = normalizeText(
    decodeEntities(readAttribute(attributes, "alt") ?? "Article image")
  );
  if (
    /\b(whatsapp|facebook|twitter|instagram|linkedin|pinterest|reddit|telegram|share|icon|logo)\b/i.test(
      `${alt} ${safeSrc}`
    )
  ) {
    return null;
  }
  seenImages.add(safeSrc);
  return {
    type: "image",
    src: safeSrc,
    alt,
    ...(caption ? { caption } : {}),
    ...(captionHtml ? { captionHtml } : {}),
    ...(isVideoMediaUrl(safeSrc) ? { mediaType: "video" as const } : {}),
  };
}

function buildVideoBlockFromTag(
  attributes: string,
  inner: string,
  baseUrl: string,
  seenImages: Set<string>,
  caption?: string,
  captionHtml?: string
): ArticleBlock | null {
  const sourceTag = inner.match(/<source(?=\s|>)([^>]*)>/i)?.[1] ?? "";
  const videoSrc =
    readAttribute(attributes, "src") ??
    readAttribute(attributes, "data-src") ??
    readAttribute(sourceTag, "src") ??
    readAttribute(sourceTag, "data-src");
  const safeSrc = videoSrc ? safeImageUrl(videoSrc, baseUrl) : null;
  if (!safeSrc || seenImages.has(safeSrc)) {
    return null;
  }
  const posterAttr =
    readAttribute(attributes, "poster") ??
    readAttribute(attributes, "data-poster");
  const safePoster = posterAttr ? safeImageUrl(posterAttr, baseUrl) : null;
  const alt = normalizeText(
    decodeEntities(
      readAttribute(attributes, "aria-label") ??
        readAttribute(attributes, "title") ??
        "Article image"
    )
  );
  seenImages.add(safeSrc);
  return {
    type: "image",
    src: safeSrc,
    alt,
    mediaType: "video",
    ...(caption ? { caption } : {}),
    ...(captionHtml ? { captionHtml } : {}),
    ...(safePoster ? { poster: safePoster } : {}),
  };
}

type AnnotatedBlock = {
  block: ArticleBlock;
  isPureLinkCard: boolean;
  isRecircHeading: boolean;
  isLinkCardList: boolean;
  linkCardCount: number;
  unlinkedWords: number;
  isSubstantialProse: boolean;
};

function isPureLinkCardMetrics(textLen: number, linkedLen: number, linkCount: number): boolean {
  if (linkCount <= 0 || textLen <= 0 || textLen >= 240) {
    return false;
  }
  return linkedLen / textLen >= 0.85;
}

/**
 * Layer 2 (flat stream) + Layer 3 (structural link-card cluster pruning).
 * Removes heading-anchored mid-article/tail recirculation sections and
 * unlabeled repeating `[image + pure link card]` feeds without harming single
 * inline-linked paragraphs or legitimate listicles (`<h2>` + `<img>` + prose).
 */
function pruneAnnotatedBlocks(items: AnnotatedBlock[]): ArticleBlock[] {
  // --- Layer 2b: Heading-anchored mid-article & tail pruning on flat streams ---
  const afterHeadingPrune: AnnotatedBlock[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const cur = items[i]!;
    if (!cur.isRecircHeading) {
      afterHeadingPrune.push(cur);
      continue;
    }
    // Check if any substantial unlinked prose paragraph follows this heading.
    const hasFollowingProse = items
      .slice(i + 1)
      .some((entry) => entry.isSubstantialProse);
    if (!hasFollowingProse) {
      // End-of-article recirculation section: truncate to the end.
      break;
    }
    // Mid-article flat recirculation section: skip heading and any immediately
    // following run of link cards / card lists / thumbnails / dividers.
    let j = i + 1;
    let skippedCards = 0;
    while (j < items.length) {
      const next = items[j]!;
      if (
        next.isPureLinkCard ||
        next.isLinkCardList ||
        next.isRecircHeading ||
        next.block.type === "hr"
      ) {
        if (next.isPureLinkCard || next.isLinkCardList) {
          skippedCards += Math.max(1, next.linkCardCount);
        }
        j += 1;
        continue;
      }
      if (next.block.type === "image") {
        // Only swallow an image if a link card / card list follows it in this run.
        const ahead = items[j + 1];
        if (ahead && (ahead.isPureLinkCard || ahead.isLinkCardList || ahead.block.type === "image")) {
          j += 1;
          continue;
        }
      }
      break;
    }
    if (skippedCards > 0) {
      i = j - 1;
      continue;
    }
    // Drop lone recirculation label even if nothing card-like followed.
    // (Wait: avoid dropping headings like "Read more" if the next block is just a normal paragraph?
    // If it strictly matched RECIRC_HEADING_PATTERN, dropping the stray label keeps reading clean.)
  }

  // --- Layer 3a: Trailing unlabeled link-card feed truncation ---
  let end = afterHeadingPrune.length;
  while (end > 0 && afterHeadingPrune[end - 1]!.block.type === "hr") {
    end -= 1;
  }
  let trailIdx = end - 1;
  let trailCardCount = 0;
  let trailHasLinkCardList = false;
  while (trailIdx >= 0) {
    const entry = afterHeadingPrune[trailIdx]!;
    if (entry.isPureLinkCard) {
      trailCardCount += 1;
      trailIdx -= 1;
      continue;
    }
    if (entry.isLinkCardList) {
      trailCardCount += Math.max(2, entry.linkCardCount);
      trailHasLinkCardList = true;
      trailIdx -= 1;
      continue;
    }
    if (entry.block.type === "hr") {
      trailIdx -= 1;
      continue;
    }
    if (entry.block.type === "image" && trailCardCount > 0) {
      trailIdx -= 1;
      continue;
    }
    break;
  }
  const trimmedTail =
    trailCardCount >= 2 || trailHasLinkCardList
      ? afterHeadingPrune.slice(0, trailIdx + 1)
      : afterHeadingPrune;

  // --- Layer 3b: Mid-article link-card cluster & link-card list pruning ---
  const finalBlocks: ArticleBlock[] = [];
  for (let i = 0; i < trimmedTail.length; i += 1) {
    const cur = trimmedTail[i]!;
    if (cur.isLinkCardList) {
      continue;
    }
    if (
      cur.isPureLinkCard ||
      (cur.block.type === "image" &&
        i + 1 < trimmedTail.length &&
        (trimmedTail[i + 1]!.isPureLinkCard || trimmedTail[i + 1]!.isLinkCardList))
    ) {
      let j = i;
      let cardCount = 0;
      let hasCardList = false;
      while (j < trimmedTail.length) {
        const entry = trimmedTail[j]!;
        if (entry.isPureLinkCard) {
          cardCount += 1;
          j += 1;
          continue;
        }
        if (entry.isLinkCardList) {
          cardCount += Math.max(2, entry.linkCardCount);
          hasCardList = true;
          j += 1;
          continue;
        }
        if (entry.block.type === "image") {
          // Consume thumbnail only if another link card follows (or it's paired inside the run).
          const ahead = trimmedTail[j + 1];
          if (ahead && (ahead.isPureLinkCard || ahead.isLinkCardList)) {
            j += 1;
            continue;
          }
          break;
        }
        break;
      }
      if (cardCount >= 2 || hasCardList) {
        i = j - 1;
        continue;
      }
    }
    finalBlocks.push(cur.block);
  }

  // Drop leading/trailing <hr> dividers.
  while (finalBlocks.length > 0 && finalBlocks[0]!.type === "hr") {
    finalBlocks.shift();
  }
  while (finalBlocks.length > 0 && finalBlocks[finalBlocks.length - 1]!.type === "hr") {
    finalBlocks.pop();
  }
  return finalBlocks;
}

/**
 * Extracts structured semantic blocks from HTML while running 3-layer
 * recirculation/boilerplate pruning and keeping safe inline formatting
 * (`<strong>`, `<em>`, nested bold-italic, `<a>`, `<code>`, etc.),
 * heading levels (`h2`–`h4`), `<blockquote>`, `<ul>`/`<ol>`/`<li>`, `<pre>`,
 * `<figcaption>` attached to `<figure>` media, and `<hr>`.
 * Exported for deterministic unit testing.
 */
function extractOuterRootExcludingChrome(
  html: string,
  targetTag: "article" | "main"
): string | null {
  const chromeSpans: [number, number][] = [];
  const chromePattern = /<(aside|nav|header)(?=\s|>)[^>]*>/gi;
  let chromeMatch: RegExpExecArray | null;
  while ((chromeMatch = chromePattern.exec(html))) {
    const cTag = (chromeMatch[1] ?? "").toLowerCase();
    const bounds = findBalancedClosingTag(
      html,
      cTag,
      chromeMatch.index,
      chromePattern.lastIndex
    );
    if (bounds) {
      chromeSpans.push([chromeMatch.index, bounds.endIndex]);
      chromePattern.lastIndex = bounds.endIndex;
    }
  }
  const isInsideChrome = (idx: number) =>
    chromeSpans.some(([start, end]) => idx >= start && idx < end);

  const openPattern = new RegExp(`<${targetTag}(?=\\s|>)[^>]*>`, "gi");
  let openMatch: RegExpExecArray | null;
  while ((openMatch = openPattern.exec(html))) {
    if (isInsideChrome(openMatch.index)) {
      continue;
    }
    const bounds = findBalancedClosingTag(
      html,
      targetTag,
      openMatch.index,
      openPattern.lastIndex
    );
    if (bounds) {
      return html.slice(openPattern.lastIndex, bounds.innerEnd);
    }
  }
  return null;
}

export function extractRichBlocksFromHtml(
  html: string,
  baseUrl: string
): ArticleBlock[] {
  // Isolate the outer article root BEFORE attribute pruning so root classes
  // never trigger false positives and word-count ratios reflect article body only.
  // Exclude <aside>, <nav>, and <header> chrome so sidebar teasers cannot win
  // over the primary <main>/<article> body.
  const withoutComments = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(script|style|iframe|object|embed|noscript|form|button|svg|canvas)(?=\s|>)[\s\S]*?<\/\1\s*>/gi,
      " "
    );
  const rootInner =
    extractOuterRootExcludingChrome(withoutComments, "article") ??
    extractOuterRootExcludingChrome(withoutComments, "main") ??
    extractOuterTagHtml(withoutComments, "article") ??
    extractOuterTagHtml(withoutComments, "main") ??
    withoutComments;

  // Layer 0: Strip duplicate carousel/gallery thumbnail navigation strips BEFORE flattening.
  const withoutThumbs = stripGalleryThumbnailStrips(rootInner);
  // Layer 1: Pre-sanitize container/attribute pruning (BEFORE stripping class/id/data-*).
  const layer1 = stripRecirculationContainers(withoutThumbs);
  // Layer 2a: Heading-anchored wrapper pruning.
  const layer2 = stripHeadingAnchoredRecirculation(layer1);
  // Preserve inline style attributes for bold/italic <span> promotion.
  const cleaned = stripArticleNoisePreservingInlineStyles(layer2);

  const seenImages = new Set<string>();
  const annotated = extractRichBlocksFromContainer(cleaned, baseUrl, seenImages, 0);

  // Layer 2b + Layer 3: Flat-stream heading pruning & link-card cluster pruning.
  const pruned = deduplicateImageBlocks(pruneAnnotatedBlocks(annotated));

  return pruned.slice(0, 400);
}

function extractRichBlocksFromContainer(
  article: string,
  baseUrl: string,
  seenImages: Set<string>,
  depth: number
): AnnotatedBlock[] {
  if (depth > 4) {
    return [];
  }
  const blocks: AnnotatedBlock[] = [];
  const topPattern =
    /<(figure|blockquote|ul|ol|pre|h[1-6]|p|img|video|hr)(?=\s|>|\/)([^>]*)>/gi;

  const pushInlineBlock = (
    type: "heading" | "paragraph" | "quote",
    innerHtml: string,
    baseTag?: string
  ) => {
    const safeHtml = sanitizeInlineSemanticHtml(innerHtml, baseUrl);
    const text = extractPlainTextFromHtml(safeHtml);
    if (!text) {
      return;
    }
    const metrics = measureHtmlLinkMetrics(safeHtml);
    const isRecircHeading =
      (type === "heading" || (type === "paragraph" && text.length < 60 && metrics.linkCount === 0)) &&
      isRecirculationHeadingText(text);
    const isPureLinkCard = isPureLinkCardMetrics(
      metrics.totalTextLen || text.length,
      metrics.linkedTextLen,
      metrics.linkCount
    );

    if (type === "heading") {
      if (isRecircHeading) {
        blocks.push({
          block: { type: "heading", text, level: 3 },
          isPureLinkCard: false,
          isRecircHeading: true,
          isLinkCardList: false,
          linkCardCount: 0,
          unlinkedWords: 0,
          isSubstantialProse: false,
        });
        return;
      }
      const levelNum = Number.parseInt(baseTag?.slice(1) ?? "2", 10);
      if (levelNum >= 5 && !isPureLinkCard) {
        return;
      }
      const level: 2 | 3 | 4 =
        levelNum <= 2 ? 2 : levelNum === 3 ? 3 : 4;
      blocks.push({
        block: {
          type: "heading",
          text,
          level,
          ...(hasRichInlineFormatting(safeHtml) ? { html: safeHtml } : {}),
        },
        isPureLinkCard,
        isRecircHeading: false,
        isLinkCardList: false,
        linkCardCount: isPureLinkCard ? 1 : 0,
        unlinkedWords: metrics.unlinkedWords,
        isSubstantialProse: false,
      });
      return;
    }

    if (isRecircHeading) {
      blocks.push({
        block: { type: "heading", text, level: 3 },
        isPureLinkCard: false,
        isRecircHeading: true,
        isLinkCardList: false,
        linkCardCount: 0,
        unlinkedWords: 0,
        isSubstantialProse: false,
      });
      return;
    }

    const isRichShort =
      text.length >= 8 &&
      hasRichInlineFormatting(safeHtml) &&
      !isShortBoilerplateText(text);
    if (text.length < 40 && !isRichShort && !isPureLinkCard) {
      return;
    }
    blocks.push({
      block: {
        type,
        text,
        ...(hasRichInlineFormatting(safeHtml) || /<br\s*\/?>/i.test(safeHtml)
          ? { html: safeHtml }
          : {}),
      },
      isPureLinkCard,
      isRecircHeading: false,
      isLinkCardList: false,
      linkCardCount: isPureLinkCard ? 1 : 0,
      unlinkedWords: metrics.unlinkedWords,
      isSubstantialProse: !isPureLinkCard && metrics.unlinkedWords >= 12,
    });
  };

  let match: RegExpExecArray | null;
  while ((match = topPattern.exec(article))) {
    const tag = (match[1] ?? "").toLowerCase();
    const attrs = match[2] ?? "";
    const openIndex = match.index;
    const innerStart = topPattern.lastIndex;

    if (tag === "hr") {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.block.type !== "hr") {
        blocks.push({
          block: { type: "hr" },
          isPureLinkCard: false,
          isRecircHeading: false,
          isLinkCardList: false,
          linkCardCount: 0,
          unlinkedWords: 0,
          isSubstantialProse: false,
        });
      }
      continue;
    }

    if (tag === "img") {
      const imgBlock = buildImageBlockFromAttrs(attrs, baseUrl, seenImages);
      if (imgBlock) {
        blocks.push({
          block: imgBlock,
          isPureLinkCard: false,
          isRecircHeading: false,
          isLinkCardList: false,
          linkCardCount: 0,
          unlinkedWords: 0,
          isSubstantialProse: false,
        });
      }
      continue;
    }

    const bounds = findBalancedClosingTag(article, tag, openIndex, innerStart);
    if (!bounds) {
      continue;
    }
    const inner = article.slice(innerStart, bounds.innerEnd);
    topPattern.lastIndex = bounds.endIndex;

    if (tag === "video") {
      const videoBlock = buildVideoBlockFromTag(
        attrs,
        inner,
        baseUrl,
        seenImages
      );
      if (videoBlock) {
        blocks.push({
          block: videoBlock,
          isPureLinkCard: false,
          isRecircHeading: false,
          isLinkCardList: false,
          linkCardCount: 0,
          unlinkedWords: 0,
          isSubstantialProse: false,
        });
      }
      continue;
    }

    if (tag === "figure") {
      const capMatch = inner.match(
        /<figcaption(?=\s|>)[^>]*>([\s\S]*?)<\/figcaption\s*>/i
      );
      const captionHtmlRaw = capMatch?.[1] ?? "";
      const captionHtmlSanitized = captionHtmlRaw
        ? sanitizeInlineSemanticHtml(captionHtmlRaw, baseUrl)
        : "";
      const captionText = captionHtmlSanitized
        ? extractPlainTextFromHtml(captionHtmlSanitized)
        : "";
      const capMetrics = captionHtmlSanitized
        ? measureHtmlLinkMetrics(captionHtmlSanitized)
        : { totalTextLen: 0, linkedTextLen: 0, unlinkedWords: 0, linkCount: 0 };
      const captionLooksLikePhotoCredit =
        capMetrics.linkCount === 1 &&
        /(?:^|\b)(?:photo|image|credit|courtesy|illustration|source|via|getty|reuters|afp|shutterstock|unsplash|pexels|ap\b)\b/i.test(
          captionText
        );
      const captionLooksLikeRecirc =
        /(?:read\s+more|related|see\s+also|more\s+from|sign\s+up|subscribe|up\s+next)/i.test(
          captionText
        );
      const captionIsPureLinkCard =
        isPureLinkCardMetrics(
          capMetrics.totalTextLen,
          capMetrics.linkedTextLen,
          capMetrics.linkCount
        ) &&
        !captionLooksLikePhotoCredit &&
        (capMetrics.linkCount >= 2 ||
          captionLooksLikeRecirc ||
          captionText.length > 60);
      const hasCaptionRich =
        Boolean(captionHtmlSanitized) &&
        hasRichInlineFormatting(captionHtmlSanitized);

      const finalCaption = captionIsPureLinkCard ? undefined : (captionText || undefined);
      const finalCaptionHtml = captionIsPureLinkCard
        ? undefined
        : (hasCaptionRich ? captionHtmlSanitized : undefined);

      const videoMatch = inner.match(
        /<video(?=\s|>)([^>]*)>([\s\S]*?)<\/video\s*>/i
      );
      if (videoMatch) {
        const videoBlock = buildVideoBlockFromTag(
          videoMatch[1] ?? "",
          videoMatch[2] ?? "",
          baseUrl,
          seenImages,
          finalCaption,
          finalCaptionHtml
        );
        if (videoBlock) {
          blocks.push({
            block: videoBlock,
            isPureLinkCard: false,
            isRecircHeading: false,
            isLinkCardList: false,
            linkCardCount: 0,
            unlinkedWords: 0,
            isSubstantialProse: false,
          });
          if (captionIsPureLinkCard) {
            pushInlineBlock("paragraph", captionHtmlRaw);
          }
          continue;
        }
      }

      const imgMatch = inner.match(/<img(?=\s|>)([^>]*)>/i);
      if (imgMatch) {
        const imgBlock = buildImageBlockFromAttrs(
          imgMatch[1] ?? "",
          baseUrl,
          seenImages,
          finalCaption,
          finalCaptionHtml
        );
        if (imgBlock) {
          blocks.push({
            block: imgBlock,
            isPureLinkCard: false,
            isRecircHeading: false,
            isLinkCardList: false,
            linkCardCount: 0,
            unlinkedWords: 0,
            isSubstantialProse: false,
          });
          if (captionIsPureLinkCard) {
            pushInlineBlock("paragraph", captionHtmlRaw);
          }
          continue;
        }
      }

      // Non-media figure (e.g. pull quote wrapped in <figure><blockquote>).
      const figQuote = inner.match(
        /<blockquote(?=\s|>)[^>]*>([\s\S]*?)<\/blockquote\s*>/i
      );
      if (figQuote?.[1]) {
        pushInlineBlock("quote", figQuote[1]);
      }
      continue;
    }

    if (tag === "blockquote") {
      // Preserve paragraph breaks inside multi-paragraph blockquotes.
      const normalizedInner = inner
        .replace(/<\/p\s*>\s*<p(?=\s|>)[^>]*>/gi, "<br /><br />")
        .replace(/<\/?(?:p|div)(?=\s|>)[^>]*>/gi, "");
      pushInlineBlock("quote", normalizedInner);
      continue;
    }

    if (tag === "ul" || tag === "ol") {
      // Layout/content lists (e.g. PMC movie/ranked lists where <li> wraps an
      // <article>, <figure>, <img>, <video>, or heading) must preserve BOTH
      // bare lead-in text inside each <li> AND its rich nested blocks across
      // every sibling <li> instead of discarding bare text or later items.
      if (/<(?:article|figure|img|video|h[1-6]|blockquote)\b/i.test(inner)) {
        const richLiPattern = /<li(?=\s|>)[^>]*>/gi;
        let richLiMatch: RegExpExecArray | null;
        let sawAnyLi = false;
        while ((richLiMatch = richLiPattern.exec(inner))) {
          const liBounds = findBalancedClosingTag(
            inner,
            "li",
            richLiMatch.index,
            richLiPattern.lastIndex
          );
          if (!liBounds) {
            continue;
          }
          sawAnyLi = true;
          const liInner = inner.slice(richLiPattern.lastIndex, liBounds.innerEnd);
          richLiPattern.lastIndex = liBounds.endIndex;
          const childBlocks = extractRichBlocksFromContainer(
            liInner,
            baseUrl,
            seenImages,
            depth + 1
          );
          // Strip recognized nested rich tags to capture any bare <li> prose.
          const leftover = liInner
            .replace(
              /<(figure|blockquote|ul|ol|pre|h[1-6]|p|video|article)(?=\s|>)[\s\S]*?<\/\1\s*>/gi,
              " "
            )
            .replace(/<img(?=\s|>)[^>]*>/gi, " ")
            .replace(/<hr(?=\s|>)[^>]*>/gi, " ");
          const leftoverText = extractPlainTextFromHtml(
            sanitizeInlineSemanticHtml(leftover, baseUrl)
          );
          if (leftoverText) {
            pushInlineBlock("paragraph", leftover);
          }
          blocks.push(...childBlocks);
        }
        if (!sawAnyLi) {
          blocks.push(
            ...extractRichBlocksFromContainer(inner, baseUrl, seenImages, depth + 1)
          );
        }
        continue;
      }
      const items: ArticleListItem[] = [];
      let pureLinkItems = 0;
      let totalUnlinkedWords = 0;
      const liPattern = /<li(?=\s|>)[^>]*>([\s\S]*?)<\/li\s*>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liPattern.exec(inner))) {
        const itemHtml = sanitizeInlineSemanticHtml(liMatch[1] ?? "", baseUrl);
        const itemText = extractPlainTextFromHtml(itemHtml);
        if (!itemText) {
          continue;
        }
        const m = measureHtmlLinkMetrics(itemHtml);
        if (isPureLinkCardMetrics(m.totalTextLen || itemText.length, m.linkedTextLen, m.linkCount)) {
          pureLinkItems += 1;
        }
        totalUnlinkedWords += m.unlinkedWords;
        items.push({
          text: itemText,
          ...(hasRichInlineFormatting(itemHtml) ? { html: itemHtml } : {}),
        });
      }
      if (items.length > 0) {
        const joinedText = items.map((item) => item.text).join("\n");
        const prevEntry = blocks[blocks.length - 1];
        const hasRecircContext =
          Boolean(prevEntry?.isRecircHeading) ||
          /(?:^|[^a-z0-9])(?:related|recirc|recommended|read[-_]?more|up[-_]?next|more[-_]?stories|trending)(?:$|[^a-z0-9])/i.test(
            attrs
          );
        // Require surrounding recirculation context so ordinary 2-item linked
        // resource lists are never discarded as link-card feeds.
        const isLinkCardList =
          hasRecircContext &&
          items.length >= 2 &&
          pureLinkItems / items.length >= 0.8;
        if (items.length >= 2 || joinedText.length >= 20) {
          blocks.push({
            block: {
              type: "list",
              ordered: tag === "ol",
              items,
              text: joinedText,
            },
            isPureLinkCard: false,
            isRecircHeading: false,
            isLinkCardList,
            linkCardCount: isLinkCardList ? pureLinkItems : 0,
            unlinkedWords: totalUnlinkedWords,
            isSubstantialProse: !isLinkCardList && totalUnlinkedWords >= 12,
          });
        }
      }
      continue;
    }

    if (tag === "pre") {
      const codeText = decodeEntities(
        inner
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<[^>]*>/g, "")
      )
        .replace(/^\n+|\n+$/g, "")
        .trimEnd();
      if (codeText.trim().length > 0) {
        blocks.push({
          block: { type: "code", text: codeText },
          isPureLinkCard: false,
          isRecircHeading: false,
          isLinkCardList: false,
          linkCardCount: 0,
          unlinkedWords: codeText.trim().split(/\s+/).length,
          isSubstantialProse: true,
        });
      }
      continue;
    }

    if (tag.startsWith("h")) {
      pushInlineBlock("heading", inner, tag);
      continue;
    }

    // <p> — may occasionally contain an inline hero/body <img> without <figure>.
    const inlineImgPattern = /<img(?=\s|>)([^>]*)>/gi;
    let inlineImgMatch: RegExpExecArray | null;
    while ((inlineImgMatch = inlineImgPattern.exec(inner))) {
      const imgBlock = buildImageBlockFromAttrs(
        inlineImgMatch[1] ?? "",
        baseUrl,
        seenImages
      );
      if (imgBlock) {
        blocks.push({
          block: imgBlock,
          isPureLinkCard: false,
          isRecircHeading: false,
          isLinkCardList: false,
          linkCardCount: 0,
          unlinkedWords: 0,
          isSubstantialProse: false,
        });
      }
    }
    pushInlineBlock("paragraph", inner);
  }

  return blocks;
}

function extractBlocks(html: string, baseUrl: string): ArticleBlock[] {
  return extractRichBlocksFromHtml(html, baseUrl);
}

function extractHeroMediaMeta(
  html: string,
  baseUrl: string
): { url: string; mediaType?: "video" } | null {
  const candidates: { pattern: RegExp; mediaType?: "video" }[] = [
    {
      pattern:
        /<meta[^>]*property=["']og:video:secure_url["'][^>]*content=["']([^"']+)["']/i,
      mediaType: "video",
    },
    {
      pattern:
        /<meta[^>]*property=["']og:video["'][^>]*content=["']([^"']+)["']/i,
      mediaType: "video",
    },
    {
      pattern:
        /<meta[^>]*property=["']og:image:secure_url["'][^>]*content=["']([^"']+)["']/i,
    },
    {
      pattern:
        /<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i,
    },
    {
      pattern:
        /<meta[^>]*name=["']twitter:image["'][^>]*content=["']([^"']+)["']/i,
    },
  ];
  for (const candidate of candidates) {
    const raw = html.match(candidate.pattern)?.[1];
    if (raw) {
      const safe = safeImageUrl(raw, baseUrl);
      if (safe) {
        return candidate.mediaType
          ? { url: safe, mediaType: candidate.mediaType }
          : { url: safe };
      }
    }
  }
  return null;
}

function readAttribute(attributes: string, name: string): string | null {
  const match = attributes.match(
    new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")
  );
  return match?.[2] ?? match?.[3] ?? match?.[4] ?? null;
}

function safeImageUrl(source: string, baseUrl: string): string | null {
  const resolved = resolveUrlAgainstBase(decodeEntities(source), baseUrl);
  if (!resolved || !isSafeRemoteHttpUrl(resolved)) {
    return null;
  }
  return resolved;
}

function stripTags(value: string): string {
  return value.replace(/<[^>]*>/g, " ");
}

function normalizeText(value: string): string {
  return cleanExtractedText(value);
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code: string) =>
      safeCodePoint(Number.parseInt(code, 10))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      safeCodePoint(Number.parseInt(code, 16))
    );
}

function safeCodePoint(code: number): string {
  if (
    !Number.isInteger(code) ||
    code < 0 ||
    code > 0x10ffff ||
    (code >= 0xd800 && code <= 0xdfff)
  ) {
    return "\uFFFD";
  }

  try {
    return String.fromCodePoint(code);
  } catch {
    return "\uFFFD";
  }
}

async function cacheArticleImages(
  blocks: ArticleBlock[]
): Promise<ArticleBlock[]> {
  const images = blocks
    .filter(
      (block): block is Extract<ArticleBlock, { type: "image" }> =>
        block.type === "image" &&
        block.mediaType !== "video" &&
        !isVideoMediaUrl(block.src) &&
        (block.localSrc === undefined ||
          resolvePreviewImageUri(block.localSrc) === null)
    )
    .slice(0, MAX_ARTICLE_IMAGES);
  if (images.length === 0) {
    return blocks;
  }

  const localized = new Map<string, string>();
  await runWithConcurrency(images, 3, async (block) => {
    const localSrc = await cacheArticleImage(block.src);
    if (localSrc) {
      localized.set(block.src, localSrc);
    }
  });
  if (localized.size === 0) {
    return blocks;
  }
  return blocks.map((block) =>
    block.type === "image"
      ? { ...block, localSrc: localized.get(block.src) ?? block.localSrc }
      : block
  );
}

async function cacheArticleImagesForBookmark(
  bookmarkId: string,
  article: CachedArticle
): Promise<void> {
  // Re-read privacy at the point of use: the bookmark may have been moved into
  // the vault while the article was downloading.
  const privacy = await getBookmarkPrivacy(bookmarkId).catch(
    () => "unavailable" as const
  );
  if (privacy !== "public") {
    return;
  }
  const releasePublication = beginArticleImagePublication();
  try {
    const blocks = await cacheArticleImages(article.blocks);
    if (blocks === article.blocks) {
      return;
    }
    const latestPrivacy = await getBookmarkPrivacy(bookmarkId).catch(
      () => "unavailable" as const
    );
    if (latestPrivacy !== "public") {
      return;
    }
    await saveArticle(bookmarkId, { ...article, blocks });
  } finally {
    releasePublication();
  }
}

async function hydrateCachedArticleImages(
  bookmarkId: string,
  article: CachedArticle
): Promise<void> {
  await cacheArticleImagesForBookmark(bookmarkId, article).catch(() => {
    // Cached text remains readable if image hydration cannot complete.
  });
}

function isArticleBlock(value: unknown): value is ArticleBlock {
  if (
    typeof value !== "object" ||
    value === null ||
    !("type" in value)
  ) {
    return false;
  }

  if (value.type === "hr") {
    return true;
  }

  if (value.type === "image") {
    return (
      "src" in value &&
      "alt" in value &&
      typeof value.src === "string" &&
      typeof value.alt === "string"
    );
  }

  if (value.type === "list") {
    return (
      "text" in value &&
      typeof value.text === "string" &&
      "items" in value &&
      Array.isArray(value.items)
    );
  }

  if (value.type === "code") {
    return "text" in value && typeof value.text === "string";
  }

  return (
    (value.type === "heading" ||
      value.type === "paragraph" ||
      value.type === "quote") &&
    "text" in value &&
    typeof value.text === "string"
  );
}
