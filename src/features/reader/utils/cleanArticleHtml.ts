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

const ALLOWED_INLINE_TAGS = new Set([
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "code",
  "sup",
  "sub",
  "a",
  "br",
]);

const ALLOWED_BLOCK_TAGS = new Set([
  "p",
  "h2",
  "h3",
  "h4",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
  "figure",
  "figcaption",
  "hr",
  "img",
]);

const DROP_WITH_CONTENT_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "noscript",
  "nav",
  "header",
  "footer",
  "aside",
  "form",
  "button",
  "svg",
  "canvas",
  "input",
  "textarea",
  "select",
]);

const SHARE_OVERLAY_CLASS_PATTERN =
  /(?:^|[\s_-])(?:social[-_]?share|share[-_]?(?:bar|buttons|tools|links|overlay|menu|modal|widget|actions)|sharing[-_]?(?:bar|buttons|tools|menu)|follow[-_]?us)(?:$|[\s_-])/i;

const BLOCK_BOUNDARY_CLOSE_PATTERN =
  /<\/(?:h[1-6]|p|blockquote|li|ul|ol|pre|figure|figcaption|div|section|article|main|tr|td|th)\s*>/gi;

const BLOCK_BOUNDARY_OPEN_PATTERN =
  /<(?:h[1-6]|p|blockquote|li|ul|ol|pre|figure|figcaption|div|section|article|main|tr|td|th)(?=\s|>|\/)[^>]*>/gi;

const NAMED_DECODE_MAP: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
  reg: "®",
  trade: "™",
  middot: "·",
  bull: "•",
  laquo: "«",
  raquo: "»",
};

