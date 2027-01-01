/**
 * Pure HTML & text cleanup helpers for article extraction (Tier 1 & post-Tier 2).
 * Removes hidden screen-reader / decorative nodes (such as BBC's ", external"
 * spans) without removing legitimate figures or images, and collapses stray
 * space-before-punctuation artifacts left behind after removal.
 */

const HIDDEN_CLASS_TOKENS = new Set([
  "visually-hidden",
  "sr-only",
  "u-hidden-visually",
  "offscreen",
]);

const PROTECTED_MEDIA_TAGS = new Set(["figure", "img", "picture", "video"]);
const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

function parseAttrs(attrs: string): Map<string, string | true> {
  const result = new Map<string, string | true>();
  let i = 0;
  const len = attrs.length;
  while (i < len) {
    while (i < len && /\s/.test(attrs[i]!)) i += 1;
    if (i >= len) break;
    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(attrs[i]!)) i += 1;
    if (i === nameStart) {
      i += 1;
      continue;
    }
    const name = attrs.slice(nameStart, i).toLowerCase();
    while (i < len && /\s/.test(attrs[i]!)) i += 1;
    if (attrs[i] !== "=") {
      if (!result.has(name)) {
        result.set(name, true);
      }
      continue;
    }
    i += 1;
    while (i < len && /\s/.test(attrs[i]!)) i += 1;
    let value = "";
    const quote = attrs[i];
    if (quote === '"' || quote === "'") {
      i += 1;
      const valStart = i;
      while (i < len && attrs[i] !== quote) i += 1;
      value = attrs.slice(valStart, i);
      if (i < len) i += 1;
    } else {
      const valStart = i;
      while (i < len && !/[\s>]/.test(attrs[i]!)) i += 1;
      value = attrs.slice(valStart, i);
    }
    if (!result.has(name)) {
      result.set(name, value);
    }
  }
  return result;
}

function readAttr(attrs: string, name: string): string | null {
  const value = parseAttrs(attrs).get(name.toLowerCase());
  return typeof value === "string" ? value : null;
}

function hasBooleanAttr(attrs: string, name: string): boolean {
  return parseAttrs(attrs).has(name.toLowerCase());
}

