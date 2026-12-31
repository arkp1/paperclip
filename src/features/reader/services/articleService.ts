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
  extractNyTimesPreloadedBlocks,
  isAccessCheckBoilerplate,
  isBotChallengeHtml,
  isNyTimesHost,
  isShortlinkHost,
  shouldRejectRootLandingPage,
  stripHiddenElements,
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

export type ArticleBlock =
  | {
      type: "heading" | "paragraph" | "quote";
      text: string;
      sourceKey?: string;
      /** UTF-16 start offset within the unpaginated original block text. */
      sourceOffset?: number;
    }
  | {
      type: "image";
      src: string;
      alt: string;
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
const ARTICLE_CACHE_VERSION = 4;
const MAX_ARTICLE_IMAGES = 20;
const MAX_HTML_CHARACTERS = 1_500_000;
const MAX_HTML_BYTES = 3_000_000;
const REQUEST_TIMEOUT_MS = 10_000;
export const MIN_ARTICLE_WORDS = 120;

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
  return `${block.type}:${block.text.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
}

function computeStableKeys(blocks: ArticleBlock[]): string[] {
  const occurrences = new Map<string, number>();
  return blocks.map((block) => {
    const identity =
      block.type === "image"
        ? `image:${block.src}:${block.alt}`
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
    if (block.type === "image") return;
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
    if (block.type === "image") return;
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
      (block.type === "image"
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
  return stripHiddenElements(
    rawHtml
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(
        /<(script|style|iframe|object|embed|noscript|nav|header|footer|aside|form|svg|button)(?=\s|>)[\s\S]*?<\/\1\s*>/gi,
        " "
      )
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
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
      block.type === "image"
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
          block.type === "image"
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

    if (wordCount < MIN_ARTICLE_WORDS) {
      const jsonLd = extractJsonLdArticle(html, finalUrl);
      if (jsonLd && jsonLd.wordCount > wordCount) {
        blocks = jsonLd.blocks;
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

function extractBlocks(html: string, baseUrl: string): ArticleBlock[] {
  const cleaned = stripHiddenElements(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(
        /<(script|style|nav|header|footer|aside|form|svg|noscript)(?=\s|>)[\s\S]*?<\/\1\s*>/gi,
        " "
      )
  );

  const article =
    cleaned.match(/<article[^>]*>([\s\S]*?)<\/article>/i)?.[1] ??
    cleaned.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] ??
    cleaned;

  const entries: { index: number; block: ArticleBlock }[] = [];
  const blockPattern =
    /<(h[1-4]|p|li|blockquote)(?=\s|>)[^>]*>([\s\S]*?)<\/\1\s*>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockPattern.exec(article))) {
    const tag = (match[1] ?? "").toLowerCase();
    const text = normalizeText(decodeEntities(stripTags(match[2] ?? "")));
    if (!text) {
      continue;
    }

    const isHeading = tag.startsWith("h");
    if (!isHeading && text.length < 40) {
      continue;
    }

    entries.push({
      index: match.index,
      block: {
        type: isHeading ? "heading" : tag === "blockquote" ? "quote" : "paragraph",
        text,
      },
    });
  }

  const imagePattern = /<img(?=\s|>)([^>]*)>/gi;
  const seenImages = new Set<string>();
  while ((match = imagePattern.exec(article))) {
    const attributes = match[1] ?? "";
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
      continue;
    }

    const src =
      readAttribute(attributes, "src") ??
      readAttribute(attributes, "data-src") ??
      readAttribute(attributes, "data-original") ??
      readAttribute(attributes, "srcset")?.split(",")[0]?.trim().split(" ")[0];
    const safeSrc = src ? safeImageUrl(src, baseUrl) : null;
    if (!safeSrc || seenImages.has(safeSrc)) {
      continue;
    }
    const alt = normalizeText(
      decodeEntities(readAttribute(attributes, "alt") ?? "Article image")
    );
    if (
      /\b(whatsapp|facebook|twitter|instagram|linkedin|pinterest|reddit|telegram|share|icon|logo)\b/i.test(
        `${alt} ${safeSrc}`
      )
    ) {
      continue;
    }
    seenImages.add(safeSrc);
    entries.push({
      index: match.index,
      block: {
        type: "image",
        src: safeSrc,
        alt,
        ...(isVideoMediaUrl(safeSrc) ? { mediaType: "video" as const } : {}),
      },
    });
  }

  // Preserve ambient / looping hero and inline cinemagraph <video> elements.
  const videoPattern = /<video(?=\s|>)([^>]*)>([\s\S]*?)<\/video>/gi;
  while ((match = videoPattern.exec(article))) {
    const attributes = match[1] ?? "";
    const inner = match[2] ?? "";
    const sourceTag = inner.match(/<source(?=\s|>)([^>]*)>/i)?.[1] ?? "";
    const videoSrc =
      readAttribute(attributes, "src") ??
      readAttribute(attributes, "data-src") ??
      readAttribute(sourceTag, "src") ??
      readAttribute(sourceTag, "data-src");
    const safeSrc = videoSrc ? safeImageUrl(videoSrc, baseUrl) : null;
    if (!safeSrc || seenImages.has(safeSrc)) {
      continue;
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
    entries.push({
      index: match.index,
      block: {
        type: "image",
        src: safeSrc,
        alt,
        mediaType: "video",
        ...(safePoster ? { poster: safePoster } : {}),
      },
    });
  }

  return entries
    .sort((left, right) => left.index - right.index)
    .slice(0, 400)
    .map((entry) => entry.block);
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

  if (value.type === "image") {
    return (
      "src" in value &&
      "alt" in value &&
      typeof value.src === "string" &&
      typeof value.alt === "string"
    );
  }

  return (
    (value.type === "heading" ||
      value.type === "paragraph" ||
      value.type === "quote") &&
    "text" in value &&
    typeof value.text === "string"
  );
}