function safeDecodeCodePoint(code: number): string {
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

export function decodeHtmlEntitiesBasic(value: string): string {
  if (!value || value.indexOf("&") === -1) {
    return value;
  }
  return value
    .replace(/&#(\d+);/g, (_, code: string) =>
      safeDecodeCodePoint(Number.parseInt(code, 10))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      safeDecodeCodePoint(Number.parseInt(code, 16))
    )
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => {
      const mapped = NAMED_DECODE_MAP[name.toLowerCase()];
      return mapped !== undefined ? mapped : match;
    });
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function resolveSafeHref(rawHref: string, baseUrl?: string): string | null {
  const decoded = decodeHtmlEntitiesBasic(rawHref).trim();
  if (!decoded || decoded.startsWith("#")) {
    return null;
  }
  if (/^(?:javascript|data|vbscript|file):/i.test(decoded)) {
    return null;
  }
  if (/^https?:\/\//i.test(decoded)) {
    try {
      const parsed = new URL(decoded);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch {
      return null;
    }
    return null;
  }
  if (baseUrl) {
    try {
      const resolved = new URL(decoded, baseUrl);
      if (resolved.protocol === "http:" || resolved.protocol === "https:") {
        return resolved.href;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function parseSpanEmphasis(style: string | null): { bold: boolean; italic: boolean } {
  if (!style) {
    return { bold: false, italic: false };
  }
  const normalized = style.toLowerCase();
  const boldMatch = normalized.match(
    /(?:^|;)\s*font-weight\s*:\s*([^;!]+)/i
  );
  let bold = false;
  if (boldMatch?.[1]) {
    const val = boldMatch[1].trim();
    if (val === "bold" || val === "bolder") {
      bold = true;
    } else {
      const weight = Number.parseInt(val, 10);
      if (Number.isFinite(weight) && weight >= 600 && weight <= 900) {
        bold = true;
      }
    }
  }

  const italicMatch = normalized.match(
    /(?:^|;)\s*font-style\s*:\s*([^;!]+)/i
  );
  const italic = Boolean(
    italicMatch?.[1] && /\b(?:italic|oblique)\b/i.test(italicMatch[1])
  );
  return { bold, italic };
}

function isSocialShareOverlay(tag: string, attrs: string): boolean {
  if (PROTECTED_MEDIA_TAGS.has(tag)) {
    return false;
  }
  const classAttr = readAttr(attrs, "class") ?? "";
  const idAttr = readAttr(attrs, "id") ?? "";
  const combined = `${classAttr} ${idAttr}`;
  return Boolean(combined.trim()) && SHARE_OVERLAY_CLASS_PATTERN.test(combined);
}

/**
 * Strips social-share bars/overlays (only when they don't wrap real article
 * media) alongside hidden accessibility elements and noise tags.
 */
export function stripSocialShareOverlays(html: string): string {
  const tagPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g;
  const parts: string[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(html))) {
    if (match[1] === "/") {
      continue;
    }
    const tag = (match[2] ?? "").toLowerCase();
    const attrs = match[3] ?? "";
    const selfClosing = attrs.trimEnd().endsWith("/") || VOID_TAGS.has(tag);

    if (!isSocialShareOverlay(tag, attrs)) {
      continue;
    }

    if (selfClosing) {
      parts.push(html.slice(cursor, match.index));
      cursor = tagPattern.lastIndex;
      continue;
    }

    let depth = 1;
    const innerStart = tagPattern.lastIndex;
    const nestedPattern = new RegExp(`<(/?)(${tag})\\b([^>]*)>`, "gi");
    nestedPattern.lastIndex = innerStart;
    let innerEnd = innerStart;
    let endIndex = -1;
    let nestedMatch: RegExpExecArray | null;
    while ((nestedMatch = nestedPattern.exec(html))) {
      const nestedClosing = nestedMatch[1] === "/";
      const nestedAttrs = nestedMatch[3] ?? "";
      if (nestedAttrs.trimEnd().endsWith("/") || VOID_TAGS.has(tag)) {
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
    if (/<(?:img|figure|picture|video|p)\b/i.test(innerHtml)) {
      // Never drop a container that holds real paragraphs or media.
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

const GALLERY_THUMB_STRIP_PATTERN =
  /(?:^|[\s_-])(?:gallery[-_]?thumbs?|swiper[-_]?thumbs?|carousel[-_]?thumbs?|c[-_]?carousel__thumbs?|thumb(?:nail)?[-_]?(?:nav|strip|list|bar|rail|container|wrapper)|thumbs?[-_]?(?:strip|nav|list|bar|rail|container|wrapper)|slick[-_]?dots|slick[-_]?thumbs?|flex[-_]?control[-_]?thumbs?|owl[-_]?thumbs?|swiper[-_]?pagination)(?:$|[\s_-])/i;

const RESIZE_QUERY_KEYS = new Set([
  "w",
  "h",
  "width",
  "height",
  "resize",
  "fit",
  "crop",
  "q",
  "quality",
  "dpr",
  "auto",
  "format",
  "fm",
  "s",
  "ssl",
  "sw",
  "sh",
  "sz",
  "upscale",
  "strip",
  "ixlib",
  "imwidth",
  "imdensity",
]);

function isGalleryThumbStripContainer(tag: string, attrs: string): boolean {
  if (PROTECTED_MEDIA_TAGS.has(tag)) {
    return false;
  }
  const candidates = [
    readAttr(attrs, "class"),
    readAttr(attrs, "id"),
    readAttr(attrs, "aria-label"),
    readAttr(attrs, "data-component"),
    readAttr(attrs, "data-module"),
    readAttr(attrs, "data-testid"),
  ];
  for (const val of candidates) {
    if (val && GALLERY_THUMB_STRIP_PATTERN.test(val)) {
      return true;
    }
  }
  return false;
}

/**
 * Removes nested carousel/gallery thumbnail navigation strips (e.g.
 * `gallery-thumbs`, `swiper-thumbs`, `carousel-thumbs`, `thumb-nav`,
 * `thumbnail-strip`, `slick-dots`) BEFORE flattening images so duplicate
 * thumbnail images never leak into extracted article blocks.
 */
export function stripGalleryThumbnailStrips(html: string): string {
  if (!html) {
    return "";
  }
  const tagPattern =
    /<(\/?)(div|section|aside|nav|ul|ol)(?=\s|>|\/)([^>]*)>/gi;
  const parts: string[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(html))) {
    if (match[1] === "/") {
      continue;
    }
    const tag = (match[2] ?? "").toLowerCase();
    const attrs = match[3] ?? "";
    const selfClosing = attrs.trimEnd().endsWith("/") || VOID_TAGS.has(tag);
    if (!isGalleryThumbStripContainer(tag, attrs)) {
      continue;
    }
    if (selfClosing) {
      parts.push(html.slice(cursor, match.index));
      cursor = tagPattern.lastIndex;
      continue;
    }
    const bounds = findMatchingTagEnd(html, tag, match.index);
    if (!bounds) {
      continue;
    }
    const innerHtml = html.slice(tagPattern.lastIndex, bounds.innerEnd);
    // Safety guard: never drop a container carrying substantial prose paragraphs.
    const proseWords = measureHtmlLinkMetrics(innerHtml).unlinkedWords;
    if (proseWords >= 30) {
      continue;
    }
    parts.push(html.slice(cursor, match.index));
    parts.push(" ");
    cursor = bounds.endIndex;
    tagPattern.lastIndex = bounds.endIndex;
  }

  if (cursor === 0) {
    return html;
  }
  parts.push(html.slice(cursor));
  return parts.join("");
}

/**
 * Computes a canonical identity key for an image URL by stripping CDN resize
 * path segments, WordPress `-WxH` filename suffixes, and resize query params
 * (`?w=300` vs `?w=1200`), so duplicate thumbnails of the same photo collapse
 * to a single entry while distinct photos remain separate.
 */
export function getCanonicalImageKey(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return "";
  }
  try {
    let parsed = new URL(trimmed);

    // Unwrap Next.js image proxy URLs (`/_next/image?url=...&w=...`).
    if (parsed.pathname === "/_next/image") {
      const inner = parsed.searchParams.get("url");
      if (inner) {
        try {
          parsed = new URL(inner, parsed.origin);
        } catch {
          // Keep original URL if inner URL is invalid.
        }
      }
    }

    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    let pathname = decodeURIComponent(parsed.pathname);

    // Unwrap Cloudflare image-resizing paths (`/cdn-cgi/image/<opts>/<url>`).
    const cfMatch = pathname.match(/^\/cdn-cgi\/image\/[^/]+\/(.+)$/i);
    if (cfMatch?.[1]) {
      const remainder = cfMatch[1];
      if (/^https?:\/\//i.test(remainder)) {
        return getCanonicalImageKey(remainder);
      }
      pathname = `/${remainder}`;
    }

    // Handle Thumbor URLs (`/<prefix>/<sig>/[fit-in/][WxH/][smart/][filters:...]/<real-path>`).
    const thumborMatch = pathname.match(
      /(?:\/fit-in)?\/\d+x\d+(?:\/(?:smart|center|middle|top|bottom|left|right))*(?:\/filters:[^/]+)*\/(.+)$/i
    );
    if (
      thumborMatch?.[1] &&
      /\/(?:thumbor|unsafe|fit-in)\//i.test(pathname)
    ) {
      pathname = `/${thumborMatch[1]}`;
    }

    // Strip common CDN resize path segments (`/resize/300x200/`, `/w_600/`, `/300x200/`).
    pathname = pathname
      .replace(/\/resize\/\d+x\d+(?=\/)/gi, "")
      .replace(/\/fit-in\/\d+x\d+(?=\/)/gi, "")
      .replace(/\/(?:w_\d+|h_\d+|c_[a-z]+|q_\d+|dpr_[\d.]+)(?:,(?:w_\d+|h_\d+|c_[a-z]+|q_\d+|dpr_[\d.]+))*(?=\/)/gi, "")
      .replace(/\/{2,}/g, "/");

    // Strip WordPress resized filename suffixes (`still-300x200.jpg` -> `still.jpg`).
    pathname = pathname.replace(
      /-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png|webp|avif|gif)$)/i,
      ""
    );

    // Strip resize/format query params while keeping identity params.
    const keptParams: [string, string][] = [];
    parsed.searchParams.forEach((value, key) => {
      if (!RESIZE_QUERY_KEYS.has(key.toLowerCase())) {
        keptParams.push([key.toLowerCase(), value]);
      }
    });
    keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const querySuffix =
      keptParams.length > 0
        ? `?${keptParams
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
            .join("&")}`
        : "";

    // Lowercase only the hostname; preserve pathname case for case-sensitive CDNs.
    return `${host}${pathname}${querySuffix}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

/**
 * Estimates the effective pixel width of an image URL from query params, CDN
 * resize path segments, or WordPress `-WxH` suffixes. Bare/original URLs with
 * no resize hints score `5000` so an unresized original beats a `?w=300` or
 * `-300x200.jpg` thumbnail.
 */
export function estimateImageResolution(rawUrl: string): number {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return 0;
  }
  try {
    const parsed = new URL(trimmed);
    const dprRaw = Number.parseFloat(
      parsed.searchParams.get("dpr") ??
        parsed.searchParams.get("imdensity") ??
        "1"
    );
    const dpr = Number.isFinite(dprRaw) && dprRaw > 0 ? Math.min(dprRaw, 4) : 1;

    for (const key of ["w", "width", "imwidth", "sw"]) {
      const val = Number.parseInt(parsed.searchParams.get(key) ?? "", 10);
      if (Number.isFinite(val) && val > 0) {
        return Math.round(val * dpr);
      }
    }

    const resizeParam =
      parsed.searchParams.get("resize") ??
      parsed.searchParams.get("fit") ??
      parsed.searchParams.get("sz");
    if (resizeParam) {
      const dims = resizeParam.match(/(\d+)\s*[x,]\s*(\d+)/i);
      if (dims?.[1]) {
        const w = Number.parseInt(dims[1], 10);
        if (Number.isFinite(w) && w > 0) {
          return Math.round(w * dpr);
        }
      }
    }

    const path = decodeURIComponent(parsed.pathname);
    // Cloudflare Image Resizing (`/cdn-cgi/image/<opts>/...`).
    const cfMatch = path.match(/\/cdn-cgi\/image\/([^/]+)\//i);
    if (cfMatch?.[1]) {
      const cfOpts = cfMatch[1];
      const cfDprMatch = cfOpts.match(/(?:^|,)dpr=([\d.]+)/i);
      const cfDprRaw = cfDprMatch?.[1] ? Number.parseFloat(cfDprMatch[1]) : 1;
      const cfDpr =
        Number.isFinite(cfDprRaw) && cfDprRaw > 0 ? Math.min(cfDprRaw, 4) : 1;
      const cfWidthMatch = cfOpts.match(/(?:^|,)(?:width|w)=(\d+)/i);
      if (cfWidthMatch?.[1]) {
        const w = Number.parseInt(cfWidthMatch[1], 10);
        if (Number.isFinite(w) && w > 0) {
          return Math.round(w * cfDpr);
        }
      }
    }

    const pathResize = path.match(/\/(?:resize|fit-in)\/(\d+)x(\d+)(?=\/)/i);
    if (pathResize?.[1]) {
      const w = Number.parseInt(pathResize[1], 10);
      if (Number.isFinite(w) && w > 0) {
        return w;
      }
    }

    const cloudWidth = path.match(/(?:\/|,)w_(\d+)(?:,|\/|$)/i);
    if (cloudWidth?.[1]) {
      const w = Number.parseInt(cloudWidth[1], 10);
      if (Number.isFinite(w) && w > 0) {
        return w;
      }
    }

    const thumborDims = path.match(/\/(\d+)x(\d+)\//i);
    if (thumborDims?.[1] && /\/(?:thumbor|unsafe|fit-in)\//i.test(path)) {
      const w = Number.parseInt(thumborDims[1], 10);
      if (Number.isFinite(w) && w > 0) {
        return w;
      }
    }

    const wpSuffix = path.match(
      /-(\d{2,4})x(\d{2,4})\.(?:jpe?g|png|webp|avif|gif)$/i
    );
    if (wpSuffix?.[1]) {
      const w = Number.parseInt(wpSuffix[1], 10);
      if (Number.isFinite(w) && w > 0) {
        return w;
      }
    }

    // No explicit resize hint -> treat as original full-resolution asset.
    return 5000;
  } catch {
    return 0;
  }
}

/**
 * Deduplicates image blocks that share the same canonical image URL (differing
 * only by width/resize params or `/resize/` variants), keeping only the
 * highest-resolution version and preserving any real editorial caption.
 */
export function deduplicateImageBlocks<
  T extends {
    type: string;
    src?: string;
    alt?: string;
    caption?: string;
    captionHtml?: string;
  },
>(blocks: T[]): T[] {
  const seen = new Map<string, { index: number; score: number }>();
  const out: T[] = [];

  for (const block of blocks) {
    if (block.type !== "image" || !block.src) {
      out.push(block);
      continue;
    }
    const key = getCanonicalImageKey(block.src);
    const score = estimateImageResolution(block.src);
    const existing = key ? seen.get(key) : undefined;
    if (!existing) {
      if (key) {
        seen.set(key, { index: out.length, score });
      }
      out.push(block);
      continue;
    }

    const prev = out[existing.index]!;
    const shouldUpgrade = score > existing.score;
    const mergedCaption = prev.caption || block.caption;
    const mergedCaptionHtml = prev.captionHtml || block.captionHtml;
    const mergedAlt =
      prev.alt && prev.alt !== "Article image" ? prev.alt : block.alt;

    if (shouldUpgrade) {
      out[existing.index] = {
        ...prev,
        ...block,
        ...(mergedAlt !== undefined ? { alt: mergedAlt } : {}),
        ...(mergedCaption !== undefined ? { caption: mergedCaption } : {}),
        ...(mergedCaptionHtml !== undefined
          ? { captionHtml: mergedCaptionHtml }
          : {}),
      };
      existing.score = score;
    } else if (
      (!prev.caption && block.caption) ||
      (!prev.captionHtml && block.captionHtml)
    ) {
      out[existing.index] = {
        ...prev,
        ...(mergedCaption !== undefined ? { caption: mergedCaption } : {}),
        ...(mergedCaptionHtml !== undefined
          ? { captionHtml: mergedCaptionHtml }
          : {}),
      };
    }
  }

  return out;
}

/**
 * Strips comments, dangerous/non-content containers, social share overlays,
 * and hidden screen-reader nodes while keeping inline `style` attributes intact
 * so `convertInlineStyledSpans` can promote bold/italic spans first.
 */
export function stripArticleNoisePreservingInlineStyles(html: string): string {
  const withoutCommentsAndNoise = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(script|style|iframe|object|embed|noscript|nav|header|footer|aside|form|button|svg|canvas)(?=\s|>)[\s\S]*?<\/\1\s*>/gi,
      " "
    );
  return stripSocialShareOverlays(
    stripGalleryThumbnailStrips(stripHiddenElements(withoutCommentsAndNoise))
  );
}

/**
 * Extracts clean plain text from an HTML fragment without inserting spaces
 * inside inline formatting tags (e.g. `<em>un</em>believable` -> `unbelievable`),
 * while turning block boundaries and `<br>` into clean spaces.
 */
export function extractPlainTextFromHtml(html: string): string {
  if (!html) {
    return "";
  }
  const spaced = html
    .replace(/<(script|style)(?=\s|>)[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<hr\s*\/?>/gi, " ")
    .replace(BLOCK_BOUNDARY_CLOSE_PATTERN, " ")
    .replace(BLOCK_BOUNDARY_OPEN_PATTERN, " ")
    .replace(/<[^>]*>/g, "");
  return cleanExtractedText(decodeHtmlEntitiesBasic(spaced));
}

function normalizeInlineHtmlWhitespace(html: string): string {
  return html
    .replace(/[\t\r\n]+/g, " ")
    .replace(/ {2,}/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/<(?:br\s*\/?)>\s*$/i, "")
    .replace(/^\s*<(?:br\s*\/?)>/i, "")
    .replace(/<(strong|b|em|i|u|s|code|sup|sub)>\s*<\/\1>/gi, "")
    .trim();
}

type OpenInlineFrame = {
  origTag: string;
  emittedTags: string[];
};

/**
 * Strict allowlist sanitizer for inline semantic HTML inside a single block
 * (`p`, `h2`–`h4`, `blockquote`, `li`, `figcaption`).
 * - Converts `<span style="...font-weight: bold/600-900...">` -> `<strong>`
 * - Converts `<span style="...font-style: italic...">` -> `<em>`
 * - Supports combined bold+italic spans (`<strong><em>...</em></strong>`)
 * - Preserves `strong`, `b`, `em`, `i`, `u`, `s`, `code`, `sup`, `sub`, `a[href]`, `br`
 * - Strips all `style`, `class`, `id`, `<font>`, `on*`, and unsafe URLs
 * - Balances emitted open/close tags so markup is always valid.
 */
export function sanitizeInlineSemanticHtml(
  rawHtml: string,
  baseUrl?: string
): string {
  if (!rawHtml) {
    return "";
  }
  const cleaned = stripArticleNoisePreservingInlineStyles(rawHtml);
  const tokenPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>|([^<]+)|</g;
  const out: string[] = [];
  const stack: OpenInlineFrame[] = [];
  let match: RegExpExecArray | null;

  const closeMatching = (origTag: string) => {
    let foundIdx = -1;
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i]!.origTag === origTag) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx < 0) {
      return;
    }
    while (stack.length > foundIdx) {
      const frame = stack.pop()!;
      for (let t = frame.emittedTags.length - 1; t >= 0; t -= 1) {
        out.push(`</${frame.emittedTags[t]}>`);
      }
    }
  };

  while ((match = tokenPattern.exec(cleaned))) {
    if (match[4] !== undefined) {
      const decoded = decodeHtmlEntitiesBasic(match[4]);
      out.push(escapeHtmlText(decoded));
      continue;
    }
    if (match[2] === undefined) {
      out.push("&lt;");
      continue;
    }

    const isClosing = match[1] === "/";
    const tag = match[2].toLowerCase();
    const attrs = match[3] ?? "";
    const selfClosing = attrs.trimEnd().endsWith("/") || VOID_TAGS.has(tag);

    if (tag === "br") {
      if (!isClosing) {
        out.push("<br />");
      }
      continue;
    }

    if (isClosing) {
      if (tag === "span" || ALLOWED_INLINE_TAGS.has(tag)) {
        closeMatching(tag);
      } else if (
        tag === "p" ||
        tag === "div" ||
        tag === "li" ||
        tag === "blockquote" ||
        /^h[1-6]$/.test(tag)
      ) {
        out.push(" ");
      }
      continue;
    }

    if (tag === "span") {
      const { bold, italic } = parseSpanEmphasis(readAttr(attrs, "style"));
      const emitted: string[] = [];
      if (bold) emitted.push("strong");
      if (italic) emitted.push("em");
      if (!selfClosing) {
        for (const t of emitted) {
          out.push(`<${t}>`);
        }
        // Always push a frame so a nested plain </span> closes itself instead
        // of prematurely terminating an ancestor emphasized <span>.
        stack.push({ origTag: "span", emittedTags: emitted });
      }
      continue;
    }

    if (tag === "a") {
      const rawHref = readAttr(attrs, "href");
      const safeHref = rawHref ? resolveSafeHref(rawHref, baseUrl) : null;
      if (safeHref && !selfClosing) {
        out.push(`<a href="${escapeHtmlAttr(safeHref)}" data-external="1">`);
        stack.push({ origTag: "a", emittedTags: ["a"] });
      }
      continue;
    }

    if (ALLOWED_INLINE_TAGS.has(tag) && !selfClosing) {
      out.push(`<${tag}>`);
      stack.push({ origTag: tag, emittedTags: [tag] });
      continue;
    }

    if (
      tag === "p" ||
      tag === "div" ||
      tag === "li" ||
      tag === "blockquote" ||
      /^h[1-6]$/.test(tag)
    ) {
      out.push(" ");
    }
    // Disallowed tags such as <font>, <mark>, <small> are cleanly unwrapped.
  }

  // Close any unclosed inline frames in LIFO order.
  while (stack.length > 0) {
    const frame = stack.pop()!;
    for (let t = frame.emittedTags.length - 1; t >= 0; t -= 1) {
      out.push(`</${frame.emittedTags[t]}>`);
    }
  }

  return normalizeInlineHtmlWhitespace(out.join(""));
}

/**
 * Full safe semantic HTML sanitizer (inline + block allowlist).
 * Preserves semantic structure and emphasis while stripping publisher fonts,
 * styles, classes, IDs, scripts, embeds, and social share overlays.
 */
export function sanitizeSemanticHtml(rawHtml: string, baseUrl?: string): string {
  if (!rawHtml) {
    return "";
  }
  const cleaned = stripArticleNoisePreservingInlineStyles(rawHtml);
  const tokenPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>|([^<]+)|</g;
  const out: string[] = [];
  const stack: OpenInlineFrame[] = [];
  let skipDepth = 0;
  let skipTag = "";
  let match: RegExpExecArray | null;

  const closeMatching = (origTag: string) => {
    let foundIdx = -1;
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i]!.origTag === origTag) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx < 0) {
      return;
    }
    while (stack.length > foundIdx) {
      const frame = stack.pop()!;
      for (let t = frame.emittedTags.length - 1; t >= 0; t -= 1) {
        out.push(`</${frame.emittedTags[t]}>`);
      }
    }
  };

  while ((match = tokenPattern.exec(cleaned))) {
    if (match[4] !== undefined) {
      if (skipDepth === 0) {
        out.push(escapeHtmlText(decodeHtmlEntitiesBasic(match[4])));
      }
      continue;
    }
    if (match[2] === undefined) {
      if (skipDepth === 0) {
        out.push("&lt;");
      }
      continue;
    }

    const isClosing = match[1] === "/";
    const rawTag = match[2].toLowerCase();
    const attrs = match[3] ?? "";
    const selfClosing = attrs.trimEnd().endsWith("/") || VOID_TAGS.has(rawTag);

    if (skipDepth > 0) {
      if (rawTag === skipTag && !selfClosing) {
        skipDepth += isClosing ? -1 : 1;
        if (skipDepth === 0) skipTag = "";
      }
      continue;
    }

    if (DROP_WITH_CONTENT_TAGS.has(rawTag)) {
      if (!isClosing && !selfClosing) {
        skipTag = rawTag;
        skipDepth = 1;
      }
      continue;
    }

    const mappedTag = rawTag === "h1" ? "h2" : rawTag;

    if (mappedTag === "br") {
      if (!isClosing) out.push("<br />");
      continue;
    }
    if (mappedTag === "hr") {
      if (!isClosing) out.push("<hr />");
      continue;
    }
    if (mappedTag === "img") {
      if (!isClosing) {
        const src = pickPreferredImageSource(attrs);
        const safeSrc = src ? resolveSafeHref(src, baseUrl) : null;
        if (safeSrc) {
          const alt = cleanExtractedText(
            decodeHtmlEntitiesBasic(readAttr(attrs, "alt") ?? "")
          );
          out.push(
            `<img src="${escapeHtmlAttr(safeSrc)}"${alt ? ` alt="${escapeHtmlAttr(alt)}"` : ""} />`
          );
        }
      }
      continue;
    }

    if (isClosing) {
      if (
        mappedTag === "span" ||
        ALLOWED_INLINE_TAGS.has(mappedTag) ||
        ALLOWED_BLOCK_TAGS.has(mappedTag)
      ) {
        closeMatching(mappedTag);
      }
      continue;
    }

    if (mappedTag === "span") {
      const { bold, italic } = parseSpanEmphasis(readAttr(attrs, "style"));
      const emitted: string[] = [];
      if (bold) emitted.push("strong");
      if (italic) emitted.push("em");
      if (!selfClosing) {
        for (const t of emitted) out.push(`<${t}>`);
        // Always push a frame so a nested plain </span> closes itself instead
        // of prematurely terminating an ancestor emphasized <span>.
        stack.push({ origTag: "span", emittedTags: emitted });
      }
      continue;
    }

    if (mappedTag === "a") {
      const rawHref = readAttr(attrs, "href");
      const safeHref = rawHref ? resolveSafeHref(rawHref, baseUrl) : null;
      if (safeHref && !selfClosing) {
        out.push(`<a href="${escapeHtmlAttr(safeHref)}" data-external="1">`);
        stack.push({ origTag: "a", emittedTags: ["a"] });
      }
      continue;
    }

    if (
      (ALLOWED_INLINE_TAGS.has(mappedTag) || ALLOWED_BLOCK_TAGS.has(mappedTag)) &&
      !selfClosing
    ) {
      out.push(`<${mappedTag}>`);
      stack.push({ origTag: mappedTag, emittedTags: [mappedTag] });
    }
  }

  while (stack.length > 0) {
    const frame = stack.pop()!;
    for (let t = frame.emittedTags.length - 1; t >= 0; t -= 1) {
      out.push(`</${frame.emittedTags[t]}>`);
    }
  }

  return out.join("").trim();
}

export function hasRichInlineFormatting(html: string): boolean {
  return /<(?:strong|b|em|i|u|s|code|sup|sub|a)\b/i.test(html);
}

export function isShortBoilerplateText(text: string): boolean {
  return /\b(?:advertisement|sponsored|subscribe|sign\s*up|follow\s+us|read\s+more|share\s+this|cookie\s+policy|privacy\s+policy|all\s+rights\s+reserved|terms\s+of\s+service|related\s+stor(?:y|ies)|trending\s+now)\b/i.test(
    text
  );
}

// --- 3-Layer Recirculation & Boilerplate Pruning ---

const RECIRC_ATTR_PATTERN =
  /(?<![a-z0-9])(?:related|recirc|recommended|read[-_]?more|readmore|read[-_]?next|up[-_]?next|more[-_]?stories|more[-_]?from|more[-_]?articles|most[-_]?popular|popular[-_]?on|trending|also[-_]?read|see[-_]?also|keep[-_]?reading|further[-_]?reading|don['’]?t[-_]?miss|inline[-_]?promo|promo[-_]?box|story[-_]?card|newsletter|subscribe[-_]?box|signup|outbrain|taboola|pmc[-_]?related|c[-_]?related|a[-_]?related)(?![a-z0-9])/i;

const RECIRC_HEADING_PATTERN =
  /^(?:related\s+stories|related\s+articles|related\s+content|related|read\s+more|read\s+next|up\s+next|more\s+stories|more\s+from\s+.+|popular\s+on\s+.+|most\s+popular|trending|recommended|recommended\s+for\s+you|you\s+might\s+also\s+like|you\s+may\s+also\s+like|also\s+read|see\s+also|further\s+reading|don['’]t\s+miss|latest\s+news|more\s+in\s+.+):?$/i;

const RECIRC_CONTAINER_TAGS = new Set([
  "div",
  "section",
  "aside",
  "nav",
  "footer",
  "ul",
  "ol",
  "article",
]);

function countWordsSimple(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/**
 * Computes link-aware text metrics for an HTML fragment so pruning layers can
 * distinguish genuine unlinked editorial prose from recirculation link cards.
 */
export function measureHtmlLinkMetrics(html: string): {
  totalTextLen: number;
  linkedTextLen: number;
  unlinkedWords: number;
  linkCount: number;
} {
  if (!html) {
    return { totalTextLen: 0, linkedTextLen: 0, unlinkedWords: 0, linkCount: 0 };
  }
  const stripped = html
    .replace(/<(script|style|noscript|svg|button|form)(?=\s|>)[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<figcaption(?=\s|>)[\s\S]*?<\/figcaption\s*>/gi, " ");
  let linkCount = 0;
  let linkedTextLen = 0;
  const withoutLinks = stripped.replace(/<a(?=\s|>)[^>]*>([\s\S]*?)<\/a\s*>/gi, (_, inner: string) => {
    const t = extractPlainTextFromHtml(inner);
    if (t.length > 0) {
      linkCount += 1;
      linkedTextLen += t.length;
    }
    return " ";
  });
  const unlinkedText = extractPlainTextFromHtml(withoutLinks);
  const unlinkedWords = countWordsSimple(unlinkedText);
  const totalTextLen = unlinkedText.length + linkedTextLen;
  return { totalTextLen, linkedTextLen, unlinkedWords, linkCount };
}

export function isRecirculationHeadingText(text: string): boolean {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed.length >= 60) {
    return false;
  }
  return RECIRC_HEADING_PATTERN.test(trimmed);
}

function hasRecirculationAttr(attrs: string): boolean {
  const candidates = [
    readAttr(attrs, "class"),
    readAttr(attrs, "id"),
    readAttr(attrs, "aria-label"),
    readAttr(attrs, "data-component"),
    readAttr(attrs, "data-module"),
    readAttr(attrs, "data-testid"),
  ];
  for (const val of candidates) {
    if (val && RECIRC_ATTR_PATTERN.test(val)) {
      return true;
    }
  }
  return false;
}

function findMatchingTagEnd(html: string, tag: string, openIndex: number): { innerEnd: number; endIndex: number } | null {
  let depth = 0;
  const nestedPattern = new RegExp(`<(/?)(${tag})(?=\\s|>|/)[^>]*>`, "gi");
  nestedPattern.lastIndex = openIndex;
  let m: RegExpExecArray | null;
  while ((m = nestedPattern.exec(html))) {
    const isClosing = m[1] === "/";
    const selfClosing = !isClosing && m[0].trimEnd().endsWith("/>");
    if (selfClosing) continue;
    if (isClosing) {
      depth -= 1;
      if (depth === 0) {
        return { innerEnd: m.index, endIndex: nestedPattern.lastIndex };
      }
    } else {
      depth += 1;
    }
  }
  return null;
}

/**
 * Layer 1 — Pre-sanitize attribute/container pruning.
 * Runs on the isolated article root INNER HTML *before* `class`, `id`,
 * `aria-label`, and `data-*` attributes are stripped.
 *
 * Root-protection guardrail: NEVER removes any container holding > 45% of the
 * article's total unlinked prose words (continues scanning inside instead so
 * smaller child recirculation widgets are still pruned).
 */
export function stripRecirculationContainers(articleInnerHtml: string): string {
  if (!articleInnerHtml) {
    return "";
  }
  // Remove comments and hard non-content tags first (keep <aside>/<footer>/<nav>
  // for balanced scanning below so genuine <blockquote> inside <aside> can be preserved).
  const preCleaned = stripGalleryThumbnailStrips(
    stripHiddenElements(
      articleInnerHtml
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(
          /<(script|style|iframe|object|embed|noscript|form|button|svg|canvas)(?=\s|>)[\s\S]*?<\/\1\s*>/gi,
          " "
        )
    )
  );
  const totalUnlinkedWords = measureHtmlLinkMetrics(preCleaned).unlinkedWords;

  const scan = (html: string, depth: number): string => {
    if (depth > 8 || !html) {
      return html;
    }
    const tagPattern = /<(\/?)(div|section|aside|nav|footer|ul|ol|article)(?=\s|>|\/)([^>]*)>/gi;
    const out: string[] = [];
    let cursor = 0;
    let match: RegExpExecArray | null;

    while ((match = tagPattern.exec(html))) {
      if (match[1] === "/") {
        continue;
      }
      const tag = (match[2] ?? "").toLowerCase();
      const attrs = match[3] ?? "";
      if (attrs.trimEnd().endsWith("/") || !RECIRC_CONTAINER_TAGS.has(tag)) {
        continue;
      }

      const bounds = findMatchingTagEnd(html, tag, match.index);
      if (!bounds) {
        continue;
      }
      const innerStart = tagPattern.lastIndex;
      const innerHtml = html.slice(innerStart, bounds.innerEnd);
      const isStructuralChrome = tag === "aside" || tag === "nav" || tag === "footer";
      const isAttrWidget = hasRecirculationAttr(attrs);

      if (isStructuralChrome || isAttrWidget) {
        const metrics = measureHtmlLinkMetrics(innerHtml);
        const holdsMajorityProse =
          totalUnlinkedWords > 0 &&
          metrics.unlinkedWords / totalUnlinkedWords > 0.45;

        if (!holdsMajorityProse) {
          // Preserve genuine <blockquote> pull quotes wrapped in <aside> when
          // it isn't flagged as a recirculation widget.
          if (
            tag === "aside" &&
            !isAttrWidget &&
            /<blockquote\b/i.test(innerHtml) &&
            metrics.unlinkedWords >= 6 &&
            metrics.totalTextLen > 0 &&
            metrics.linkedTextLen / metrics.totalTextLen < 0.5
          ) {
            const quotes = innerHtml.match(/<blockquote(?=\s|>)[^>]*>[\s\S]*?<\/blockquote\s*>/gi);
            if (quotes && quotes.length > 0) {
              out.push(html.slice(cursor, match.index));
              out.push(quotes.join("\n"));
              cursor = bounds.endIndex;
              tagPattern.lastIndex = bounds.endIndex;
              continue;
            }
          }

          out.push(html.slice(cursor, match.index));
          out.push(" ");
          cursor = bounds.endIndex;
          tagPattern.lastIndex = bounds.endIndex;
          continue;
        }
      }

      // If this container stays (either normal wrapper or protected >45% root),
      // keep scanning inside it for smaller nested widgets.
      if (/<(?:div|section|aside|nav|footer|ul|ol|article)\b/i.test(innerHtml)) {
        const cleanedInner = scan(innerHtml, depth + 1);
        if (cleanedInner !== innerHtml) {
          out.push(html.slice(cursor, innerStart));
          out.push(cleanedInner);
          out.push(html.slice(bounds.innerEnd, bounds.endIndex));
          cursor = bounds.endIndex;
        }
      }
      tagPattern.lastIndex = bounds.endIndex;
    }

    if (cursor === 0) {
      return html;
    }
    out.push(html.slice(cursor));
    return out.join("");
  };

  return stripSocialShareOverlays(scan(preCleaned, 0));
}

/**
 * Layer 2 (DOM wrapper pass) — Strips `<section>`, `<div>`, or `<ul>`/`<ol>`
 * containers anchored by a short recirculation heading (`Related Stories`,
 * `Read More`, `More from ...`, `Popular on ...`, etc.) when the remaining
 * content is predominantly links/images (low unlinked prose) and never exceeds
 * 45% of the article's unlinked prose words.
 */
export function stripHeadingAnchoredRecirculation(articleInnerHtml: string): string {
  if (!articleInnerHtml) {
    return "";
  }
  const totalUnlinkedWords = measureHtmlLinkMetrics(articleInnerHtml).unlinkedWords;

  const scan = (html: string, depth: number): string => {
    if (depth > 8 || !html) {
      return html;
    }
    const tagPattern = /<(\/?)(section|div)(?=\s|>|\/)([^>]*)>/gi;
    const out: string[] = [];
    let cursor = 0;
    let match: RegExpExecArray | null;

    while ((match = tagPattern.exec(html))) {
      if (match[1] === "/") {
        continue;
      }
      const tag = (match[2] ?? "").toLowerCase();
      const attrs = match[3] ?? "";
      if (attrs.trimEnd().endsWith("/")) {
        continue;
      }
      const bounds = findMatchingTagEnd(html, tag, match.index);
      if (!bounds) {
        continue;
      }
      const innerStart = tagPattern.lastIndex;
      const innerHtml = html.slice(innerStart, bounds.innerEnd);

      // Check the first heading/label tag inside this container (within leading markup).
      const leadingSlice = innerHtml.slice(0, 600);
      const labelMatch = leadingSlice.match(
        /^\s*(?:<(?:div|span|header)(?=\s|>)[^>]*>\s*)*<(h[2-6]|p|div|span)(?=\s|>)[^>]*>([\s\S]*?)<\/\1\s*>/i
      );
      if (labelMatch?.[2]) {
        const labelText = extractPlainTextFromHtml(labelMatch[2]);
        if (isRecirculationHeadingText(labelText)) {
          const restHtml = innerHtml.slice((labelMatch.index ?? 0) + labelMatch[0].length);
          const restMetrics = measureHtmlLinkMetrics(restHtml);
          const holdsMajorityProse =
            totalUnlinkedWords > 0 &&
            restMetrics.unlinkedWords / totalUnlinkedWords > 0.45;
          const isMostlyLinksOrCards =
            restMetrics.linkCount >= 1 &&
            (restMetrics.unlinkedWords < 25 ||
              (restMetrics.totalTextLen > 0 &&
                restMetrics.linkedTextLen / restMetrics.totalTextLen >= 0.55));
          const isEmptyRecircHeader =
            restMetrics.totalTextLen === 0 && /<(?:img|figure|a)\b/i.test(restHtml);
          if (!holdsMajorityProse && (isMostlyLinksOrCards || isEmptyRecircHeader)) {
            out.push(html.slice(cursor, match.index));
            out.push(" ");
            cursor = bounds.endIndex;
            tagPattern.lastIndex = bounds.endIndex;
            continue;
          }
        }
      }

      if (/<(?:section|div)\b/i.test(innerHtml)) {
        const cleanedInner = scan(innerHtml, depth + 1);
        if (cleanedInner !== innerHtml) {
          out.push(html.slice(cursor, innerStart));
          out.push(cleanedInner);
          out.push(html.slice(bounds.innerEnd, bounds.endIndex));
          cursor = bounds.endIndex;
        }
      }
      tagPattern.lastIndex = bounds.endIndex;
    }

    if (cursor === 0) {
      return html;
    }
    out.push(html.slice(cursor));
    return out.join("");
  };

  return scan(articleInnerHtml, 0);
}

/**
 * Returns true when an `alt` string looks like a long raw wire-service photo
 * description or agency credit rather than a concise editorial caption.
 */
export function isWireServiceAltText(alt: string | null | undefined): boolean {
  if (!alt) {
    return false;
  }
  const trimmed = alt.trim();
  if (!trimmed || trimmed === "Article image") {
    return false;
  }
  if (trimmed.length > 90) {
    return true;
  }
  return /\b(?:getty\s+images|shutterstock|ap\s+photo|associated\s+press|reuters|afp|wireimage|filmmagic|alamy|corbis|photo\s+by|courtesy\s+of|via\s+getty|epa-efe)\b/i.test(
    trimmed
  );
}