function isHiddenNode(tag: string, attrs: string): boolean {
  if (PROTECTED_MEDIA_TAGS.has(tag)) {
    return false;
  }

  const classAttr = readAttr(attrs, "class");
  if (classAttr) {
    const tokens = classAttr.toLowerCase().split(/\s+/);
    for (const token of tokens) {
      if (
        HIDDEN_CLASS_TOKENS.has(token) ||
        /(?:^|[-_])visually[-_]?hidden$/i.test(token) ||
        /(?:^|[-_])sr[-_]only$/i.test(token)
      ) {
        return true;
      }
    }
  }

  const ariaHidden = readAttr(attrs, "aria-hidden");
  if (ariaHidden && ariaHidden.trim().toLowerCase() === "true") {
    return true;
  }

  if (hasBooleanAttr(attrs, "hidden")) {
    return true;
  }

  const style = readAttr(attrs, "style");
  if (style) {
    const normalizedStyle = style.toLowerCase();
    if (
      /(?:^|;)\s*display\s*:\s*none\s*(?:!important)?\s*(?:;|$)/.test(
        normalizedStyle
      ) ||
      /(?:^|;)\s*visibility\s*:\s*hidden\s*(?:!important)?\s*(?:;|$)/.test(
        normalizedStyle
      )
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Removes hidden accessibility/decorative elements using balanced tag scanning
 * so nested spans/divs inside hidden wrappers are removed completely without
 * swallowing sibling content or legitimate `<figure>` / `<img>` elements.
 */
export function stripHiddenElements(html: string): string {
  const tagPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g;
  const parts: string[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(html))) {
    const isClosing = match[1] === "/";
    if (isClosing) {
      continue;
    }
    const tag = (match[2] ?? "").toLowerCase();
    const attrs = match[3] ?? "";
    const selfClosing = attrs.trimEnd().endsWith("/") || VOID_TAGS.has(tag);

    if (!isHiddenNode(tag, attrs)) {
      continue;
    }

    if (selfClosing) {
      parts.push(html.slice(cursor, match.index));
      cursor = tagPattern.lastIndex;
      continue;
    }

    // Find the matching closing tag while tracking nesting of the same tag.
    let depth = 1;
    const innerStart = tagPattern.lastIndex;
    const nestedPattern = new RegExp(`<(/?)(${tag})\\b([^>]*)>`, "gi");
    nestedPattern.lastIndex = innerStart;
    let endIndex = -1;
    let innerEnd = innerStart;
    let nestedMatch: RegExpExecArray | null;

    while ((nestedMatch = nestedPattern.exec(html))) {
      const nestedClosing = nestedMatch[1] === "/";
      const nestedAttrs = nestedMatch[3] ?? "";
      const nestedSelfClosing =
        nestedAttrs.trimEnd().endsWith("/") || VOID_TAGS.has(tag);
      if (nestedSelfClosing) {
        continue;
      }
      if (nestedClosing) {
        depth -= 1;
        if (depth === 0) {
          innerEnd = nestedMatch.index;
          endIndex = nestedPattern.lastIndex;
          break;
        }
      } else {
        depth += 1;
      }
    }

    if (endIndex < 0) {
      continue;
    }

    const innerHtml = html.slice(innerStart, innerEnd);
    // Never drop a hidden wrapper if it contains a real figure/image inside.
    if (/<(?:img|figure|picture)\b/i.test(innerHtml)) {
      continue;
    }

    parts.push(html.slice(cursor, match.index));
    cursor = endIndex;
    tagPattern.lastIndex = endIndex;
  }

  if (cursor === 0) {
    return html;
  }
  parts.push(html.slice(cursor));
  return parts.join("");
}

/**
 * Cleans stray whitespace and punctuation spacing left after stripping inline
 * hidden spans (e.g., "wrote on X , that" -> "wrote on X, that").
 */
export function cleanExtractedText(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();
}

export function isNyTimesHost(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") {
    return false;
  }
  try {
    const host = new URL(rawUrl).hostname.trim().toLowerCase().replace(/^www\./, "");
    return host === "nytimes.com" || host.endsWith(".nytimes.com");
  } catch {
    return false;
  }
}

export function isShortlinkHost(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") {
    return false;
  }
  try {
    const host = new URL(rawUrl).hostname.trim().toLowerCase().replace(/^www\./, "");
    return host === "nyti.ms";
  } catch {
    return false;
  }
}

/**
 * Detects bot-challenge / DataDome / Cloudflare / JS-gate HTML pages so Tier 1
 * hands off cleanly to Tier 2 offscreen WebView extraction instead of treating
 * the interstitial as article content.
 */
export function isBotChallengeHtml(html: string): boolean {
  const sample = html.slice(0, 60_000);
  return (
    /\bjust a moment\b/i.test(sample) ||
    /cf-browser-verification|cf_chl_opt|challenge-platform/i.test(sample) ||
    /captcha-delivery\.com|\bdatadome\b/i.test(sample) ||
    /\bvar\s+dd\s*=\s*\{['"]rt['"]/i.test(sample) ||
    /\bpx-captcha\b|_pxCaptcha/i.test(sample) ||
    /\bg-recaptcha\b|\bhcaptcha\b/i.test(sample) ||
    /please enable js\b|please enable javascript|enable javascript to continue|javascript is required|turn on javascript/i.test(
      sample
    )
  );
}

/**
 * Filters publisher access-verification / boilerplate notices (such as
 * NYTimes's DataDome verification footer) so they are neither rendered as
 * article body text nor counted toward article word counts.
 */
export function isAccessCheckBoilerplate(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) {
    return true;
  }
  return (
    /^thank you for your patience while we verify access\b/i.test(normalized) ||
    /^you have a preview view of this article while we are checking your access\b/i.test(
      normalized
    ) ||
    /^already a subscriber\?\s*log in\.?$/i.test(normalized) ||
    /^want all of the times\?\s*subscribe\.?$/i.test(normalized) ||
    /^related content$/i.test(normalized)
  );
}

export type PreloadedTextBlock = {
  type: "heading" | "paragraph" | "quote";
  text: string;
};

/**
 * Replaces JS literal `: undefined` property values outside JSON string
 * literals with `:null` so quoted prose such as `"result: undefined behavior"`
 * is preserved verbatim.
 */
function sanitizeJsonUndefinedLiterals(raw: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ":") {
      const rest = raw.slice(i + 1);
      const undefMatch = rest.match(/^(\s*)undefined\b/);
      if (undefMatch) {
        out += `:${undefMatch[1]}null`;
        i += undefMatch[0].length;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

/**
 * Extracts structured article text blocks from `window.__preloadedData` inside
 * an already-fetched HTTP 200 NYTimes HTML document when the SSR `<article>`
 * markup only contains a truncated preview or verification boilerplate.
 */
export function extractNyTimesPreloadedBlocks(
  html: string
): PreloadedTextBlock[] | null {
  const markerIndex = html.indexOf("window.__preloadedData");
  if (markerIndex < 0) {
    return null;
  }
  const scriptSlice = html.slice(markerIndex);
  const match = scriptSlice.match(
    /window\.__preloadedData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/
  );
  if (!match?.[1]) {
    return null;
  }

  let data: unknown;
  try {
    // NYTimes embeds JS object literals with occasional `: undefined` values.
    const sanitizedJson = sanitizeJsonUndefinedLiterals(match[1]);
    data = JSON.parse(sanitizedJson);
  } catch {
    return null;
  }

  let documentBlock: { content?: unknown[] } | null = null;
  const findDocumentBlock = (node: unknown, depth: number): void => {
    if (documentBlock || !node || typeof node !== "object" || depth > 24) {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        findDocumentBlock(item, depth + 1);
      }
      return;
    }
    const record = node as Record<string, unknown>;
    if (
      record.__typename === "DocumentBlock" &&
      Array.isArray(record.content)
    ) {
      documentBlock = record as { content: unknown[] };
      return;
    }
    for (const value of Object.values(record)) {
      findDocumentBlock(value, depth + 1);
    }
  };
  findDocumentBlock(data, 0);

  if (!documentBlock || !Array.isArray((documentBlock as { content?: unknown[] }).content)) {
    return null;
  }

  const readInlineText = (node: unknown): string => {
    if (!node || typeof node !== "object") {
      return "";
    }
    if (Array.isArray(node)) {
      return node.map(readInlineText).join("");
    }
    const record = node as Record<string, unknown>;
    if (typeof record.text === "string") {
      return record.text;
    }
    if (Array.isArray(record.content)) {
      return readInlineText(record.content);
    }
    return "";
  };

  const blocks: PreloadedTextBlock[] = [];
  for (const child of (documentBlock as { content: unknown[] }).content) {
    if (!child || typeof child !== "object") {
      continue;
    }
    const record = child as Record<string, unknown>;
    const typename =
      typeof record.__typename === "string" ? record.__typename : "";
    let type: PreloadedTextBlock["type"] | null = null;
    if (typename === "ParagraphBlock") {
      type = "paragraph";
    } else if (/^Heading[1-4]Block$/.test(typename)) {
      type = "heading";
    } else if (typename === "BlockquoteBlock") {
      type = "quote";
    }
    if (!type) {
      continue;
    }
    const text = cleanExtractedText(readInlineText(record.content));
    if (!text || isAccessCheckBoilerplate(text)) {
      continue;
    }
    blocks.push({ type, text });
  }

  return blocks.length > 0 ? blocks : null;
}

/**
 * Converts classic plain-HTML essays delimited by double `<br>` tags (often
 * wrapped in legacy `<font>` or layout `<table>` markup without `<p>` tags,
 * e.g. Paul Graham essays) into `<p>`-wrapped HTML so block extraction can
 * score and render them directly without falling back to WebView.
 */
export function convertDoubleBrToParagraphs(html: string): string {
  if (!/(?:<br\s*\/?>(?:&nbsp;|\s)*){2,}/i.test(html)) {
    return html;
  }
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html;
  const cleaned = stripHiddenElements(
    body
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(
        /<(script|style|head|nav|header|footer|aside|form|svg|noscript)(?=\s|>)[\s\S]*?<\/\1\s*>/gi,
        " "
      )
  );
  const segments = cleaned.split(
    /(?:<br\s*\/?>(?:&nbsp;|\s)*){2,}|<\/?(?:td|tr|table|tbody|thead|center)\b[^>]*>/gi
  );
  const paragraphs: string[] = [];
  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed) {
      continue;
    }
    if (/<(?:p|h[1-4]|li|blockquote)\b/i.test(trimmed)) {
      paragraphs.push(trimmed);
      continue;
    }
    const textOnly = trimmed.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").trim();
    if (textOnly.length >= 40) {
      paragraphs.push(`<p>${trimmed}</p>`);
    }
  }
  return paragraphs.length > 0 ? paragraphs.join("\n") : html;
}

/**
 * True when the URL points to a bare site root (`/` or `/index.html`).
 */
export function isRootPathUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") {
    return false;
  }
  try {
    const path = new URL(rawUrl).pathname.toLowerCase();
    return path === "" || path === "/" || path === "/index.html" || path === "/index.htm";
  } catch {
    return false;
  }
}

/**
 * Detects explicit article metadata or genuine multi-sentence prose density
 * so SaaS/marketing homepages (~400 words of short UI cards & blurbs) are not
 * misclassified as long-form articles solely on word count.
 */
export function hasGenuineArticleSignals(
  html: string,
  blocks: ReadonlyArray<{ type: string; text?: string }>
): boolean {
  const head = html.slice(0, 120_000);
  if (
    /<meta[^>]+(?:property|name)\s*=\s*["']og:type["'][^>]+content\s*=\s*["']article["']/i.test(
      head
    ) ||
    /<meta[^>]+content\s*=\s*["']article["'][^>]+(?:property|name)\s*=\s*["']og:type["']/i.test(
      head
    )
  ) {
    return true;
  }

  const ldScripts = html.matchAll(
    /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  const articleSchemaType =
    /^(?:NewsArticle|BlogPosting|TechArticle|ScholarlyArticle|Report|Article)$/i;
  const hasArticleSchema = (node: unknown): boolean => {
    if (!node || typeof node !== "object") {
      return false;
    }
    if (Array.isArray(node)) {
      return node.some(hasArticleSchema);
    }
    const record = node as Record<string, unknown>;
    const type = record["@type"];
    if (typeof type === "string" && articleSchemaType.test(type.trim())) {
      return true;
    }
    if (Array.isArray(type) && type.some((t) => typeof t === "string" && articleSchemaType.test(t.trim()))) {
      return true;
    }
    if (Array.isArray(record["@graph"]) && hasArticleSchema(record["@graph"])) {
      return true;
    }
    return false;
  };
  for (const match of ldScripts) {
    const raw = (match[1] ?? "").trim();
    if (!raw) continue;
    try {
      if (hasArticleSchema(JSON.parse(raw))) {
        return true;
      }
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }

  const proseBlocks = blocks.filter(
    (b) => (b.type === "paragraph" || b.type === "quote") && typeof b.text === "string"
  );
  if (proseBlocks.length < 2) {
    return false;
  }
  const totalChars = proseBlocks.reduce((sum, b) => sum + (b.text?.trim().length ?? 0), 0);
  const avgChars = totalChars / proseBlocks.length;
  const shortCount = proseBlocks.filter((b) => (b.text?.trim().length ?? 0) < 80).length;
  const multiSentenceCount = proseBlocks.filter((b) => {
    const text = b.text?.trim() ?? "";
    const sentences = text.match(/[.!?]["'”’]?(?:\s|$)/g);
    return (sentences?.length ?? 0) >= 2;
  }).length;

  return (
    totalChars >= 600 &&
    avgChars >= 140 &&
    shortCount / proseBlocks.length < 0.45 &&
    multiSentenceCount >= 2
  );
}

/**
 * Returns true when a root/marketing homepage should be rejected as a
 * non-article rather than saved to `article_contents`.
 */
export function shouldRejectRootLandingPage(
  finalUrl: string,
  html: string,
  blocks: ReadonlyArray<{ type: string; text?: string }>
): boolean {
  if (!isRootPathUrl(finalUrl)) {
    return false;
  }
  return !hasGenuineArticleSignals(html, blocks);
}

/**
 * Extracts the inner HTML of the first occurrence of `<tagName ...>...</tagName>`
 * using balanced nesting depth so nested `<article>` embeds (e.g. Penske Media
 * list items or related-story cards on Variety, Deadline, and The Hollywood
 * Reporter) never truncate the outer article body.
 */
export function extractOuterTagHtml(html: string, tagName: string): string | null {
  const openPattern = new RegExp(`<${tagName}(?=\\s|>)[^>]*>`, "i");
  const openMatch = openPattern.exec(html);
  if (!openMatch) {
    return null;
  }
  const innerStart = openMatch.index + openMatch[0].length;
  const tagPattern = new RegExp(`<(\\/?)(${tagName})(?=\\s|>|\\/)[^>]*>`, "gi");
  tagPattern.lastIndex = openMatch.index;
  let depth = 0;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(html))) {
    const isClosing = match[1] === "/";
    const selfClosing = !isClosing && match[0].trimEnd().endsWith("/>");
    if (selfClosing) {
      continue;
    }
    if (isClosing) {
      depth -= 1;
      if (depth === 0) {
        return html.slice(innerStart, match.index);
      }
    } else {
      depth += 1;
    }
  }
  // Unclosed outer tag: preserve content to the end rather than dropping it.
  return html.slice(innerStart);
}

export function isPlaceholderImageUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") {
    return true;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return true;
  }
  const lowered = trimmed.toLowerCase();
  if (lowered.startsWith("data:")) {
    return true;
  }
  return (
    /lazyload[-_]?fallback|placeholder|blank\.gif|spacer\.gif|transparent\.gif|1x1\.(?:gif|png)|pixel\.(?:gif|png)/i.test(
      lowered
    ) ||
    /\/wp-content\/themes\/[^/]+\/assets\//i.test(lowered)
  );
}

function firstSrcsetUrl(rawSrcset: string | null): string | null {
  if (!rawSrcset) {
    return null;
  }
  const candidate = rawSrcset.split(",")[0]?.trim().split(/\s+/)[0]?.trim();
  return candidate || null;
}

/**
 * Selects the real image URL from an `<img>` attribute string, prioritizing
 * lazy-loading attributes (`data-lazy-src`, `data-src`, `data-original`,
 * `data-lazy-srcset`) ahead of `src` and ignoring theme/pixel placeholders.
 */
export function pickPreferredImageSource(attributes: string): string | null {
  const candidates = [
    readAttr(attributes, "data-lazy-src"),
    readAttr(attributes, "data-src"),
    readAttr(attributes, "data-original"),
    firstSrcsetUrl(readAttr(attributes, "data-lazy-srcset")),
    readAttr(attributes, "src"),
    firstSrcsetUrl(readAttr(attributes, "srcset")),
  ];
  for (const candidate of candidates) {
    if (candidate && !isPlaceholderImageUrl(candidate)) {
      return candidate.trim();
    }
  }
  return null;
}
