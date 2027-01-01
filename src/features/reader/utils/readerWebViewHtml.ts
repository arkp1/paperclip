import type { HighlightColor, ReaderAnnotation } from "@/features/reader/services/annotationService";
import type {
  ReaderAlign,
  ReaderBackground,
  ReaderFont,
  ReaderWidth,
} from "@/features/reader/hooks/useReaderPreferences";

function isWireServiceAltText(alt: string): boolean {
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

/**
 * Identifies raw SEO keyword / slug-like `alt` strings (e.g.
 * `"the prestige hugh jackman backstage"`, `"hugh-jackman-still"`,
 * `"IMG_1234.jpg"`) so they stay on the `<img alt="...">` accessibility
 * attribute instead of being promoted to a visible `<figcaption>`.
 */
export function isLowSignalSeoAltText(alt: string): boolean {
  const trimmed = alt.trim();
  if (!trimmed || trimmed === "Article image") {
    return false;
  }
  // Hyphen or underscore slug strings (e.g. "the-prestige-hugh-jackman")
  if (/^[a-z0-9]+(?:[-_][a-z0-9]+)+$/i.test(trimmed)) {
    return true;
  }
  // Bare image filenames (e.g. "IMG_4821.jpg", "scene-still.webp")
  if (
    /\.(?:jpe?g|png|webp|avif|gif|heic)$/i.test(trimmed) &&
    !/\s/.test(trimmed)
  ) {
    return true;
  }
  const hasUppercase = /[A-Z]/.test(trimmed);
  const hasSentencePunctuation = /[.!?;:,"'”’()–—|/]/.test(trimmed);
  const words = trimmed.split(/\s+/);
  // All-lowercase keyword strings with no punctuation
  if (!hasUppercase && !hasSentencePunctuation && words.length >= 2) {
    return true;
  }
  // Single lowercase word placeholder (e.g. "photo", "image", "banner")
  if (!hasUppercase && words.length === 1) {
    return true;
  }
  return false;
}

export type ReaderWebViewListItem = {
  text: string;
  html?: string;
};

export type ReaderWebViewBlock =
  | {
      type: "heading" | "paragraph" | "quote";
      text: string;
      /** Optional pre-sanitized safe semantic inline HTML. */
      html?: string;
      level?: 2 | 3 | 4;
      blockKey: string;
      legacyKey: string;
    }
  | {
      type: "list";
      ordered?: boolean;
      items: ReaderWebViewListItem[];
      text: string;
      blockKey: string;
      legacyKey: string;
    }
  | {
      type: "code";
      text: string;
      blockKey: string;
      legacyKey: string;
    }
  | {
      type: "hr";
      blockKey: string;
    }
  | {
      type: "image";
      src: string;
      fallbackSrc?: string;
      poster?: string;
      mediaType?: "image" | "video";
      alt: string;
      caption?: string;
      captionHtml?: string;
      blockKey: string;
    };

export type ReaderWebViewStyleConfig = {
  background: ReaderBackground;
  font: ReaderFont;
  fontSize: number;
  lineHeightMultiplier: number;
  paragraphSpacing: number;
  width: ReaderWidth;
  align: ReaderAlign;
  paginate: boolean;
  viewportWidth: number;
  viewportHeight: number;
  safeBottom?: number;
  ttsAccentBg?: string;
  ttsAccentBorder?: string;
  ttsBottomPadding?: number;
};

export type ReaderWebViewDocumentInput = {
  title: string;
  domain: string;
  wordCount: number;
  blocks: ReaderWebViewBlock[];
  style: ReaderWebViewStyleConfig;
  highlights: ReaderAnnotation[];
  initialProgress?: number;
  initialOffset?: number;
  initialPageIndex?: number;
  initialMode?: "scroll" | "pages";
  searchQuery?: string;
  reduceMotion?: boolean;
};

export type ReaderWebViewHighlightPayload = {
  id: string;
  blockKey: string;
  legacyKey?: string;
  color: HighlightColor;
  note: string;
  startOffset?: number;
  endOffset?: number;
  selectedText?: string;
  globalStartOffset?: number;
  globalEndOffset?: number;
  quote?: string;
};

export type ReaderWebViewThemeTokens = {
  background: string;
  text: string;
  muted: string;
  link: string;
  linkDecoration: string;
  codeBg: string;
  hrColor: string;
  quoteBorder: string;
  isDark: boolean;
  highlightInk: string;
  tints: Record<HighlightColor, { background: string; border: string }>;
};

export function getReaderWebViewThemeTokens(
  background: ReaderBackground
): ReaderWebViewThemeTokens {
  switch (background) {
    case "sepia":
      return {
        background: "#F4ECD8",
        text: "#3B3023",
        muted: "#756550",
        link: "#6B4C2A",
        linkDecoration: "rgba(107, 76, 42, 0.45)",
        codeBg: "rgba(59, 48, 35, 0.09)",
        hrColor: "rgba(59, 48, 35, 0.18)",
        quoteBorder: "rgba(117, 101, 80, 0.48)",
        isDark: false,
        highlightInk: "#1B1916",
        tints: {
          yellow: { background: "#FFF1A8", border: "#D9B93F" },
          green: { background: "#CDEBD3", border: "#5B9B68" },
          blue: { background: "#CFE5F5", border: "#5A8FB5" },
          pink: { background: "#F7D3DF", border: "#B96A87" },
        },
      };
    case "grey":
      return {
        background: "#303234",
        text: "#ECE9E4",
        muted: "#B9B4AD",
        link: "#9CC5F0",
        linkDecoration: "rgba(156, 197, 240, 0.50)",
        codeBg: "rgba(255, 255, 255, 0.10)",
        hrColor: "rgba(236, 233, 228, 0.18)",
        quoteBorder: "rgba(185, 180, 173, 0.50)",
        isDark: true,
        highlightInk: "#F6F3EC",
        tints: {
          yellow: { background: "#4A421B", border: "#FFE082" },
          green: { background: "#24452B", border: "#9ED8A9" },
          blue: { background: "#1E3547", border: "#9CCBE8" },
          pink: { background: "#4A2733", border: "#F0AFC4" },
        },
      };
    case "black":
      return {
        background: "#000000",
        text: "#E8E5DD",
        muted: "rgba(232,229,221,0.58)",
        link: "#9CC5F0",
        linkDecoration: "rgba(156, 197, 240, 0.50)",
        codeBg: "rgba(255, 255, 255, 0.11)",
        hrColor: "rgba(232, 229, 221, 0.20)",
        quoteBorder: "rgba(232, 229, 221, 0.36)",
        isDark: true,
        highlightInk: "#F6F3EC",
        tints: {
          yellow: { background: "#4A421B", border: "#FFE082" },
          green: { background: "#24452B", border: "#9ED8A9" },
          blue: { background: "#1E3547", border: "#9CCBE8" },
          pink: { background: "#4A2733", border: "#F0AFC4" },
        },
      };
    case "white":
    default:
      return {
        background: "#FFFFFF",
        text: "#1B1B1B",
        muted: "#5D5A57",
        link: "#2E5B9A",
        linkDecoration: "rgba(46, 91, 154, 0.45)",
        codeBg: "rgba(0, 0, 0, 0.06)",
        hrColor: "rgba(27, 27, 27, 0.14)",
        quoteBorder: "rgba(27, 27, 27, 0.28)",
        isDark: false,
        highlightInk: "#1B1916",
        tints: {
          yellow: { background: "#FFF1A8", border: "#D9B93F" },
          green: { background: "#CDEBD3", border: "#5B9B68" },
          blue: { background: "#CFE5F5", border: "#5A8FB5" },
          pink: { background: "#F7D3DF", border: "#B96A87" },
        },
      };
  }
}

export function getReaderWebViewFontStack(font: ReaderFont): string {
  switch (font) {
    case "serif":
      return 'Georgia, "Noto Serif", "Droid Serif", serif';
    case "mono":
      return '"JetBrains Mono", "Roboto Mono", ui-monospace, monospace';
    case "sans":
    default:
      return 'system-ui, -apple-system, "Roboto", "Noto Sans", sans-serif';
  }
}

export function computeReaderSidePadding(
  widthMode: ReaderWidth,
  viewportWidth: number
): { left: number; right: number; maxWidth: number } {
  const safeVw = Math.max(240, Math.round(viewportWidth));
  const contentWidth =
    widthMode === "narrow"
      ? Math.min(560, safeVw - 80)
      : widthMode === "wide"
        ? safeVw - 16
        : Math.min(680, safeVw - 48);
  const clampedMax = Math.max(220, contentWidth);
  const outerSide = Math.max(0, Math.floor((safeVw - clampedMax) / 2));
  return {
    left: outerSide + 16,
    right: outerSide + 26,
    maxWidth: clampedMax,
  };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function isSafeDisplayImageUri(uri: string): boolean {
  const trimmed = uri.trim();
  return (
    trimmed.startsWith("file://") ||
    trimmed.startsWith("content://") ||
    trimmed.startsWith("data:image/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  );
}

/**
 * Detects looping cinemagraph or ambient video URLs (MP4, WebM, M4V, or CDN
 * video transcode filters such as The Atlantic's `filters:format(vp9)`).
 */
export function isVideoMediaUrl(url: string): boolean {
  if (!url) {
    return false;
  }
  const trimmed = url.trim().toLowerCase();
  const withoutHash = trimmed.split("#")[0] ?? trimmed;
  const withoutQuery = withoutHash.split("?")[0] ?? withoutHash;
  if (/\.(mp4|webm|m4v)$/.test(withoutQuery)) {
    return true;
  }
  if (/filters:format\((vp9|mp4|webm)\)/.test(withoutHash)) {
    return true;
  }
  if (/[?&](?:format|fm)=(mp4|webm|vp9)(?:&|$)/.test(withoutHash)) {
    return true;
  }
  return false;
}

export type TextLinkPart =
  | { type: "text"; value: string }
  | { type: "link"; value: string };

/**
 * Splits plain text into literal text spans and safe HTTP(S) external links
 * without altering character offsets across the concatenated output.
 */
export function splitTextIntoLinkParts(text: string): TextLinkPart[] {
  const parts: TextLinkPart[] = [];
  const urlPattern = /https?:\/\/[^\s)]+/gi;
  let cursor = 0;
  let match: RegExpExecArray | null;

  const pushText = (value: string) => {
    if (!value) return;
    const prev = parts[parts.length - 1];
    if (prev && prev.type === "text") {
      prev.value += value;
    } else {
      parts.push({ type: "text", value });
    }
  };

  while ((match = urlPattern.exec(text))) {
    pushText(text.slice(cursor, match.index));
    const cleanUrl = match[0].replace(/[.,;:!?]+$/, "");
    if (cleanUrl) {
      parts.push({ type: "link", value: cleanUrl });
    }
    cursor = match.index + cleanUrl.length;
    if (cleanUrl.length < match[0].length) {
      pushText(match[0].slice(cleanUrl.length));
      cursor = match.index + match[0].length;
    }
  }

  pushText(text.slice(cursor));
  return parts;
}

const RENDER_SAFE_INLINE_TAGS = new Set([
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

/**
 * Defense-in-depth sanitizer run right before emitting pre-sanitized inline
 * HTML into the WebView document so stale/crafted SQLite cache rows can never
 * inject scripts, event handlers, inline publisher styles, or unsafe URLs.
 */
function sanitizeRichInlineForRender(rawHtml: string): string {
  const tokenPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>|([^<]+)|</g;
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(rawHtml))) {
    if (match[4] !== undefined) {
      out.push(
        match[4]
          .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
      );
      continue;
    }
    if (match[2] === undefined) {
      out.push("&lt;");
      continue;
    }
    const isClosing = match[1] === "/";
    const tag = match[2].toLowerCase();
    const attrs = match[3] ?? "";
    if (!RENDER_SAFE_INLINE_TAGS.has(tag)) {
      continue;
    }
    if (tag === "br") {
      if (!isClosing) out.push("<br />");
      continue;
    }
    if (isClosing) {
      out.push(`</${tag}>`);
      continue;
    }
    if (tag === "a") {
      const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? "").trim();
      if (/^https?:\/\//i.test(href)) {
        out.push(`<a href="${escapeHtml(href.replace(/&amp;/gi, "&"))}" data-external="1">`);
      }
      continue;
    }
    out.push(`<${tag}>`);
  }
  return out.join("");
}

function renderInlineHtml(text: string): string {
  const parts = splitTextIntoLinkParts(text);
  let out = "";
  for (const part of parts) {
    if (part.type === "link") {
      const escaped = escapeHtml(part.value);
      out += `<a href="${escaped}" data-external="1">${escaped}</a>`;
    } else {
      out += escapeHtml(part.value);
    }
  }
  return out;
}

function renderBlockHtml(
  block: ReaderWebViewBlock,
  reduceMotion = false
): string {
  if (block.type === "hr") {
    return `<hr class="pc-hr" data-block-key="${escapeHtml(block.blockKey)}" />`;
  }

  if (block.type === "image") {
    if (!isSafeDisplayImageUri(block.src)) {
      return "";
    }
    const safeSrc = escapeHtml(block.src);
    const safeFallback =
      block.fallbackSrc && isSafeDisplayImageUri(block.fallbackSrc)
        ? escapeHtml(block.fallbackSrc)
        : "";
    const captionInner = block.captionHtml
      ? sanitizeRichInlineForRender(block.captionHtml)
      : block.caption
        ? escapeHtml(block.caption)
        : block.alt &&
            block.alt !== "Article image" &&
            !isWireServiceAltText(block.alt) &&
            !isLowSignalSeoAltText(block.alt)
          ? escapeHtml(block.alt)
          : "";
    const safeAlt = escapeHtml(block.alt || block.caption || "Article image");
    const captionHtml = captionInner
      ? `<figcaption class="pc-caption">${captionInner}</figcaption>`
      : "";
    const isVideo =
      block.mediaType === "video" || isVideoMediaUrl(block.src);
    if (isVideo) {
      const safePoster =
        block.poster && isSafeDisplayImageUri(block.poster)
          ? escapeHtml(block.poster)
          : safeFallback;
      const autoplayAttr = reduceMotion ? "" : " autoplay";
      return `<figure class="pc-figure" data-block-key="${escapeHtml(block.blockKey)}"><video class="pc-video" src="${safeSrc}"${safePoster ? ` poster="${safePoster}" data-poster-src="${safePoster}"` : ""}${autoplayAttr} loop muted playsinline preload="auto" disablepictureinpicture aria-label="${safeAlt}"></video>${captionHtml}</figure>`;
    }
    return `<figure class="pc-figure" data-block-key="${escapeHtml(block.blockKey)}"><img class="pc-image" src="${safeSrc}"${safeFallback ? ` data-fallback-src="${safeFallback}"` : ""} alt="${safeAlt}" decoding="async" />${captionHtml}</figure>`;
  }

  const attrs = `data-block-key="${escapeHtml(block.blockKey)}" data-legacy-key="${escapeHtml(block.legacyKey)}"`;

  if (block.type === "list") {
    const tag = block.ordered ? "ol" : "ul";
    const itemsHtml = block.items
      .map((item) => {
        const itemInner = item.html
          ? sanitizeRichInlineForRender(item.html)
          : renderInlineHtml(item.text);
        return `<li>${itemInner}</li>`;
      })
      .join("");
    return `<${tag} class="pc-block pc-list pc-${tag}" ${attrs}>${itemsHtml}</${tag}>`;
  }

  if (block.type === "code") {
    return `<pre class="pc-block pc-pre" ${attrs}><code>${escapeHtml(block.text)}</code></pre>`;
  }

  const inner = block.html
    ? sanitizeRichInlineForRender(block.html)
    : renderInlineHtml(block.text);

  if (block.type === "heading") {
    const level: 2 | 3 | 4 =
      block.level === 3 ? 3 : block.level === 4 ? 4 : 2;
    return `<h${level} class="pc-block pc-heading pc-h${level}" ${attrs}>${inner}</h${level}>`;
  }
  if (block.type === "quote") {
    return `<blockquote class="pc-block pc-quote" ${attrs}>${inner}</blockquote>`;
  }
  return `<p class="pc-block pc-paragraph" ${attrs}>${inner}</p>`;
}

export function buildCssVarsPayload(style: ReaderWebViewStyleConfig) {
  const tokens = getReaderWebViewThemeTokens(style.background);
  const pad = computeReaderSidePadding(style.width, style.viewportWidth);
  const bodyLineHeightPx = Math.round(style.fontSize * style.lineHeightMultiplier);
  const h2Size = style.fontSize + 6;
  const h3Size = style.fontSize + 3;
  const h4Size = style.fontSize + 1;
  const titleFontSize = style.fontSize + 12;
  const titleLineHeightPx = Math.round(titleFontSize * 1.2);
  const safeVw = Math.max(240, Math.round(style.viewportWidth));
  const safeVh = Math.max(240, Math.round(style.viewportHeight));

  return {
    paginate: style.paginate,
    viewportWidth: safeVw,
    viewportHeight: safeVh,
    vars: {
      "--bg": tokens.background,
      "--text": tokens.text,
      "--muted": tokens.muted,
      "--link-color": tokens.link,
      "--link-decoration": tokens.linkDecoration,
      "--code-bg": tokens.codeBg,
      "--hr-color": tokens.hrColor,
      "--quote-border": tokens.quoteBorder,
      "--font-family": getReaderWebViewFontStack(style.font),
      "--font-size": `${style.fontSize}px`,
      "--line-height": `${bodyLineHeightPx}px`,
      "--heading-size": `${h2Size}px`,
      "--heading-line-height": `${Math.round(h2Size * 1.25)}px`,
      "--h2-size": `${h2Size}px`,
      "--h2-line-height": `${Math.round(h2Size * 1.25)}px`,
      "--h3-size": `${h3Size}px`,
      "--h3-line-height": `${Math.round(h3Size * 1.28)}px`,
      "--h4-size": `${h4Size}px`,
      "--h4-line-height": `${Math.round(h4Size * 1.3)}px`,
      "--title-size": `${titleFontSize}px`,
      "--title-line-height": `${titleLineHeightPx}px`,
      "--paragraph-gap": `${style.paragraphSpacing}px`,
      "--text-align": style.align,
      "--pad-left": `${pad.left}px`,
      "--pad-right": `${pad.right}px`,
      "--content-max-width": `${pad.maxWidth}px`,
      "--page-width": `${safeVw}px`,
      "--page-height": `${safeVh}px`,
      "--page-pad-top": "12px",
      "--page-pad-bottom": "12px",
      "--scroll-pad-top": "12px",
      "--safe-bottom": `${Math.max(0, Math.round(style.safeBottom ?? 0))}px`,
      "--tts-pad-bottom": `${Math.max(0, Math.round(style.ttsBottomPadding ?? 0))}px`,
      "--tts-bg": style.ttsAccentBg || (tokens.isDark ? "rgba(216, 206, 240, 0.36)" : "rgba(118, 99, 168, 0.26)"),
      "--tts-border": style.ttsAccentBorder || (tokens.isDark ? "rgba(216, 206, 240, 0.70)" : "rgba(118, 99, 168, 0.58)"),
      "--image-height": style.paginate ? "150px" : "220px",
      "--gallery-bg": tokens.isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.06)",
      "--gallery-accent": tokens.text,
      "--gallery-btn-bg": tokens.isDark ? "rgba(20, 20, 22, 0.70)" : "rgba(255, 255, 255, 0.86)",
      "--gallery-btn-ink": tokens.isDark ? "#FFFFFF" : "#1B1B1B",
      "--gallery-btn-border": tokens.isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(0, 0, 0, 0.12)",
      "--gallery-dot": tokens.isDark ? "rgba(232, 229, 221, 0.35)" : "rgba(27, 27, 27, 0.25)",
      "--hl-ink": tokens.highlightInk,
      "--hl-yellow-bg": tokens.tints.yellow.background,
      "--hl-yellow-border": tokens.tints.yellow.border,
      "--hl-green-bg": tokens.tints.green.background,
      "--hl-green-border": tokens.tints.green.border,
      "--hl-blue-bg": tokens.tints.blue.background,
      "--hl-blue-border": tokens.tints.blue.border,
      "--hl-pink-bg": tokens.tints.pink.background,
      "--hl-pink-border": tokens.tints.pink.border,
      "--sel-bg": tokens.isDark ? "rgba(130, 177, 255, 0.42)" : "rgba(104, 83, 184, 0.28)",
      "--sel-ink": tokens.isDark ? "#FFFFFF" : "#1B1B1B",
    },
  };
}

function normalizeHighlights(
  annotations: ReaderAnnotation[]
): ReaderWebViewHighlightPayload[] {
  return annotations.map((item) => ({
    id: item.id,
    blockKey: item.blockKey,
    color: item.color,
    note: item.note,
    startOffset: item.startOffset,
    endOffset: item.endOffset,
    selectedText: item.selectedText,
    globalStartOffset: item.globalStartOffset,
    globalEndOffset: item.globalEndOffset,
    quote: item.quote ?? item.selectedText,
  }));
}

/**
 * Generates a self-contained offline HTML document for Paperclip's WebView reader.
 * Contains zero external scripts, fonts, or stylesheets.
 */
export function buildReaderDocumentHtml(
  input: ReaderWebViewDocumentInput
): string {
  const initialCss = buildCssVarsPayload(input.style);
  const cssVarDeclarations = Object.entries(initialCss.vars)
    .map(([key, value]) => `${key}: ${value};`)
    .join("\n        ");

  const readMinutes =
    input.wordCount > 0
      ? ` · ${Math.max(1, Math.round(input.wordCount / 220))} min read`
      : "";
  const metaText = `${input.domain}${readMinutes}`;

  const bodyBlocksHtml = input.blocks
    .map((block) => renderBlockHtml(block, Boolean(input.reduceMotion)))
    .join("\n");
  const initialStateJson = safeJsonForScript({
    paginate: input.style.paginate,
    viewportWidth: initialCss.viewportWidth,
    viewportHeight: initialCss.viewportHeight,
    highlights: normalizeHighlights(input.highlights),
    initialProgress: Math.max(0, Math.min(1, input.initialProgress ?? 0)),
    initialOffset: Math.max(0, input.initialOffset ?? 0),
    initialPageIndex: Math.max(0, input.initialPageIndex ?? 0),
    initialMode: input.initialMode ?? (input.style.paginate ? "pages" : "scroll"),
    searchQuery: input.searchQuery ?? "",
    reduceMotion: Boolean(input.reduceMotion),
  });

  const bodyClass = input.style.paginate ? "mode-pages" : "mode-scroll";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  :root {
    ${cssVarDeclarations}
  }
  * {
    box-sizing: border-box;
    scrollbar-width: none;
    -webkit-tap-highlight-color: transparent;
  }
  ::-webkit-scrollbar {
    display: none;
    width: 0;
    height: 0;
  }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--bg);
    color: var(--text);
    font-family: var(--font-family);
    font-synthesis: weight style;
    overscroll-behavior: none;
    -webkit-text-size-adjust: 100%;
    -webkit-touch-callout: none;
    user-select: none;
    -webkit-user-select: none;
  }
  #reader-scroller {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: var(--bg);
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: none;
  }
  body.mode-scroll #reader-scroller {
    overflow-y: auto;
    overflow-x: hidden;
  }
  body.mode-pages #reader-scroller {
    overflow: hidden;
    overscroll-behavior: none;
  }
  body.mode-pages.has-selection #reader-scroller {
    overflow: hidden;
    user-select: text;
    -webkit-user-select: text;
  }
  #snap-track {
    display: none;
  }
  #reader-page-inner {
    position: relative;
    z-index: 1;
    width: 100%;
  }
  body.mode-scroll #reader-page-inner {
    padding-top: var(--scroll-pad-top);
    padding-bottom: calc(148px + var(--tts-pad-bottom, 0px) + var(--safe-bottom, 0px));
    display: flex;
    justify-content: center;
  }
  body.mode-pages #reader-page-inner {
    height: var(--page-height);
    width: 100%;
    padding: 0;
    overflow: hidden;
  }
  #article-columns {
    width: 100%;
  }
  body.mode-scroll #article-columns {
    max-width: 100%;
    height: auto;
  }
  body.mode-pages #article-columns {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  #pages-stage {
    display: none;
  }
  body.mode-pages #pages-stage {
    display: block;
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--bg);
  }
  body.mode-pages.pages-ready #article-columns {
    display: none;
  }
  .pc-page {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    padding-top: var(--page-pad-top);
    padding-bottom: calc(var(--page-pad-bottom) + var(--tts-pad-bottom, 0px));
    overflow: hidden;
    background: var(--bg);
    display: none;
    user-select: text;
    -webkit-user-select: text;
  }
  /* At rest, active page sits strictly at (0,0) with ZERO transform, ZERO scrollLeft,
     and ZERO CSS multicolumn so Android Chromium's native selection handles behave
     identically on Page 1, 2, 3, 5, and 50. */
  .pc-page.is-active {
    display: block;
    position: relative;
    transform: none;
    z-index: 2;
  }
  .pc-page.is-sliding {
    display: block;
    position: absolute;
    top: 0;
    left: 0;
    will-change: transform;
    z-index: 3;
  }
  .pc-header {
    padding-left: var(--pad-left);
    padding-right: var(--pad-right);
    margin: 0 0 var(--paragraph-gap) 0;
    break-inside: avoid;
    -webkit-column-break-inside: avoid;
    user-select: none;
    -webkit-user-select: none;
  }
  .pc-title {
    margin: 0 0 8px 0;
    font-family: var(--font-family);
    font-size: var(--title-size);
    line-height: var(--title-line-height);
    font-weight: 700;
    letter-spacing: -0.4px;
    color: var(--text);
    overflow-wrap: break-word;
  }
  .pc-meta {
    margin: 0 0 8px 0;
    font-family: var(--font-family);
    font-size: 12px;
    line-height: 18px;
    color: var(--muted);
  }
  #article-body {
    user-select: text;
    -webkit-user-select: text;
  }
  .pc-block {
    margin: 0 0 var(--paragraph-gap) 0;
    padding-left: var(--pad-left);
    padding-right: var(--pad-right);
    font-family: var(--font-family);
    font-size: var(--font-size);
    line-height: var(--line-height);
    text-align: var(--text-align);
    color: var(--text);
    orphans: 2;
    widows: 2;
    overflow-wrap: break-word;
    user-select: text;
    -webkit-user-select: text;
  }
  .pc-heading {
    margin-top: 22px;
    margin-bottom: 10px;
    font-size: var(--h2-size);
    line-height: var(--h2-line-height);
    font-weight: 700;
    letter-spacing: -0.2px;
    text-align: left;
    break-after: avoid;
    -webkit-column-break-after: avoid;
    break-inside: avoid;
    -webkit-column-break-inside: avoid;
  }
  .pc-h2 {
    margin-top: 24px;
    margin-bottom: 10px;
    font-size: var(--h2-size);
    line-height: var(--h2-line-height);
  }
  .pc-h3 {
    margin-top: 20px;
    margin-bottom: 8px;
    font-size: var(--h3-size);
    line-height: var(--h3-line-height);
  }
  .pc-h4 {
    margin-top: 16px;
    margin-bottom: 6px;
    font-size: var(--h4-size);
    line-height: var(--h4-line-height);
  }
  .pc-quote {
    font-style: italic;
    color: var(--muted);
    margin-left: var(--pad-left);
    margin-right: var(--pad-right);
    padding-left: 16px;
    padding-right: 0;
    border-left: 3px solid var(--quote-border);
  }
  .pc-list {
    margin: 0 0 var(--paragraph-gap) 0;
    padding-left: calc(var(--pad-left) + 22px);
    padding-right: var(--pad-right);
    font-family: var(--font-family);
    font-size: var(--font-size);
    line-height: var(--line-height);
    font-synthesis: weight style;
    color: var(--text);
    text-align: left;
    user-select: text;
    -webkit-user-select: text;
  }
  .pc-list li {
    margin: 0 0 8px 0;
    padding-left: 2px;
    overflow-wrap: break-word;
  }
  .pc-list li:last-child {
    margin-bottom: 0;
  }
  strong, b {
    font-weight: 700;
  }
  em, i {
    font-style: italic;
  }
  strong em, em strong, b i, i b, strong i, i strong, b em, em b {
    font-weight: 700;
    font-style: italic;
  }
  u {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 2px;
  }
  s {
    text-decoration: line-through;
  }
  sup, sub {
    font-size: 0.75em;
    line-height: 0;
    position: relative;
    vertical-align: baseline;
  }
  sup {
    top: -0.45em;
  }
  sub {
    bottom: -0.2em;
  }
  code {
    font-family: "JetBrains Mono", "Roboto Mono", ui-monospace, monospace;
    font-size: 0.88em;
    background: var(--code-bg);
    padding: 1px 5px;
    border-radius: 5px;
  }
  .pc-pre {
    font-family: "JetBrains Mono", "Roboto Mono", ui-monospace, monospace;
    font-size: 0.85em;
    line-height: 1.48;
    background: var(--code-bg);
    margin: 0 var(--pad-right) var(--paragraph-gap) var(--pad-left);
    padding: 12px 14px;
    border-radius: 10px;
    overflow-x: auto;
    white-space: pre-wrap;
    word-break: break-word;
    text-align: left;
  }
  .pc-pre code {
    background: none;
    padding: 0;
    border-radius: 0;
    font-size: inherit;
  }
  .pc-hr {
    border: none;
    border-top: 1px solid var(--hr-color);
    margin: 22px var(--pad-right) 22px var(--pad-left);
  }
  .pc-figure {
    margin: 0 0 var(--paragraph-gap) 0;
    padding-left: var(--pad-left);
    padding-right: var(--pad-right);
    break-inside: avoid;
    -webkit-column-break-inside: avoid;
    user-select: none;
    -webkit-user-select: none;
  }
  .pc-image,
  .pc-video {
    display: block;
    width: 100%;
    height: var(--image-height);
    max-height: 40vh;
    object-fit: cover;
    border-radius: 14px;
    background: rgba(120, 112, 130, 0.12);
    pointer-events: auto;
  }
  .pc-caption {
    margin: 8px 0 0 0;
    font-family: var(--font-family);
    font-size: 0.85em;
    line-height: 1.4;
    font-synthesis: weight style;
    color: var(--muted);
    user-select: none;
    -webkit-user-select: none;
  }
  .pc-gallery {
    margin: 18px 0;
    padding-left: var(--pad-left);
    padding-right: var(--pad-right);
    break-inside: avoid;
    page-break-inside: avoid;
    -webkit-column-break-inside: avoid;
    user-select: none;
    -webkit-user-select: none;
  }
  .pc-gallery-stage {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 10;
    max-height: 44vh;
    border-radius: 14px;
    overflow: hidden;
    background: var(--gallery-bg);
    touch-action: pan-y pinch-zoom;
  }
  .pc-gallery-track {
    display: flex;
    width: 100%;
    height: 100%;
    transform: translate3d(0, 0, 0);
    transition: transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
    will-change: transform;
  }
  .pc-gallery-track.is-dragging,
  .pc-gallery-track.is-instant {
    transition: none;
  }
  .pc-gallery-slide {
    flex: 0 0 100%;
    width: 100%;
    height: 100%;
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .pc-gallery-slide img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: auto;
    -webkit-user-drag: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .pc-gallery-slide img.is-contain {
    object-fit: contain;
  }
  .pc-gallery-counter {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 3;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.58);
    color: #FFFFFF;
    font-family: var(--font-family);
    font-size: 11px;
    line-height: 15px;
    font-weight: 600;
    letter-spacing: 0.2px;
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    pointer-events: none;
  }
  .pc-gallery-btn {
    position: absolute;
    bottom: 10px;
    z-index: 4;
    width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid var(--gallery-btn-border);
    background: var(--gallery-btn-bg);
    color: var(--gallery-btn-ink);
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 22px;
    line-height: 1;
    font-weight: 500;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
    -webkit-appearance: none;
    appearance: none;
    touch-action: manipulation;
  }
  .pc-gallery-prev {
    right: 54px;
  }
  .pc-gallery-next {
    right: 10px;
  }
  .pc-gallery-btn:disabled {
    opacity: 0.34;
    cursor: default;
  }
  .pc-gallery-btn:active:not(:disabled) {
    transform: scale(0.94);
  }
  .pc-gallery-caption {
    margin: 8px 0 0 0;
    font-family: var(--font-family);
    font-size: 0.85em;
    line-height: 1.4;
    font-synthesis: weight style;
    color: var(--muted);
    user-select: none;
    -webkit-user-select: none;
  }
  .pc-gallery-caption.is-hidden {
    display: none;
  }
  .pc-gallery-thumbs {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
    padding: 2px 0;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-x;
  }
  .pc-gallery-thumb {
    flex: 0 0 48px;
    width: 48px;
    height: 36px;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 8px;
    overflow: hidden;
    background: var(--gallery-bg);
    opacity: 0.55;
    cursor: pointer;
    transition: opacity 150ms ease, border-color 150ms ease;
    -webkit-appearance: none;
    appearance: none;
  }
  .pc-gallery-thumb.is-active {
    opacity: 1;
    border-color: var(--gallery-accent);
  }
  .pc-gallery-thumb-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    -webkit-user-drag: none;
  }
  .pc-gallery-dots {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    margin-top: 10px;
    flex-wrap: wrap;
    touch-action: manipulation;
  }
  .pc-gallery-dot {
    width: 7px;
    height: 7px;
    padding: 0;
    border: none;
    border-radius: 999px;
    background: var(--gallery-dot);
    cursor: pointer;
    transition: transform 150ms ease, background 150ms ease;
    -webkit-appearance: none;
    appearance: none;
  }
  .pc-gallery-dot.is-active {
    background: var(--gallery-accent);
    transform: scale(1.3);
  }
  #article-body ::selection,
  .pc-block ::selection,
  .pc-block::selection,
  .pc-list ::selection {
    background: var(--sel-bg);
    color: var(--sel-ink);
  }
  a {
    color: var(--link-color);
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-decoration-color: var(--link-decoration);
    text-underline-offset: 2px;
  }
  mark.pc-hl,
  mark.pc-hl[data-has-note],
  mark.pc-hl-note {
    color: var(--hl-ink);
    border-radius: 3px;
    padding: 0 2px;
    text-decoration: none !important;
    border-bottom: none !important;
    box-shadow: none !important;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
    cursor: pointer;
  }
  mark.pc-hl[data-color="yellow"] {
    background: var(--hl-yellow-bg);
  }
  mark.pc-hl[data-color="green"] {
    background: var(--hl-green-bg);
  }
  mark.pc-hl[data-color="blue"] {
    background: var(--hl-blue-bg);
  }
  mark.pc-hl[data-color="pink"] {
    background: var(--hl-pink-bg);
  }
  mark.pc-search-hit {
    background: #FFE082;
    color: #241B00;
    border-radius: 2px;
    padding: 0 1px;
  }
  mark.pc-search-hit.pc-search-active {
    background: #FFB300;
    color: #1A1200;
  }
  mark.pc-tts,
  span.paperclip-tts-active,
  mark.paperclip-tts-active {
    background: var(--tts-bg);
    color: var(--text);
    border-radius: 5px;
    padding: 1px 3px;
    text-decoration: none !important;
    border-bottom: 2px solid var(--tts-border) !important;
    box-shadow: none !important;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }
  .pc-block.pc-tts-block {
    background: var(--tts-bg);
    border-radius: 10px;
    border-bottom: 2px solid var(--tts-border);
  }
  .pc-note {
    display: block;
    margin: -8px var(--pad-right) var(--paragraph-gap) var(--pad-left);
    padding-left: 12px;
    border-left: 2px solid var(--muted);
    font-size: 12px;
    line-height: 18px;
    font-style: italic;
    color: var(--muted);
    user-select: none;
    -webkit-user-select: none;
    break-inside: avoid;
    -webkit-column-break-inside: avoid;
  }
  .pc-note[data-color="yellow"] { border-left-color: var(--hl-yellow-border); }
  .pc-note[data-color="green"] { border-left-color: var(--hl-green-border); }
  .pc-note[data-color="blue"] { border-left-color: var(--hl-blue-border); }
  .pc-note[data-color="pink"] { border-left-color: var(--hl-pink-border); }
</style>
</head>
<body class="${bodyClass}">
  <div id="reader-scroller">
    <div id="snap-track" aria-hidden="true"></div>
    <div id="reader-page-inner">
      <article id="article-columns">
        <header class="pc-header">
          <h1 class="pc-title">${escapeHtml(input.title)}</h1>
          <p class="pc-meta">${escapeHtml(metaText)}</p>
        </header>
        <section id="article-body">
          ${bodyBlocksHtml}
        </section>
      </article>
      <div id="pages-stage" aria-label="Article pages"></div>
    </div>
  </div>
<script>
(function () {
  var state = ${initialStateJson};
  var scroller = document.getElementById('reader-scroller');
  var snapTrack = document.getElementById('snap-track');
  var columns = document.getElementById('article-columns');
  var bodyRoot = document.getElementById('article-body');
  var pagesStage = document.getElementById('pages-stage');
  var pageElements = [];

  function extractGallerySlideData(node) {
    if (!node || node.nodeType !== 1) return null;
    var tag = (node.tagName || '').toLowerCase();
    if (tag === 'figure') {
      if (node.querySelector('video')) return null;
      var imgs = node.querySelectorAll('img');
      if (imgs.length !== 1) return null;
      var img = imgs[0];
      var src = img.getAttribute('src') || '';
      if (!src) return null;
      var cap = node.querySelector('figcaption');
      var capHtml = cap ? (cap.innerHTML || '').trim() : '';
      return {
        src: src,
        fallbackSrc: img.getAttribute('data-fallback-src') || '',
        alt: img.getAttribute('alt') || 'Article image',
        captionHtml: capHtml,
        blockKey: node.getAttribute('data-block-key') || ''
      };
    }
    if (tag === 'p') {
      if (node.querySelector('video')) return null;
      var pImgs = node.querySelectorAll('img');
      if (pImgs.length !== 1) return null;
      var pText = (node.textContent || '').replace(/\\s+/g, '').trim();
      if (pText.length > 0) return null;
      var pImg = pImgs[0];
      var pSrc = pImg.getAttribute('src') || '';
      if (!pSrc) return null;
      return {
        src: pSrc,
        fallbackSrc: pImg.getAttribute('data-fallback-src') || '',
        alt: pImg.getAttribute('alt') || 'Article image',
        captionHtml: '',
        blockKey: node.getAttribute('data-block-key') || ''
      };
    }
    if (tag === 'img') {
      var dSrc = node.getAttribute('src') || '';
      if (!dSrc) return null;
      return {
        src: dSrc,
        fallbackSrc: node.getAttribute('data-fallback-src') || '',
        alt: node.getAttribute('alt') || 'Article image',
        captionHtml: '',
        blockKey: ''
      };
    }
    return null;
  }

  function isIgnorableGallerySpacer(node) {
    if (!node) return false;
    if (node.nodeType === 3) {
      return (node.nodeValue || '').replace(/\\s+/g, '').length === 0;
    }
    if (node.nodeType !== 1) return true;
    var tag = (node.tagName || '').toLowerCase();
    if (tag === 'br') return true;
    if (tag === 'p') {
      if (node.querySelector('img, video, figure, iframe, svg')) return false;
      return (node.textContent || '').replace(/\\s+/g, '').length === 0;
    }
    return false;
  }

  function buildGalleryElement(slides) {
    var count = slides.length;
    var gallery = document.createElement('div');
    gallery.className = 'pc-gallery';
    gallery.setAttribute('data-active-index', '0');
    gallery.setAttribute('data-count', String(count));
    gallery.setAttribute('data-block-key', slides[0].blockKey || 'gallery');
    gallery.setAttribute('role', 'region');
    gallery.setAttribute('aria-label', 'Image gallery (' + count + ' images)');

    var stage = document.createElement('div');
    stage.className = 'pc-gallery-stage';

    var track = document.createElement('div');
    track.className = 'pc-gallery-track';

    for (var i = 0; i < count; i++) {
      var s = slides[i];
      var slideEl = document.createElement('div');
      slideEl.className = 'pc-gallery-slide';
      slideEl.setAttribute('data-slide-index', String(i));
      if (s.captionHtml) {
        slideEl.setAttribute('data-caption-html', s.captionHtml);
      }
      var slideImg = document.createElement('img');
      slideImg.className = 'pc-gallery-img';
      slideImg.src = s.src;
      if (s.fallbackSrc) slideImg.setAttribute('data-fallback-src', s.fallbackSrc);
      slideImg.alt = s.alt || 'Article image';
      slideImg.setAttribute('decoding', 'async');
      slideImg.setAttribute('draggable', 'false');
      slideEl.appendChild(slideImg);
      track.appendChild(slideEl);
    }
    stage.appendChild(track);

    var counter = document.createElement('div');
    counter.className = 'pc-gallery-counter';
    counter.setAttribute('aria-hidden', 'true');
    counter.textContent = '1 / ' + count;
    stage.appendChild(counter);

    var prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'pc-gallery-btn pc-gallery-prev';
    prevBtn.setAttribute('aria-label', 'Previous image');
    prevBtn.disabled = true;
    prevBtn.innerHTML = '<span aria-hidden="true">&#8249;</span>';
    stage.appendChild(prevBtn);

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'pc-gallery-btn pc-gallery-next';
    nextBtn.setAttribute('aria-label', 'Next image');
    nextBtn.disabled = count <= 1;
    nextBtn.innerHTML = '<span aria-hidden="true">&#8250;</span>';
    stage.appendChild(nextBtn);

    gallery.appendChild(stage);

    var caption = document.createElement('div');
    caption.className = slides[0].captionHtml ? 'pc-gallery-caption' : 'pc-gallery-caption is-hidden';
    caption.setAttribute('aria-hidden', 'true');
    if (slides[0].captionHtml) {
      caption.innerHTML = slides[0].captionHtml;
    }
    gallery.appendChild(caption);

    if (count <= 8) {
      var thumbs = document.createElement('div');
      thumbs.className = 'pc-gallery-thumbs';
      thumbs.setAttribute('aria-hidden', 'true');
      for (var t = 0; t < count; t++) {
        var tb = document.createElement('button');
        tb.type = 'button';
        tb.className = t === 0 ? 'pc-gallery-thumb is-active' : 'pc-gallery-thumb';
        tb.setAttribute('data-thumb-index', String(t));
        tb.setAttribute('aria-label', 'Image ' + (t + 1) + ' of ' + count);
        var tImg = document.createElement('img');
        tImg.className = 'pc-gallery-thumb-img';
        tImg.src = slides[t].src;
        if (slides[t].fallbackSrc) tImg.setAttribute('data-fallback-src', slides[t].fallbackSrc);
        tImg.alt = '';
        tImg.setAttribute('decoding', 'async');
        tImg.setAttribute('draggable', 'false');
        tb.appendChild(tImg);
        thumbs.appendChild(tb);
      }
      gallery.appendChild(thumbs);
    } else {
      var dots = document.createElement('div');
      dots.className = 'pc-gallery-dots';
      dots.setAttribute('aria-hidden', 'true');
      for (var d = 0; d < count; d++) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = d === 0 ? 'pc-gallery-dot is-active' : 'pc-gallery-dot';
        dot.setAttribute('data-thumb-index', String(d));
        dot.setAttribute('aria-label', 'Image ' + (d + 1) + ' of ' + count);
        dots.appendChild(dot);
      }
      gallery.appendChild(dots);
    }

    return gallery;
  }

  function groupConsecutiveImageGalleries(container) {
    if (!container || !container.childNodes) return;
    var nodes = Array.prototype.slice.call(container.childNodes);
    var runNodes = [];
    var runSlides = [];
    var trailingSpacers = [];

    function flushRun() {
      if (runSlides.length >= 2) {
        // Keep trailing spacer nodes outside the gallery.
        var toRemove = runNodes.slice(0, runNodes.length - trailingSpacers.length);
        var firstNode = toRemove[0];
        var galleryEl = buildGalleryElement(runSlides);
        container.insertBefore(galleryEl, firstNode);
        for (var r = 0; r < toRemove.length; r++) {
          if (toRemove[r].parentNode === container) {
            container.removeChild(toRemove[r]);
          }
        }
      }
      runNodes = [];
      runSlides = [];
      trailingSpacers = [];
    }

    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.nodeType === 1 && node.classList && node.classList.contains('pc-gallery')) {
        flushRun();
        continue;
      }
      var slideData = extractGallerySlideData(node);
      if (slideData) {
        runSlides.push(slideData);
        runNodes.push(node);
        trailingSpacers = [];
        continue;
      }
      if (runSlides.length > 0 && isIgnorableGallerySpacer(node)) {
        runNodes.push(node);
        trailingSpacers.push(node);
        continue;
      }
      flushRun();
    }
    flushRun();
  }

  // Group consecutive back-to-back images BEFORE snapshotting sourceBodyHtml for pagination.
  groupConsecutiveImageGalleries(bodyRoot);

  var sourceHeaderHtml = (columns.querySelector('.pc-header') || {}).outerHTML || '';
  var sourceBodyHtml = bodyRoot.innerHTML;
  var pagesBuiltSignature = '';

  var currentPage = 0;
  var totalPages = 1;
  var lastPostedProgress = -1;
  var lastPostedTime = 0;
  var scrollIdleTimer = null;
  var selectionTimer = null;
  var collapseGraceTimer = null;
  var suppressScrollReportUntil = 0;
  var currentSearchQuery = state.searchQuery || '';
  var currentSearchHits = [];
  var currentSearchIndex = 0;
  var ttsActive = false;
  var ttsFollowPaused = false;
  var ttsProgrammaticScrollUntil = 0;
  var ttsFollowVerifyTimer = null;
  var ttsFollowVerifyTimer2 = null;
  var pendingTtsPayload = null;
  var pendingTtsClear = false;
  var isPointerDown = false;
  var selectionSettleTimer = null;
  var pageAnimRaf = null;
  var activePageSwipe = null;

  function cancelPageAnimation() {
    if (pageAnimRaf !== null) {
      cancelAnimationFrame(pageAnimRaf);
      pageAnimRaf = null;
    }
  }

  function animateScrollLeftTo(targetLeft, durationMs) {
    cancelPageAnimation();
    var startLeft = scroller.scrollLeft;
    var delta = targetLeft - startLeft;
    if (Math.abs(delta) < 1 || durationMs <= 0 || state.reduceMotion) {
      scroller.scrollLeft = targetLeft;
      return;
    }
    var startTime = (window.performance && performance.now) ? performance.now() : Date.now();
    function step(now) {
      var ts = (typeof now === 'number') ? now : ((window.performance && performance.now) ? performance.now() : Date.now());
      var t = clamp((ts - startTime) / durationMs, 0, 1);
      // Crisp M3 cubic ease-out: 1 - (1 - t)^3
      var eased = 1 - Math.pow(1 - t, 3);
      scroller.scrollLeft = startLeft + delta * eased;
      if (t < 1) {
        pageAnimRaf = requestAnimationFrame(step);
      } else {
        scroller.scrollLeft = targetLeft;
        pageAnimRaf = null;
      }
    }
    pageAnimRaf = requestAnimationFrame(step);
  }

  function hasActiveDomSelection() {
    try {
      var s = window.getSelection();
      return Boolean(s && s.rangeCount > 0 && !s.isCollapsed);
    } catch (e) {
      return false;
    }
  }

  window.__paperclipPendingSelection = null;
  window.__paperclipLastValidRange = null;

  function post(msg) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(msg));
      }
    } catch (e) {}
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function getTextNodes(root) {
    var nodes = [];
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var node;
    while ((node = walker.nextNode())) {
      if (node.parentNode && node.parentNode.closest && node.parentNode.closest('.pc-note, .pc-caption, .pc-figure, .pc-gallery')) {
        continue;
      }
      nodes.push(node);
    }
    return nodes;
  }

  function getOffsetInRoot(root, targetNode, targetOffset) {
    var nodes = getTextNodes(root);
    var total = 0;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n === targetNode) {
        return total + targetOffset;
      }
      total += (n.nodeValue || '').length;
    }
    return null;
  }

  function getNodeOffsetFromRangePoint(root, container, offset) {
    if (container.nodeType === 3) {
      return getOffsetInRoot(root, container, offset);
    }
    var range = document.createRange();
    range.setStart(root, 0);
    try {
      range.setEnd(container, offset);
    } catch (e) {
      return null;
    }
    var clone = range.cloneContents();
    var skip = clone.querySelectorAll('.pc-note, .pc-caption, .pc-figure, .pc-gallery');
    for (var i = 0; i < skip.length; i++) {
      if (skip[i].parentNode) skip[i].parentNode.removeChild(skip[i]);
    }
    return (clone.textContent || '').length;
  }

  function closestBlock(node) {
    var el = node && node.nodeType === 3 ? node.parentElement : node;
    if (!el || !el.closest) return null;
    return el.closest('[data-block-key]');
  }

  function getBlockByKey(blockKey, legacyKey) {
    if (!blockKey && !legacyKey) return null;
    var blocks = getSearchRoot().querySelectorAll('.pc-block[data-block-key]');
    for (var i = 0; i < blocks.length; i++) {
      var el = blocks[i];
      if (blockKey && el.getAttribute('data-block-key') === blockKey) return el;
      if (blockKey && el.getAttribute('data-legacy-key') === blockKey) return el;
      if (legacyKey && el.getAttribute('data-legacy-key') === legacyKey) return el;
    }
    return null;
  }

  function getBlocksByKey(blockKey, legacyKey) {
    if (!blockKey && !legacyKey) return [];
    var blocks = getSearchRoot().querySelectorAll('.pc-block[data-block-key]');
    var out = [];
    for (var i = 0; i < blocks.length; i++) {
      var el = blocks[i];
      if ((blockKey && el.getAttribute('data-block-key') === blockKey) ||
          (blockKey && el.getAttribute('data-legacy-key') === blockKey) ||
          (legacyKey && el.getAttribute('data-legacy-key') === legacyKey)) {
        out.push(el);
      }
    }
    return out;
  }

  function getPageIndexOfElement(el) {
    if (!el || !el.closest) return -1;
    var pg = el.closest('.pc-page[data-page-index]');
    if (!pg) return -1;
    var idx = parseInt(pg.getAttribute('data-page-index') || '-1', 10);
    return isFinite(idx) ? idx : -1;
  }

  function wrapRangeInRoot(root, startOffset, endOffset, attrs) {
    if (endOffset <= startOffset) return false;
    var nodes = getTextNodes(root);
    var segments = [];
    var cursor = 0;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var len = (n.nodeValue || '').length;
      var nodeStart = cursor;
      var nodeEnd = cursor + len;
      cursor = nodeEnd;
      if (len === 0) continue;
      if (nodeEnd <= startOffset) continue;
      if (nodeStart >= endOffset) break;
      segments.push({
        node: n,
        start: Math.max(0, startOffset - nodeStart),
        end: Math.min(len, endOffset - nodeStart)
      });
    }
    if (segments.length === 0) return false;
    for (var j = segments.length - 1; j >= 0; j--) {
      var seg = segments[j];
      var target = seg.node;
      if (!target.parentNode) continue;
      if (seg.end < (target.nodeValue || '').length) {
        target.splitText(seg.end);
      }
      if (seg.start > 0) {
        target = target.splitText(seg.start);
      }
      var mark = document.createElement('mark');
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] !== undefined && attrs[k] !== null) {
          mark.setAttribute(k, String(attrs[k]));
        }
      }
      target.parentNode.replaceChild(mark, target);
      mark.appendChild(target);
    }
    return true;
  }

  function unwrapMarks(selector) {
    var marks = getSearchRoot().querySelectorAll(selector);
    var parents = [];
    for (var i = 0; i < marks.length; i++) {
      var mark = marks[i];
      var parent = mark.parentNode;
      if (!parent) continue;
      if (parents.indexOf(parent) < 0) parents.push(parent);
      while (mark.firstChild) {
        parent.insertBefore(mark.firstChild, mark);
      }
      parent.removeChild(mark);
    }
    for (var j = 0; j < parents.length; j++) {
      try { parents[j].normalize(); } catch (e) {}
    }
  }

  function clearNotes() {
    var notes = getSearchRoot().querySelectorAll('.pc-note');
    for (var i = 0; i < notes.length; i++) {
      if (notes[i].parentNode) notes[i].parentNode.removeChild(notes[i]);
    }
  }

  function getPlainText(root) {
    var nodes = getTextNodes(root);
    var out = '';
    for (var i = 0; i < nodes.length; i++) {
      out += nodes[i].nodeValue || '';
    }
    return out;
  }

  function normWs(s) {
    return String(s || '').replace(/\\s+/g, ' ').trim();
  }

  function applyHighlightItem(item) {
    var attrs = {
      'class': 'pc-hl',
      'data-hl-id': item.id,
      'data-color': item.color || 'yellow'
    };
    var quote = item.quote || item.selectedText || '';
    var normQuote = normWs(quote);
    var applied = false;
    var root = getSearchRoot();

    // In discrete paged mode, apply highlights across split .pc-block fragments
    // using data-global-offset / data-block-offset overlap math.
    if (state.paginate && pageElements.length > 0) {
      var allFrags = root.querySelectorAll('.pc-block[data-block-key]');
      if (typeof item.globalStartOffset === 'number' && typeof item.globalEndOffset === 'number' && item.globalEndOffset > item.globalStartOffset) {
        for (var gf = 0; gf < allFrags.length; gf++) {
          var fragG = allFrags[gf];
          var fragTextG = getPlainText(fragG);
          var fragGlobalStart = parseInt(fragG.getAttribute('data-global-offset') || '0', 10) || 0;
          var fragGlobalEnd = fragGlobalStart + fragTextG.length;
          var ovStart = Math.max(item.globalStartOffset, fragGlobalStart);
          var ovEnd = Math.min(item.globalEndOffset, fragGlobalEnd);
          if (ovEnd > ovStart) {
            if (wrapRangeInRoot(fragG, ovStart - fragGlobalStart, ovEnd - fragGlobalStart, attrs)) {
              applied = true;
            }
          }
        }
      }
      if (!applied) {
        var matchingFrags = getBlocksByKey(item.blockKey, item.legacyKey);
        for (var mf = 0; mf < matchingFrags.length; mf++) {
          var frag = matchingFrags[mf];
          var fragText = getPlainText(frag);
          var fragBase = parseInt(frag.getAttribute('data-block-offset') || '0', 10) || 0;
          if (typeof item.startOffset === 'number' && typeof item.endOffset === 'number' && item.endOffset > item.startOffset) {
            var bOvStart = Math.max(item.startOffset, fragBase);
            var bOvEnd = Math.min(item.endOffset, fragBase + fragText.length);
            if (bOvEnd > bOvStart) {
              if (wrapRangeInRoot(frag, bOvStart - fragBase, bOvEnd - fragBase, attrs)) {
                applied = true;
              }
            }
          } else if (wrapRangeInRoot(frag, 0, fragText.length, attrs)) {
            applied = true;
          }
        }
      }
      if (!applied && quote) {
        for (var qf = 0; qf < allFrags.length; qf++) {
          var qText = getPlainText(allFrags[qf]);
          var qIdx = qText.indexOf(quote);
          if (qIdx >= 0 && wrapRangeInRoot(allFrags[qf], qIdx, qIdx + quote.length, attrs)) {
            applied = true;
            break;
          }
        }
      }
    } else {
      if (typeof item.globalStartOffset === 'number' && typeof item.globalEndOffset === 'number' && item.globalEndOffset > item.globalStartOffset) {
        var fullText = getPlainText(bodyRoot);
        var gStart = clamp(item.globalStartOffset, 0, fullText.length);
        var gEnd = clamp(item.globalEndOffset, gStart, fullText.length);
        var slice = fullText.slice(gStart, gEnd);
        if (normQuote && normWs(slice) !== normQuote && fullText.indexOf(quote) >= 0) {
          gStart = fullText.indexOf(quote);
          gEnd = gStart + quote.length;
        }
        applied = wrapRangeInRoot(bodyRoot, gStart, gEnd, attrs);
      }

      if (!applied) {
        var blockEl = getBlockByKey(item.blockKey, item.legacyKey);
        if (blockEl) {
          var blockText = getPlainText(blockEl);
          if (typeof item.startOffset === 'number' && typeof item.endOffset === 'number' && item.endOffset > item.startOffset) {
            var bStart = clamp(item.startOffset, 0, blockText.length);
            var bEnd = clamp(item.endOffset, bStart, blockText.length);
            var bSlice = blockText.slice(bStart, bEnd);
            if (normQuote && normWs(bSlice) !== normQuote && blockText.indexOf(quote) >= 0) {
              bStart = blockText.indexOf(quote);
              bEnd = bStart + quote.length;
            }
            applied = wrapRangeInRoot(blockEl, bStart, bEnd, attrs);
          } else {
            applied = wrapRangeInRoot(blockEl, 0, blockText.length, attrs);
          }
        }
      }

      if (!applied && quote) {
        var rootText = getPlainText(bodyRoot);
        var idx = rootText.indexOf(quote);
        if (idx >= 0) {
          applied = wrapRangeInRoot(bodyRoot, idx, idx + quote.length, attrs);
        }
      }
    }

    if (item.note && item.note.trim()) {
      var targetFrags = getBlocksByKey(item.blockKey, item.legacyKey);
      var targetBlock = targetFrags.length > 0 ? targetFrags[targetFrags.length - 1] : null;
      if (targetBlock && targetBlock.parentNode) {
        var noteEl = document.createElement('div');
        noteEl.className = 'pc-note';
        noteEl.setAttribute('data-color', item.color || 'yellow');
        noteEl.setAttribute('data-note-for', item.id);
        noteEl.textContent = item.note;
        targetBlock.parentNode.insertBefore(noteEl, targetBlock.nextSibling);
      }
    }
  }

  function renderHighlights(highlights) {
    state.highlights = Array.isArray(highlights) ? highlights : [];
    unwrapMarks('mark.pc-search-hit');
    unwrapMarks('mark.pc-hl');
    clearNotes();

    var sorted = state.highlights.slice().sort(function (a, b) {
      var aLen = (typeof a.endOffset === 'number' && typeof a.startOffset === 'number') ? (a.endOffset - a.startOffset) : 999999;
      var bLen = (typeof b.endOffset === 'number' && typeof b.startOffset === 'number') ? (b.endOffset - b.startOffset) : 999999;
      return bLen - aLen;
    });
    for (var i = 0; i < sorted.length; i++) {
      applyHighlightItem(sorted[i]);
    }
    if (currentSearchQuery) {
      applySearch(currentSearchQuery, currentSearchIndex, false);
    }
  }

  function findByAttrValue(selector, attr, value) {
    var target = String(value);
    var els = getSearchRoot().querySelectorAll(selector);
    var out = [];
    for (var i = 0; i < els.length; i++) {
      if (els[i].getAttribute(attr) === target) {
        out.push(els[i]);
      }
    }
    return out;
  }

  function applySearch(query, activeIndex, scrollToActive) {
    unwrapMarks('mark.pc-search-hit');
    currentSearchQuery = (query || '').trim();
    currentSearchHits = [];
    currentSearchIndex = 0;
    if (!currentSearchQuery) {
      post({ type: 'searchResults', count: 0, activeIndex: 0 });
      return;
    }
    var needle = currentSearchQuery.toLowerCase();
    var root = getSearchRoot();
    var blockEls = Array.prototype.slice.call(root.querySelectorAll('[data-block-key]'));
    if (blockEls.length === 0) {
      blockEls = [root];
    }
    var hitRanges = [];
    for (var b = 0; b < blockEls.length; b++) {
      var blockEl = blockEls[b];
      var blockText = getPlainText(blockEl);
      var lower = blockText.toLowerCase();
      var from = 0;
      var found;
      while ((found = lower.indexOf(needle, from)) >= 0) {
        hitRanges.push({
          blockEl: blockEl,
          start: found,
          end: found + needle.length
        });
        from = found + needle.length;
      }
    }
    for (var j = hitRanges.length - 1; j >= 0; j--) {
      var range = hitRanges[j];
      wrapRangeInRoot(range.blockEl, range.start, range.end, {
        'class': 'pc-search-hit',
        'data-hit-index': String(j)
      });
    }
    currentSearchHits = Array.prototype.slice.call(root.querySelectorAll('mark.pc-search-hit'));
    if (currentSearchHits.length > 0) {
      currentSearchIndex = clamp(activeIndex || 0, 0, currentSearchHits.length - 1);
      var activeEl = currentSearchHits[currentSearchIndex];
      activeEl.classList.add('pc-search-active');
      if (scrollToActive !== false) {
        scrollElementIntoView(activeEl);
      }
    }
    post({ type: 'searchResults', count: currentSearchHits.length, activeIndex: currentSearchIndex });
  }

  function scrollElementIntoView(el) {
    if (!el) return;
    if (state.paginate) {
      var page = getPageIndexOfElement(el);
      if (page >= 0) {
        goToPage(page, { immediate: true });
      }
    } else {
      var top = el.getBoundingClientRect().top + scroller.scrollTop - 88;
      scroller.scrollTop = Math.max(0, top);
      reportScrollProgress(true);
    }
  }

  function getPageWidth() {
    var w = scroller.clientWidth || state.viewportWidth || window.innerWidth || 360;
    return Math.max(240, Math.round(w));
  }

  function updateSnapTrack(count, pageWidth) {
    if (!state.paginate) {
      snapTrack.innerHTML = '';
      return;
    }
    var needed = Math.max(1, count);
    var html = '';
    for (var i = 0; i < needed; i++) {
      html += '<div class="pc-snap-stop" style="flex:0 0 ' + pageWidth + 'px;width:' + pageWidth + 'px;"></div>';
    }
    snapTrack.innerHTML = html;
    snapTrack.style.width = (needed * pageWidth) + 'px';
  }

  function getSearchRoot() {
    return (state.paginate && pageElements.length > 0) ? pagesStage : bodyRoot;
  }

  function clearPageTransforms() {
    for (var i = 0; i < pageElements.length; i++) {
      var pg = pageElements[i];
      pg.classList.remove('is-sliding');
      pg.style.transform = '';
      pg.style.zIndex = '';
      if (i === currentPage) {
        pg.classList.add('is-active');
      } else {
        pg.classList.remove('is-active');
      }
    }
  }

  function setPageSlidePositions(basePage, neighborPage, offsetPx) {
    var vw = getPageWidth();
    for (var i = 0; i < pageElements.length; i++) {
      var pg = pageElements[i];
      if (i === basePage) {
        pg.classList.remove('is-active');
        pg.classList.add('is-sliding');
        pg.style.zIndex = '3';
        pg.style.transform = 'translate3d(' + offsetPx.toFixed(1) + 'px, 0, 0)';
      } else if (i === neighborPage && neighborPage >= 0 && neighborPage < pageElements.length) {
        var dir = neighborPage > basePage ? 1 : -1;
        pg.classList.remove('is-active');
        pg.classList.add('is-sliding');
        pg.style.zIndex = '2';
        pg.style.transform = 'translate3d(' + (offsetPx + dir * vw).toFixed(1) + 'px, 0, 0)';
      } else {
        pg.classList.remove('is-active', 'is-sliding');
        pg.style.transform = '';
        pg.style.zIndex = '';
      }
    }
  }

  function animatePageTransition(fromPage, toPage, startOffsetPx, durationMs) {
    cancelPageAnimation();
    if (fromPage === toPage || durationMs <= 0 || state.reduceMotion || pageElements.length === 0) {
      currentPage = clamp(toPage, 0, Math.max(0, totalPages - 1));
      clearPageTransforms();
      return;
    }
    var vw = getPageWidth();
    var targetOffset = toPage > fromPage ? -vw : vw;
    var delta = targetOffset - startOffsetPx;
    var startTime = (window.performance && performance.now) ? performance.now() : Date.now();
    function step(now) {
      var ts = (typeof now === 'number') ? now : ((window.performance && performance.now) ? performance.now() : Date.now());
      var t = clamp((ts - startTime) / durationMs, 0, 1);
      // Natural gentle book-page quartic ease-out.
      var eased = 1 - Math.pow(1 - t, 4);
      setPageSlidePositions(fromPage, toPage, startOffsetPx + delta * eased);
      if (t < 1) {
        pageAnimRaf = requestAnimationFrame(step);
      } else {
        currentPage = clamp(toPage, 0, Math.max(0, totalPages - 1));
        clearPageTransforms();
        pageAnimRaf = null;
      }
    }
    pageAnimRaf = requestAnimationFrame(step);
  }

  function animateSnapBack(page, startOffsetPx, neighborPage, durationMs) {
    cancelPageAnimation();
    if (Math.abs(startOffsetPx) < 1 || durationMs <= 0 || state.reduceMotion) {
      currentPage = page;
      clearPageTransforms();
      return;
    }
    var startTime = (window.performance && performance.now) ? performance.now() : Date.now();
    function step(now) {
      var ts = (typeof now === 'number') ? now : ((window.performance && performance.now) ? performance.now() : Date.now());
      var t = clamp((ts - startTime) / durationMs, 0, 1);
      var eased = 1 - Math.pow(1 - t, 4);
      setPageSlidePositions(page, neighborPage, startOffsetPx * (1 - eased));
      if (t < 1) {
        pageAnimRaf = requestAnimationFrame(step);
      } else {
        currentPage = page;
        clearPageTransforms();
        pageAnimRaf = null;
      }
    }
    pageAnimRaf = requestAnimationFrame(step);
  }

  function createTextSplitNode(originalEl, rangeContent, blockOffset, globalOffset) {
    var tag = originalEl.tagName.toLowerCase();
    var clone = document.createElement(tag);
    for (var a = 0; a < originalEl.attributes.length; a++) {
      var attr = originalEl.attributes[a];
      clone.setAttribute(attr.name, attr.value);
    }
    if (tag === 'ol' && blockOffset > 0) {
      var baseStart = parseInt(originalEl.getAttribute('start') || '1', 10) || 1;
      var origItems = originalEl.querySelectorAll(':scope > li');
      var cursor = 0;
      var skipped = 0;
      for (var li = 0; li < origItems.length; li++) {
        var liLen = getPlainText(origItems[li]).length;
        if (cursor + liLen <= blockOffset) {
          skipped += 1;
          cursor += liLen;
        } else {
          break;
        }
      }
      if (skipped > 0) {
        clone.setAttribute('start', String(baseStart + skipped));
      }
    }
    clone.setAttribute('data-block-offset', String(blockOffset));
    clone.setAttribute('data-global-offset', String(globalOffset));
    clone.appendChild(rangeContent);
    return clone;
  }

  function charPosInElement(root, targetCharOffset) {
    var nodes = getTextNodes(root);
    var cursor = 0;
    for (var i = 0; i < nodes.length; i++) {
      var len = (nodes[i].nodeValue || '').length;
      if (targetCharOffset <= cursor + len) {
        return { node: nodes[i], offset: Math.max(0, targetCharOffset - cursor) };
      }
      cursor += len;
    }
    if (nodes.length > 0) {
      var last = nodes[nodes.length - 1];
      return { node: last, offset: (last.nodeValue || '').length };
    }
    return { node: root, offset: 0 };
  }

  function buildDiscretePages() {
    if (!state.paginate) {
      document.body.classList.remove('pages-ready');
      pagesStage.innerHTML = '';
      pageElements = [];
      totalPages = 1;
      currentPage = 0;
      return { currentPage: 0, totalPages: 1 };
    }

    var vw = getPageWidth();
    var vh = Math.max(240, scroller.clientHeight || state.viewportHeight || window.innerHeight || 640);
    var rootStyle = window.getComputedStyle(document.documentElement);
    var padTop = parseFloat(rootStyle.getPropertyValue('--page-pad-top')) || 12;
    var padBottom = parseFloat(rootStyle.getPropertyValue('--page-pad-bottom')) || 12;
    var ttsPadBottom = parseFloat(rootStyle.getPropertyValue('--tts-pad-bottom')) || 0;
    var usableHeight = Math.max(120, vh - padTop - padBottom - ttsPadBottom - 4);

    // Off-screen single-column measurer with exact article typography.
    var measurer = document.createElement('div');
    measurer.style.position = 'fixed';
    measurer.style.top = '-99999px';
    measurer.style.left = '0';
    measurer.style.width = vw + 'px';
    measurer.style.visibility = 'hidden';
    measurer.style.pointerEvents = 'none';
    measurer.style.paddingTop = padTop + 'px';
    measurer.style.paddingBottom = padBottom + 'px';
    document.body.appendChild(measurer);

    // Build fresh unsplit source DOM containing all current saved highlights.
    var sourceWrap = document.createElement('div');
    sourceWrap.innerHTML = sourceHeaderHtml + '<div id="measure-body">' + sourceBodyHtml + '</div>';
    var measureBody = sourceWrap.querySelector('#measure-body');
    var measureTextNodes = measureBody ? getTextNodes(measureBody) : [];
    var tnIndex = 0;
    var tnOffset = 0;
    function getChildGlobalOffset(el) {
      var firstNode = getTextNodes(el)[0];
      if (!firstNode) return tnOffset;
      while (tnIndex < measureTextNodes.length && measureTextNodes[tnIndex] !== firstNode) {
        tnOffset += (measureTextNodes[tnIndex].nodeValue || '').length;
        tnIndex += 1;
      }
      return tnOffset;
    }
    var rawBlocks = [];
    var headerEl = sourceWrap.querySelector('.pc-header');
    if (headerEl) {
      rawBlocks.push({ el: headerEl, isText: false, blockOffset: 0, globalOffset: 0 });
    }
    var children = measureBody ? Array.prototype.slice.call(measureBody.children) : [];
    for (var c = 0; c < children.length; c++) {
      var child = children[c];
      var isText = child.classList && child.classList.contains('pc-block');
      var plainLen = isText ? getPlainText(child).length : 0;
      rawBlocks.push({
        el: child,
        isText: isText,
        blockOffset: 0,
        globalOffset: isText ? getChildGlobalOffset(child) : tnOffset,
        totalLen: plainLen
      });
    }

    var builtPages = [];
    var currentPageEl = document.createElement('div');
    currentPageEl.className = 'pc-page';
    measurer.innerHTML = '';

    function flushPage() {
      if (currentPageEl.children.length > 0) {
        currentPageEl.setAttribute('data-page-index', String(builtPages.length));
        builtPages.push(currentPageEl);
        currentPageEl = document.createElement('div');
        currentPageEl.className = 'pc-page';
        measurer.innerHTML = '';
      }
    }

    function currentUsedHeight() {
      if (measurer.children.length === 0) return 0;
      var mRect = measurer.getBoundingClientRect();
      var last = measurer.lastElementChild;
      var lRect = last.getBoundingClientRect();
      var style = window.getComputedStyle(last);
      var mb = parseFloat(style.marginBottom) || 0;
      return (lRect.bottom - mRect.top) - padTop + mb;
    }

    function fitsOnCurrentPage(node) {
      measurer.appendChild(node);
      var mRect = measurer.getBoundingClientRect();
      var nRect = node.getBoundingClientRect();
      var bottom = (nRect.bottom - mRect.top) - padTop;
      measurer.removeChild(node);
      return bottom <= usableHeight;
    }

    function appendNodeToPage(node) {
      measurer.appendChild(node.cloneNode(true));
      currentPageEl.appendChild(node);
    }

    for (var i = 0; i < rawBlocks.length; i++) {
      var item = rawBlocks[i];
      var node = item.el;

      if (!item.isText) {
        if (currentPageEl.children.length > 0 && !fitsOnCurrentPage(node)) {
          flushPage();
        }
        appendNodeToPage(node);
        continue;
      }

      var fullText = getPlainText(node);
      node.setAttribute('data-block-offset', '0');
      node.setAttribute('data-global-offset', String(item.globalOffset));

      if (fitsOnCurrentPage(node)) {
        appendNodeToPage(node);
        continue;
      }

      // Split text block across pages cleanly on word boundaries using real Chromium layout metrics.
      var remStart = 0;
      var totalLen = fullText.length;
      while (remStart < totalLen) {
        var remainingSlice = fullText.slice(remStart);
        // Quick check if the rest fits on current page
        var pStart = charPosInElement(node, remStart);
        var pEnd = charPosInElement(node, totalLen);
        var testRange = document.createRange();
        testRange.setStart(pStart.node, pStart.offset);
        testRange.setEnd(pEnd.node, pEnd.offset);
        var testClone = createTextSplitNode(node, testRange.cloneContents(), remStart, item.globalOffset + remStart);
        if (fitsOnCurrentPage(testClone)) {
          appendNodeToPage(testClone);
          break;
        }

        // Binary-search max word boundary that fits on this page
        var lo = 1;
        var hi = remainingSlice.length;
        var best = 0;
        while (lo <= hi) {
          var mid = (lo + hi) >> 1;
          var ePos = charPosInElement(node, remStart + mid);
          var r = document.createRange();
          r.setStart(pStart.node, pStart.offset);
          r.setEnd(ePos.node, ePos.offset);
          var cand = createTextSplitNode(node, r.cloneContents(), remStart, item.globalOffset + remStart);
          if (fitsOnCurrentPage(cand)) {
            best = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }

        if (best <= 0) {
          if (currentPageEl.children.length > 0) {
            flushPage();
            continue;
          }
          // Force at least first word so pagination always terminates.
          var firstSpace = remainingSlice.indexOf(' ');
          best = firstSpace > 0 ? firstSpace + 1 : Math.min(totalLen - remStart, 24);
        } else if (remStart + best < totalLen) {
          // Snap split back to nearest whitespace word boundary.
          var sub = remainingSlice.slice(0, best);
          var lastSpace = Math.max(sub.lastIndexOf(' '), sub.lastIndexOf('\\n'));
          if (lastSpace > Math.floor(best * 0.35)) {
            best = lastSpace + 1;
          }
        }

        var splitEnd = charPosInElement(node, remStart + best);
        var emitRange = document.createRange();
        emitRange.setStart(pStart.node, pStart.offset);
        emitRange.setEnd(splitEnd.node, splitEnd.offset);
        var piece = createTextSplitNode(node, emitRange.cloneContents(), remStart, item.globalOffset + remStart);
        appendNodeToPage(piece);
        remStart += best;
        while (remStart < totalLen && fullText[remStart] === ' ') {
          remStart += 1;
        }
        if (remStart < totalLen) {
          flushPage();
        }
      }
      void currentUsedHeight;
    }

    flushPage();
    document.body.removeChild(measurer);

    if (builtPages.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'pc-page';
      builtPages.push(empty);
    }

    pagesStage.innerHTML = '';
    for (var p = 0; p < builtPages.length; p++) {
      pagesStage.appendChild(builtPages[p]);
    }
    pageElements = builtPages;
    totalPages = builtPages.length;
    currentPage = clamp(currentPage, 0, totalPages - 1);
    document.body.classList.add('pages-ready');
    scroller.scrollLeft = 0;
    scroller.scrollTop = 0;
    clearPageTransforms();
    renderHighlights(state.highlights);
    if (currentSearchQuery) {
      applySearch(currentSearchQuery, currentSearchIndex, false);
    }
    return { currentPage: currentPage, totalPages: totalPages };
  }

  function measurePagination() {
    if (!state.paginate) {
      totalPages = 1;
      currentPage = 0;
      return { currentPage: 0, totalPages: 1 };
    }
    var sig = [
      getPageWidth(),
      scroller.clientHeight || state.viewportHeight,
      document.documentElement.style.getPropertyValue('--font-family'),
      document.documentElement.style.getPropertyValue('--font-size'),
      document.documentElement.style.getPropertyValue('--line-height'),
      document.documentElement.style.getPropertyValue('--paragraph-gap'),
      document.documentElement.style.getPropertyValue('--pad-left'),
      document.documentElement.style.getPropertyValue('--text-align'),
      document.documentElement.style.getPropertyValue('--tts-pad-bottom')
    ].join('|');
    if (sig !== pagesBuiltSignature || pageElements.length === 0) {
      pagesBuiltSignature = sig;
      return buildDiscretePages();
    }
    return { currentPage: currentPage, totalPages: totalPages };
  }

  function reportLayout(force) {
    if (state.paginate) {
      var m = measurePagination();
      var progress = totalPages > 0 ? (m.currentPage + 1) / totalPages : 0;
      if (force || Math.abs(progress - lastPostedProgress) >= 0.001) {
        lastPostedProgress = progress;
        post({
          type: 'layout',
          mode: 'pages',
          currentPage: m.currentPage,
          totalPages: m.totalPages,
          progress: progress,
          scrollTop: 0,
          maxScroll: 0
        });
      }
    } else {
      reportScrollProgress(force);
    }
  }

  function reportScrollProgress(force) {
    if (state.paginate) return;
    var maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    var scrollTop = clamp(scroller.scrollTop, 0, maxScroll);
    var progress = maxScroll > 0 ? scrollTop / maxScroll : 1;
    var now = Date.now();
    if (force || Math.abs(progress - lastPostedProgress) >= 0.008 || now - lastPostedTime >= 110) {
      lastPostedProgress = progress;
      lastPostedTime = now;
      post({
        type: 'scroll',
        mode: 'scroll',
        progress: progress,
        scrollTop: Math.round(scrollTop),
        maxScroll: Math.round(maxScroll)
      });
    }
  }

  function getColumnStride() {
    var vw = getPageWidth();
    try {
      var gap = parseFloat(window.getComputedStyle(columns).columnGap || '0');
      if (isFinite(gap) && gap > 0) {
        return vw + gap;
      }
    } catch (e) {}
    return vw;
  }

  function getFirstVisualRect(el) {
    if (!el) return null;
    try {
      var rects = el.getClientRects ? el.getClientRects() : null;
      if (rects && rects.length > 0) {
        for (var i = 0; i < rects.length; i++) {
          if (rects[i].width > 0 || rects[i].height > 0) {
            return rects[i];
          }
        }
        return rects[0];
      }
    } catch (e) {}
    return el.getBoundingClientRect();
  }

  function goToPage(index, options) {
    if (!state.paginate) return;
    var smooth = typeof options === 'object' && options !== null ? !options.immediate : Boolean(options);
    var prevPage = currentPage;
    var target = clamp(index, 0, Math.max(0, totalPages - 1));
    currentPage = target;
    suppressScrollReportUntil = Date.now() + 420;
    if (!smooth || state.reduceMotion || prevPage === target) {
      cancelPageAnimation();
      clearPageTransforms();
    } else {
      animatePageTransition(prevPage, target, 0, 340);
    }
    var progress = totalPages > 0 ? (target + 1) / totalPages : 0;
    lastPostedProgress = progress;
    post({
      type: 'pageChange',
      currentPage: target,
      totalPages: totalPages,
      progress: progress
    });
  }

  function restoreReadingPosition(progress, offset, pageIdx, mode) {
    if (state.paginate) {
      measurePagination();
      var targetPage = 0;
      if (mode === 'pages' && pageIdx > 0) {
        var implied = totalPages > 0 ? (pageIdx + 1) / totalPages : 0;
        var layoutMatches =
          !(progress > 0 && progress <= 1) ||
          Math.abs(implied - progress) <= (1 / Math.max(1, totalPages)) + 0.01;
        targetPage = layoutMatches
          ? clamp(pageIdx, 0, totalPages - 1)
          : clamp(Math.floor(Math.min(1, progress) * totalPages - 0.0001), 0, totalPages - 1);
      } else if (progress > 0) {
        targetPage = clamp(Math.floor(Math.min(1, progress) * totalPages - 0.0001), 0, totalPages - 1);
      }
      currentPage = targetPage;
      scroller.scrollLeft = 0;
      clearPageTransforms();
    } else {
      var maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      var targetTop = mode === 'scroll' && offset > 0
        ? Math.min(maxScroll, offset)
        : Math.min(maxScroll, progress * maxScroll);
      scroller.scrollTop = Math.max(0, targetTop);
    }
  }

  function snapshotSelection(shouldPost) {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      // Never wipe pending selection transiently while the finger is still down dragging a handle.
      if (isPointerDown) {
        return;
      }
      if (window.__paperclipPendingSelection) {
        if (!document.hasFocus()) {
          // Android blur-race guard: RN button touch blurred WebView.
          // Preserve cached selection so RN onPress can commit it.
          return;
        }
        if (collapseGraceTimer) clearTimeout(collapseGraceTimer);
        collapseGraceTimer = setTimeout(function () {
          collapseGraceTimer = null;
          var s = window.getSelection();
          if ((!s || s.rangeCount === 0 || s.isCollapsed) && document.hasFocus()) {
            clearCachedSelection(true);
          }
        }, 160);
      }
      return;
    }
    if (collapseGraceTimer) {
      clearTimeout(collapseGraceTimer);
      collapseGraceTimer = null;
    }
    var range = sel.getRangeAt(0);
    var activeRoot = getSearchRoot();
    if (!activeRoot.contains(range.commonAncestorContainer)) {
      return;
    }
    var text = sel.toString().replace(/\\s+/g, ' ').trim();
    var rawText = sel.toString();
    if (!text) return;

    var startBlock = closestBlock(range.startContainer);
    var endBlock = closestBlock(range.endContainer);
    var blockKey = startBlock ? startBlock.getAttribute('data-block-key') || '' : '';
    var legacyKey = startBlock ? startBlock.getAttribute('data-legacy-key') || '' : '';
    var startOffset = null;
    var endOffset = null;
    var globalStart = null;
    var globalEnd = null;
    if (startBlock && startBlock === endBlock) {
      var localStart = getNodeOffsetFromRangePoint(startBlock, range.startContainer, range.startOffset);
      var localEnd = getNodeOffsetFromRangePoint(startBlock, range.endContainer, range.endOffset);
      var blockBase = parseInt(startBlock.getAttribute('data-block-offset') || '0', 10) || 0;
      var globalBase = parseInt(startBlock.getAttribute('data-global-offset') || '0', 10) || 0;
      if (typeof localStart === 'number' && typeof localEnd === 'number') {
        startOffset = blockBase + localStart;
        endOffset = blockBase + localEnd;
        if (state.paginate && startBlock.hasAttribute('data-global-offset')) {
          globalStart = globalBase + localStart;
          globalEnd = globalBase + localEnd;
        }
      }
    }
    if (globalStart === null || globalEnd === null) {
      if (state.paginate && startBlock && endBlock) {
        var gsLocal = getNodeOffsetFromRangePoint(startBlock, range.startContainer, range.startOffset);
        var geLocal = getNodeOffsetFromRangePoint(endBlock, range.endContainer, range.endOffset);
        var gsBase = parseInt(startBlock.getAttribute('data-global-offset') || '0', 10) || 0;
        var geBase = parseInt(endBlock.getAttribute('data-global-offset') || '0', 10) || 0;
        if (typeof gsLocal === 'number' && typeof geLocal === 'number') {
          globalStart = gsBase + gsLocal;
          globalEnd = geBase + geLocal;
        }
      } else {
        globalStart = getNodeOffsetFromRangePoint(bodyRoot, range.startContainer, range.startOffset);
        globalEnd = getNodeOffsetFromRangePoint(bodyRoot, range.endContainer, range.endOffset);
      }
    }

    var payload = {
      hasSelection: true,
      text: rawText,
      trimmedText: text,
      blockKey: blockKey,
      legacyKey: legacyKey,
      startOffset: typeof startOffset === 'number' ? startOffset : undefined,
      endOffset: typeof endOffset === 'number' ? endOffset : undefined,
      globalStartOffset: typeof globalStart === 'number' ? globalStart : undefined,
      globalEndOffset: typeof globalEnd === 'number' ? globalEnd : undefined
    };

    window.__paperclipPendingSelection = payload;
    try {
      window.__paperclipLastValidRange = range.cloneRange();
    } catch (e) {}

    // Never post to RN while finger is dragging a handle so RN never re-renders WebView mid-drag.
    if (!shouldPost || isPointerDown) {
      return;
    }

    post({
      type: 'selectionChange',
      hasSelection: true,
      text: rawText,
      trimmedText: text,
      blockKey: blockKey,
      legacyKey: legacyKey,
      startOffset: payload.startOffset,
      endOffset: payload.endOffset,
      globalStartOffset: payload.globalStartOffset,
      globalEndOffset: payload.globalEndOffset
    });
  }

  function scheduleSelectionPost() {
    if (selectionSettleTimer) clearTimeout(selectionSettleTimer);
    selectionSettleTimer = setTimeout(function () {
      selectionSettleTimer = null;
      if (!isPointerDown) {
        snapshotSelection(true);
      }
    }, 200);
  }

  function clearCachedSelection(notifyRn) {
    if (collapseGraceTimer) {
      clearTimeout(collapseGraceTimer);
      collapseGraceTimer = null;
    }
    if (selectionSettleTimer) {
      clearTimeout(selectionSettleTimer);
      selectionSettleTimer = null;
    }
    var had = Boolean(window.__paperclipPendingSelection);
    window.__paperclipPendingSelection = null;
    window.__paperclipLastValidRange = null;
    try {
      var sel = window.getSelection();
      if (sel) sel.removeAllRanges();
    } catch (e) {}
    if (pendingTtsClear) {
      pendingTtsClear = false;
      pendingTtsPayload = null;
      clearTtsDomOnly();
      ttsActive = false;
    } else if (pendingTtsPayload) {
      var nextTts = pendingTtsPayload;
      pendingTtsPayload = null;
      setTtsHighlight(nextTts);
    }
    if (notifyRn && had) {
      post({ type: 'selectionChange', hasSelection: false });
    }
  }

  document.addEventListener('selectionchange', function () {
    // Only cache selection state locally while dragging; wait until touchend + 200ms to notify RN.
    if (selectionTimer) clearTimeout(selectionTimer);
    selectionTimer = setTimeout(function () {
      selectionTimer = null;
      snapshotSelection(!isPointerDown);
    }, isPointerDown ? 60 : 180);
  });

  function handlePointerStart() {
    isPointerDown = true;
    if (selectionSettleTimer) {
      clearTimeout(selectionSettleTimer);
      selectionSettleTimer = null;
    }
  }

  function handlePointerEnd() {
    isPointerDown = false;
    if (hasActiveDomSelection()) {
      scheduleSelectionPost();
    }
  }

  document.addEventListener('pointerdown', handlePointerStart, { passive: true });
  document.addEventListener('pointerup', handlePointerEnd, { passive: true });
  document.addEventListener('pointercancel', handlePointerEnd, { passive: true });

  // Scroll listener (vertical scroll percentage & TTS follow-away; horizontal pages are driven by JS swipe engine)
  scroller.addEventListener('scroll', function () {
    if (state.paginate) {
      // Never fight selection or override active page animations.
      return;
    }
    if (hasActiveDomSelection()) {
      return;
    }
    reportScrollProgress(false);
    if (ttsActive && Date.now() >= ttsProgrammaticScrollUntil) {
      var vertEl = bodyRoot.querySelector('mark.pc-tts') || bodyRoot.querySelector('.pc-tts-block');
      if (vertEl) {
        var vertVisible = isElementVisibleInScroller(vertEl);
        if (!vertVisible && !ttsFollowPaused) {
          ttsFollowPaused = true;
          post({ type: 'ttsFollowState', paused: true });
        } else if (vertVisible && ttsFollowPaused) {
          ttsFollowPaused = false;
          post({ type: 'ttsFollowState', paused: false });
        }
      }
    }
  }, { passive: true });

  // Prevent browser link navigation inside WebView
  document.addEventListener('click', function (e) {
    var link = e.target && e.target.closest ? e.target.closest('a[data-external]') : null;
    if (link) {
      e.preventDefault();
    }
  }, true);

  // Touch state machine for tap zones, links, marks, images & selection dismissal
  var touchStart = null;
  var lastTap = null;
  scroller.addEventListener('touchstart', function (e) {
    isPointerDown = true;
    if (selectionSettleTimer) {
      clearTimeout(selectionSettleTimer);
      selectionSettleTimer = null;
    }
    if (!e.touches || e.touches.length !== 1) {
      touchStart = null;
      activePageSwipe = null;
      return;
    }
    var t = e.touches[0];
    // Isolate gallery controls and stage gestures from Reader tap-to-toggle-bars & page-turn swipes.
    if (
      e.target &&
      e.target.closest &&
      e.target.closest('.pc-gallery-btn, .pc-gallery-thumb, .pc-gallery-dot, .pc-gallery-thumbs, .pc-gallery-dots, .pc-gallery-stage')
    ) {
      touchStart = null;
      activePageSwipe = null;
      return;
    }
    var hasDomSel = hasActiveDomSelection();
    var hadSel = hasDomSel || Boolean(window.__paperclipPendingSelection);
    touchStart = {
      x: t.clientX,
      y: t.clientY,
      time: Date.now(),
      moved: false,
      target: e.target,
      hadSelection: hadSel
    };
    if (state.paginate && !hadSel) {
      // Cancel any in-flight page turn cleanly on new finger touch without disturbing selection.
      if (pageAnimRaf !== null) {
        cancelPageAnimation();
        clearPageTransforms();
      }
      activePageSwipe = {
        startX: t.clientX,
        startY: t.clientY,
        startTime: Date.now(),
        basePage: currentPage,
        lockedHorizontal: false,
        cancelled: false,
        lastDx: 0
      };
    } else {
      activePageSwipe = null;
    }
  }, { passive: true });

  scroller.addEventListener('touchcancel', function () {
    if (activePageSwipe && activePageSwipe.lockedHorizontal && !hasActiveDomSelection()) {
      animateSnapBack(activePageSwipe.basePage, activePageSwipe.lastDx, activePageSwipe.lastDx < 0 ? activePageSwipe.basePage + 1 : activePageSwipe.basePage - 1, 220);
    }
    activePageSwipe = null;
    touchStart = null;
    handlePointerEnd();
  }, { passive: true });

  scroller.addEventListener('touchmove', function (e) {
    if (!touchStart || !e.touches || e.touches.length !== 1) return;
    // Never run custom swipe/follow logic while the user is selecting or dragging handles.
    if (touchStart.hadSelection || hasActiveDomSelection()) {
      activePageSwipe = null;
      return;
    }
    var t = e.touches[0];
    var dx = t.clientX - touchStart.x;
    var dy = t.clientY - touchStart.y;
    var dist = Math.hypot(dx, dy);
    if (dist >= 10) {
      touchStart.moved = true;
      if (ttsActive && !ttsFollowPaused && Date.now() >= ttsProgrammaticScrollUntil) {
        ttsFollowPaused = true;
        post({ type: 'ttsFollowState', paused: true });
      }
    }

    if (state.paginate && activePageSwipe && !activePageSwipe.cancelled) {
      // If user held still past 300ms before moving, it's a long-press text selection — abort swipe immediately.
      if (!activePageSwipe.lockedHorizontal && (Date.now() - activePageSwipe.startTime > 300)) {
        activePageSwipe.cancelled = true;
        return;
      }
      if (!activePageSwipe.lockedHorizontal && dist >= 10) {
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          activePageSwipe.lockedHorizontal = true;
        } else {
          activePageSwipe.cancelled = true;
          return;
        }
      }
      if (activePageSwipe.lockedHorizontal) {
        var stride = getColumnStride();
        var maxPage = Math.max(0, totalPages - 1);
        var clampedDx = clamp(dx, -stride, stride);
        if (activePageSwipe.basePage === 0 && clampedDx > 0) clampedDx *= 0.25;
        if (activePageSwipe.basePage >= maxPage && clampedDx < 0) clampedDx *= 0.25;
        activePageSwipe.lastDx = clampedDx;
        var neighbor = clampedDx < 0 ? activePageSwipe.basePage + 1 : activePageSwipe.basePage - 1;
        setPageSlidePositions(activePageSwipe.basePage, neighbor, clampedDx);
      }
    }
  }, { passive: true });

  scroller.addEventListener('touchend', function (e) {
    isPointerDown = false;
    var swipe = activePageSwipe;
    activePageSwipe = null;

    var hasSelNow = hasActiveDomSelection();
    if (hasSelNow) {
      scheduleSelectionPost();
    }

    if (state.paginate && swipe && swipe.lockedHorizontal && !swipe.cancelled && !hasSelNow) {
      var infoSwipe = touchStart;
      touchStart = null;
      lastTap = null;
      var stride = getColumnStride();
      var elapsed = Math.max(16, Date.now() - swipe.startTime);
      var dx = swipe.lastDx;
      var velocity = Math.abs(dx) / elapsed;
      var turnThreshold = stride * 0.22;
      var targetPage = swipe.basePage;
      // STRICTLY ONE PAGE MAX per swipe regardless of swipe strength!
      if (dx < 0 && (Math.abs(dx) >= turnThreshold || (velocity >= 0.32 && Math.abs(dx) >= 24))) {
        targetPage = swipe.basePage + 1;
      } else if (dx > 0 && (Math.abs(dx) >= turnThreshold || (velocity >= 0.32 && Math.abs(dx) >= 24))) {
        targetPage = swipe.basePage - 1;
      }
      targetPage = clamp(targetPage, 0, Math.max(0, totalPages - 1));
      var neighborForSnap = dx < 0 ? swipe.basePage + 1 : swipe.basePage - 1;
      if (targetPage === swipe.basePage) {
        animateSnapBack(swipe.basePage, dx, neighborForSnap, 260);
      } else {
        currentPage = targetPage;
        suppressScrollReportUntil = Date.now() + 420;
        animatePageTransition(swipe.basePage, targetPage, dx, 320);
        var progressSwipe = totalPages > 0 ? (targetPage + 1) / totalPages : 0;
        lastPostedProgress = progressSwipe;
        post({
          type: 'pageChange',
          currentPage: targetPage,
          totalPages: totalPages,
          progress: progressSwipe
        });
      }
      if (ttsActive && Date.now() >= ttsProgrammaticScrollUntil) {
        var checkEl = getSearchRoot().querySelector('span.paperclip-tts-active') || getSearchRoot().querySelector('mark.pc-tts') || getSearchRoot().querySelector('.pc-tts-block');
        if (checkEl) {
          var hostPageEl = checkEl.closest ? checkEl.closest('.pc-page') : null;
          var elPage = hostPageEl ? parseInt(hostPageEl.getAttribute('data-page-index') || '0', 10) : targetPage;
          var visibleAfterTurn = elPage === targetPage;
          if (!visibleAfterTurn && !ttsFollowPaused) {
            ttsFollowPaused = true;
            post({ type: 'ttsFollowState', paused: true });
          } else if (visibleAfterTurn && ttsFollowPaused) {
            ttsFollowPaused = false;
            post({ type: 'ttsFollowState', paused: false });
          }
        }
      }
      void infoSwipe;
      return;
    }

    if (!touchStart) return;
    var info = touchStart;
    touchStart = null;
    var duration = Date.now() - info.time;

    // Single quick tap outside an existing selection dismisses it cleanly without turning page.
    if (info.hadSelection && !info.moved && duration <= 300) {
      lastTap = null;
      clearCachedSelection(false);
      post({ type: 'selectionClear' });
      return;
    }

    // Never turn page or toggle fullscreen during a long-press, drag, or while a selection is active.
    if (info.moved || duration > 300 || hasSelNow) {
      lastTap = null;
      return;
    }
    var targetEl = info.target && info.target.nodeType === 3 ? info.target.parentElement : info.target;

    if (targetEl && targetEl.closest) {
      if (window.__paperclipAnnotateMode) {
        var blk = targetEl.closest('.pc-block[data-block-key]');
        if (blk) {
          lastTap = null;
          post({
            type: 'blockTap',
            blockKey: blk.getAttribute('data-block-key') || '',
            legacyKey: blk.getAttribute('data-legacy-key') || ''
          });
          return;
        }
      }
      var mark = targetEl.closest('mark.pc-hl');
      if (mark) {
        var hlId = mark.getAttribute('data-hl-id');
        if (hlId) {
          lastTap = null;
          post({ type: 'highlightTap', id: hlId });
          return;
        }
      }
      var link = targetEl.closest('a[data-external]');
      if (link) {
        var href = link.getAttribute('href');
        if (href) {
          lastTap = null;
          post({ type: 'link', url: href });
          return;
        }
      }
      var img = targetEl.closest('img.pc-image');
      if (img) {
        lastTap = null;
        post({
          type: 'imageTap',
          src: img.currentSrc || img.getAttribute('src') || '',
          alt: img.getAttribute('alt') || 'Article image'
        });
        return;
      }
    }

    if (state.paginate) {
      var vw = getPageWidth();
      var ratio = info.x / vw;
      if (ratio < 0.23) {
        lastTap = null;
        goToPage(currentPage - 1, true);
        return;
      }
      if (ratio > 0.77) {
        lastTap = null;
        goToPage(currentPage + 1, true);
        return;
      }
    }

    var now = Date.now();
    if (
      lastTap &&
      now - lastTap.time <= 300 &&
      Math.hypot(info.x - lastTap.x, info.y - lastTap.y) <= 36
    ) {
      lastTap = null;
      post({ type: 'toggleFullscreen' });
    } else {
      lastTap = { time: now, x: info.x, y: info.y };
      post({ type: 'bodyTap' });
    }
  }, { passive: true });

  // Image error fallback & tiny-icon filtering (matches native ArticleImageBlock)
  function syncGalleryControls(gallery, activeIdx) {
    var slides = gallery.querySelectorAll('.pc-gallery-slide');
    var count = slides.length;
    if (count === 0) {
      if (gallery.parentNode) gallery.parentNode.removeChild(gallery);
      return;
    }
    var idx = clamp(activeIdx, 0, count - 1);
    gallery.setAttribute('data-active-index', String(idx));
    gallery.setAttribute('data-count', String(count));
    var track = gallery.querySelector('.pc-gallery-track');
    if (track) {
      if (state.reduceMotion) {
        track.classList.add('is-instant');
      } else {
        track.classList.remove('is-instant');
      }
      track.classList.remove('is-dragging');
      track.style.transform = 'translate3d(' + (-idx * 100) + '%, 0, 0)';
    }
    var counter = gallery.querySelector('.pc-gallery-counter');
    if (counter) counter.textContent = (idx + 1) + ' / ' + count;
    var prevBtn = gallery.querySelector('.pc-gallery-prev');
    var nextBtn = gallery.querySelector('.pc-gallery-next');
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx >= count - 1;
    var caption = gallery.querySelector('.pc-gallery-caption');
    if (caption) {
      var capHtml = slides[idx].getAttribute('data-caption-html') || '';
      if (capHtml) {
        caption.innerHTML = capHtml;
        caption.classList.remove('is-hidden');
      } else {
        caption.innerHTML = '';
        caption.classList.add('is-hidden');
      }
    }
    var indicators = gallery.querySelectorAll('.pc-gallery-thumb, .pc-gallery-dot');
    for (var i = 0; i < indicators.length; i++) {
      var isAct = i === idx;
      indicators[i].classList.toggle('is-active', isAct);
      if (isAct && indicators[i].classList.contains('pc-gallery-thumb')) {
        var strip = gallery.querySelector('.pc-gallery-thumbs');
        if (strip) {
          var targetLeft = indicators[i].offsetLeft - (strip.clientWidth - indicators[i].offsetWidth) / 2;
          try {
            strip.scrollTo({ left: Math.max(0, targetLeft), behavior: state.reduceMotion ? 'auto' : 'smooth' });
          } catch (err) {
            strip.scrollLeft = Math.max(0, targetLeft);
          }
        }
      }
    }
  }

  function removeGallerySlide(gallery, slideEl) {
    if (!gallery || !slideEl) return;
    var slides = Array.prototype.slice.call(gallery.querySelectorAll('.pc-gallery-slide'));
    var removeIdx = slides.indexOf(slideEl);
    if (removeIdx < 0) return;
    var curIdx = parseInt(gallery.getAttribute('data-active-index') || '0', 10) || 0;
    if (slideEl.parentNode) slideEl.parentNode.removeChild(slideEl);
    var indicators = gallery.querySelectorAll('.pc-gallery-thumb, .pc-gallery-dot');
    if (indicators[removeIdx] && indicators[removeIdx].parentNode) {
      indicators[removeIdx].parentNode.removeChild(indicators[removeIdx]);
    }
    var blockKey = gallery.getAttribute('data-block-key') || '';
    var remaining = gallery.querySelectorAll('.pc-gallery-slide');
    if (remaining.length === 0) {
      if (gallery.parentNode) gallery.parentNode.removeChild(gallery);
    } else if (remaining.length === 1) {
      var onlyImg = remaining[0].querySelector('img');
      if (onlyImg && gallery.parentNode) {
        var fig = document.createElement('figure');
        fig.className = 'pc-figure';
        fig.setAttribute('data-block-key', blockKey);
        var singleImg = document.createElement('img');
        singleImg.className = 'pc-image';
        singleImg.src = onlyImg.currentSrc || onlyImg.getAttribute('src') || '';
        singleImg.alt = onlyImg.getAttribute('alt') || 'Article image';
        fig.appendChild(singleImg);
        var onlyCap = remaining[0].getAttribute('data-caption-html') || '';
        if (onlyCap) {
          var fc = document.createElement('figcaption');
          fc.className = 'pc-caption';
          fc.innerHTML = onlyCap;
          fig.appendChild(fc);
        }
        gallery.parentNode.replaceChild(fig, gallery);
      }
    } else {
      var nextIndicators = gallery.querySelectorAll('.pc-gallery-thumb, .pc-gallery-dot');
      for (var k = 0; k < nextIndicators.length; k++) {
        nextIndicators[k].setAttribute('data-thumb-index', String(k));
      }
      var nextIdx = removeIdx < curIdx ? curIdx - 1 : Math.min(curIdx, remaining.length - 1);
      syncGalleryControls(gallery, nextIdx);
    }
    // Persist the slide removal into canonical sourceBodyHtml so pagination
    // rebuilds do not resurrect the failed slide and loop infinitely.
    if (blockKey && typeof sourceBodyHtml === 'string') {
      try {
        var srcTmp = document.createElement('div');
        srcTmp.innerHTML = sourceBodyHtml;
        var srcGallery = null;
        var srcGalleries = srcTmp.querySelectorAll('.pc-gallery');
        for (var sg = 0; sg < srcGalleries.length; sg++) {
          if (srcGalleries[sg].getAttribute('data-block-key') === blockKey) {
            srcGallery = srcGalleries[sg];
            break;
          }
        }
        if (srcGallery) {
          var srcSlides = srcGallery.querySelectorAll('.pc-gallery-slide');
          if (srcSlides[removeIdx] && srcSlides[removeIdx].parentNode) {
            srcSlides[removeIdx].parentNode.removeChild(srcSlides[removeIdx]);
          }
          var srcInds = srcGallery.querySelectorAll('.pc-gallery-thumb, .pc-gallery-dot');
          if (srcInds[removeIdx] && srcInds[removeIdx].parentNode) {
            srcInds[removeIdx].parentNode.removeChild(srcInds[removeIdx]);
          }
          var srcRem = srcGallery.querySelectorAll('.pc-gallery-slide');
          if (srcRem.length === 0) {
            if (srcGallery.parentNode) srcGallery.parentNode.removeChild(srcGallery);
          } else if (srcRem.length === 1) {
            var sOnlyImg = srcRem[0].querySelector('img');
            if (sOnlyImg && srcGallery.parentNode) {
              var sFig = document.createElement('figure');
              sFig.className = 'pc-figure';
              sFig.setAttribute('data-block-key', blockKey);
              var sImg = document.createElement('img');
              sImg.className = 'pc-image';
              sImg.src = sOnlyImg.getAttribute('src') || '';
              sImg.alt = sOnlyImg.getAttribute('alt') || 'Article image';
              sFig.appendChild(sImg);
              var sCap = srcRem[0].getAttribute('data-caption-html') || '';
              if (sCap) {
                var sFc = document.createElement('figcaption');
                sFc.className = 'pc-caption';
                sFc.innerHTML = sCap;
                sFig.appendChild(sFc);
              }
              srcGallery.parentNode.replaceChild(sFig, srcGallery);
            }
          } else {
            var sNextInds = srcGallery.querySelectorAll('.pc-gallery-thumb, .pc-gallery-dot');
            for (var sk = 0; sk < sNextInds.length; sk++) {
              sNextInds[sk].setAttribute('data-thumb-index', String(sk));
            }
          }
          sourceBodyHtml = srcTmp.innerHTML;
        }
      } catch (e) {}
    }
    if (state.paginate) {
      pagesBuiltSignature = '';
      reportLayout(true);
    }
  }

  function applyGalleryImageAspect(img) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    var ratio = img.naturalHeight / img.naturalWidth;
    var wideRatio = img.naturalWidth / img.naturalHeight;
    if (ratio > 1.35 || wideRatio > 2.6) {
      img.classList.add('is-contain');
    } else {
      img.classList.remove('is-contain');
    }
  }

  // Delegated click & touch isolation for galleries across both Vertical & Horizontal Paged modes.
  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    var gallery = target.closest('.pc-gallery');
    if (!gallery) return;

    var prevBtn = target.closest('.pc-gallery-prev');
    if (prevBtn) {
      e.stopPropagation();
      e.preventDefault();
      var curP = parseInt(gallery.getAttribute('data-active-index') || '0', 10) || 0;
      syncGalleryControls(gallery, curP - 1);
      return;
    }
    var nextBtn = target.closest('.pc-gallery-next');
    if (nextBtn) {
      e.stopPropagation();
      e.preventDefault();
      var curN = parseInt(gallery.getAttribute('data-active-index') || '0', 10) || 0;
      syncGalleryControls(gallery, curN + 1);
      return;
    }
    var thumbBtn = target.closest('.pc-gallery-thumb, .pc-gallery-dot');
    if (thumbBtn) {
      e.stopPropagation();
      e.preventDefault();
      var targetIdx = parseInt(thumbBtn.getAttribute('data-thumb-index') || '0', 10) || 0;
      syncGalleryControls(gallery, targetIdx);
      return;
    }
  }, true);

  // Stop touch propagation on thumbnail strips & controls so scrolling thumbs or tapping arrows never turns pages.
  document.addEventListener('touchstart', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    if (target.closest('.pc-gallery-btn, .pc-gallery-thumb, .pc-gallery-dot, .pc-gallery-thumbs, .pc-gallery-dots')) {
      e.stopPropagation();
    }
  }, { passive: true, capture: true });

  document.addEventListener('touchend', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    if (target.closest('.pc-gallery-btn, .pc-gallery-thumb, .pc-gallery-dot, .pc-gallery-thumbs, .pc-gallery-dots')) {
      e.stopPropagation();
    }
  }, { passive: true, capture: true });

  // Horizontal touch-swipe inside .pc-gallery-stage (isolated from Reader page turns & fullscreen bar toggle).
  var gallerySwipe = null;
  document.addEventListener('touchstart', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    if (target.closest('.pc-gallery-btn')) return;
    var stage = target.closest('.pc-gallery-stage');
    if (!stage || !e.touches || e.touches.length !== 1) return;
    var gallery = stage.closest('.pc-gallery');
    if (!gallery) return;
    e.stopPropagation();
    var t = e.touches[0];
    gallerySwipe = {
      gallery: gallery,
      stage: stage,
      track: gallery.querySelector('.pc-gallery-track'),
      startX: t.clientX,
      startY: t.clientY,
      time: Date.now(),
      locked: null,
      dx: 0,
      target: target
    };
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', function (e) {
    if (!gallerySwipe || !e.touches || e.touches.length !== 1) return;
    var t = e.touches[0];
    var dx = t.clientX - gallerySwipe.startX;
    var dy = t.clientY - gallerySwipe.startY;
    if (!gallerySwipe.locked && Math.hypot(dx, dy) >= 10) {
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        gallerySwipe.locked = 'x';
      } else {
        gallerySwipe.locked = 'y';
      }
    }
    if (gallerySwipe.locked === 'x') {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      gallerySwipe.dx = dx;
      var track = gallerySwipe.track;
      if (track) {
        var cur = parseInt(gallerySwipe.gallery.getAttribute('data-active-index') || '0', 10) || 0;
        var count = gallerySwipe.gallery.querySelectorAll('.pc-gallery-slide').length;
        var resistDx = dx;
        if ((cur === 0 && dx > 0) || (cur >= count - 1 && dx < 0)) {
          resistDx = dx * 0.25;
        }
        track.classList.add('is-dragging');
        track.style.transform = 'translate3d(calc(' + (-cur * 100) + '% + ' + resistDx.toFixed(1) + 'px), 0, 0)';
      }
    }
  }, { passive: false, capture: true });

  document.addEventListener('touchend', function (e) {
    if (!gallerySwipe) return;
    var gs = gallerySwipe;
    gallerySwipe = null;
    e.stopPropagation();
    var cur = parseInt(gs.gallery.getAttribute('data-active-index') || '0', 10) || 0;
    if (gs.locked === 'x') {
      if (gs.dx < -36) {
        syncGalleryControls(gs.gallery, cur + 1);
      } else if (gs.dx > 36) {
        syncGalleryControls(gs.gallery, cur - 1);
      } else {
        syncGalleryControls(gs.gallery, cur);
      }
      return;
    }
    var duration = Date.now() - gs.time;
    if (!gs.locked && duration <= 300) {
      var slideImg = gs.gallery.querySelectorAll('.pc-gallery-slide img')[cur];
      if (slideImg) {
        post({
          type: 'imageTap',
          src: slideImg.currentSrc || slideImg.getAttribute('src') || '',
          alt: slideImg.getAttribute('alt') || 'Article image'
        });
      }
    }
  }, { passive: true, capture: true });

  document.addEventListener('touchcancel', function () {
    if (!gallerySwipe) return;
    var gs = gallerySwipe;
    gallerySwipe = null;
    var cur = parseInt(gs.gallery.getAttribute('data-active-index') || '0', 10) || 0;
    syncGalleryControls(gs.gallery, cur);
  }, { passive: true, capture: true });

  // Capturing load/error listeners for gallery slide & thumbnail images (works even after pagesStage rebuilds).
  document.addEventListener('load', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'IMG') return;
    if (el.classList.contains('pc-gallery-img')) {
      applyGalleryImageAspect(el);
      if (el.naturalWidth < 140 || el.naturalHeight < 100) {
        var slideEl = el.closest('.pc-gallery-slide');
        var gal = el.closest('.pc-gallery');
        if (slideEl && gal) removeGallerySlide(gal, slideEl);
      }
    }
  }, true);

  document.addEventListener('error', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'IMG') return;
    if (el.classList.contains('pc-gallery-img') || el.classList.contains('pc-gallery-thumb-img')) {
      var fb = el.getAttribute('data-fallback-src');
      if (fb && !el.getAttribute('data-tried-fallback') && fb !== el.getAttribute('src')) {
        el.setAttribute('data-tried-fallback', '1');
        el.setAttribute('src', fb);
        return;
      }
      if (el.classList.contains('pc-gallery-img')) {
        var slideEl = el.closest('.pc-gallery-slide');
        var gal = el.closest('.pc-gallery');
        if (slideEl && gal) removeGallerySlide(gal, slideEl);
      }
    }
  }, true);

  var images = document.querySelectorAll('img.pc-image');
  for (var i = 0; i < images.length; i++) {
    (function (img) {
      var triedFallback = false;
      function remeasure() {
        if (state.paginate) {
          reportLayout(true);
        }
      }
      img.addEventListener('load', function () {
        if (img.naturalWidth < 140 || img.naturalHeight < 100) {
          var fig = img.closest('figure');
          if (fig && fig.parentNode) fig.parentNode.removeChild(fig);
        }
        remeasure();
      });
      img.addEventListener('error', function () {
        var fallback = img.getAttribute('data-fallback-src');
        if (!triedFallback && fallback && fallback !== img.getAttribute('src')) {
          triedFallback = true;
          img.setAttribute('src', fallback);
          return;
        }
        var fig = img.closest('figure');
        if (fig && fig.parentNode) fig.parentNode.removeChild(fig);
        remeasure();
      });
    })(images[i]);
  }

  // Video cinemagraph lifecycle & pagination sync
  var videos = document.querySelectorAll('video.pc-video');
  for (var v = 0; v < videos.length; v++) {
    (function (vid) {
      function remeasureVideo() {
        if (state.paginate) {
          reportLayout(true);
        }
      }
      vid.addEventListener('loadedmetadata', function () {
        if (state.reduceMotion) {
          try { vid.pause(); } catch (e) {}
        }
        remeasureVideo();
      });
      vid.addEventListener('loadeddata', function () {
        if (state.reduceMotion) {
          try { vid.pause(); } catch (e) {}
        } else {
          try {
            var p = vid.play();
            if (p && p.catch) p.catch(function () {});
          } catch (e) {}
        }
        remeasureVideo();
      });
      vid.addEventListener('error', function () {
        var poster = vid.getAttribute('data-poster-src');
        var fig = vid.closest('figure');
        if (poster && fig) {
          var fallbackImg = document.createElement('img');
          fallbackImg.className = 'pc-image';
          fallbackImg.src = poster;
          fallbackImg.alt = vid.getAttribute('aria-label') || 'Article image';
          fallbackImg.addEventListener('load', remeasureVideo);
          fallbackImg.addEventListener('error', function () {
            if (fig.parentNode) fig.parentNode.removeChild(fig);
            remeasureVideo();
          });
          vid.parentNode.replaceChild(fallbackImg, vid);
          return;
        }
        if (fig && fig.parentNode) fig.parentNode.removeChild(fig);
        remeasureVideo();
      });
    })(videos[v]);
  }

  // Public bridge API invoked via injectJavaScript
  window.__paperclipUpdatePrefs = function (cfg) {
    var prevProgress = state.paginate
      ? (totalPages > 0 ? (currentPage === 0 ? 0 : (currentPage + 0.5) / totalPages) : 0)
      : (scroller.scrollHeight > scroller.clientHeight
          ? scroller.scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight)
          : 0);
    var prevMode = state.paginate ? 'pages' : 'scroll';
    var prevPaginate = state.paginate;
    var rootStyle = document.documentElement.style;
    var prevFont = rootStyle.getPropertyValue('--font-family');
    var prevSize = rootStyle.getPropertyValue('--font-size');
    var prevLh = rootStyle.getPropertyValue('--line-height');
    var prevAlign = rootStyle.getPropertyValue('--text-align');
    var prevPadL = rootStyle.getPropertyValue('--pad-left');
    var prevPageH = rootStyle.getPropertyValue('--page-height');
    var prevPageW = rootStyle.getPropertyValue('--page-width');
    var prevTtsPad = rootStyle.getPropertyValue('--tts-pad-bottom');

    for (var k in cfg.vars) {
      if (Object.prototype.hasOwnProperty.call(cfg.vars, k)) {
        rootStyle.setProperty(k, cfg.vars[k]);
      }
    }
    state.paginate = Boolean(cfg.paginate);
    state.viewportWidth = cfg.viewportWidth || state.viewportWidth;
    state.viewportHeight = cfg.viewportHeight || state.viewportHeight;
    document.body.classList.toggle('mode-pages', state.paginate);
    document.body.classList.toggle('mode-scroll', !state.paginate);

    var typographyChanged =
      prevPaginate !== state.paginate ||
      prevFont !== cfg.vars['--font-family'] ||
      prevSize !== cfg.vars['--font-size'] ||
      prevLh !== cfg.vars['--line-height'] ||
      prevAlign !== cfg.vars['--text-align'] ||
      prevPadL !== cfg.vars['--pad-left'];
    var viewportChanged =
      prevPageH !== cfg.vars['--page-height'] ||
      prevPageW !== cfg.vars['--page-width'] ||
      prevTtsPad !== cfg.vars['--tts-pad-bottom'];
    var layoutChanged = typographyChanged || viewportChanged;

    if (typographyChanged) {
      clearCachedSelection(false);
    }

    if (!layoutChanged) {
      return;
    }

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (state.paginate) {
          scroller.scrollTop = 0;
          scroller.scrollLeft = 0;
          pagesBuiltSignature = '';
          measurePagination();
          var targetPage = prevProgress <= 0
            ? 0
            : clamp(Math.floor(Math.min(1, prevProgress) * totalPages - 0.0001), 0, totalPages - 1);
          currentPage = targetPage;
          clearPageTransforms();
        } else {
          document.body.classList.remove('pages-ready');
          pagesStage.innerHTML = '';
          pageElements = [];
          pagesBuiltSignature = '';
          renderHighlights(state.highlights);
          scroller.scrollLeft = 0;
          var maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
          scroller.scrollTop = clamp(prevProgress * maxScroll, 0, maxScroll);
        }
        reportLayout(true);
      });
    });
  };

  window.__paperclipApplyHighlights = function (list) {
    renderHighlights(list);
    if (state.paginate) {
      reportLayout(false);
    }
  };

  window.__paperclipCommitPendingHighlight = function (item) {
    if (item && item.id) {
      state.highlights = (state.highlights || []).filter(function (h) { return h.id !== item.id; });
      state.highlights.push(item);
      applyHighlightItem(item);
    }
    clearCachedSelection(false);
  };

  window.__paperclipRecolorHighlight = function (id, color) {
    var marks = findByAttrValue('mark.pc-hl', 'data-hl-id', id);
    for (var i = 0; i < marks.length; i++) {
      marks[i].setAttribute('data-color', color);
    }
    var notes = findByAttrValue('.pc-note', 'data-note-for', id);
    for (var j = 0; j < notes.length; j++) {
      notes[j].setAttribute('data-color', color);
    }
    for (var k = 0; k < state.highlights.length; k++) {
      if (state.highlights[k].id === id) {
        state.highlights[k].color = color;
      }
    }
  };

  window.__paperclipRemoveHighlight = function (id) {
    var marks = findByAttrValue('mark.pc-hl', 'data-hl-id', id);
    for (var m = marks.length - 1; m >= 0; m--) {
      var el = marks[m];
      var parent = el.parentNode;
      if (!parent) continue;
      while (el.firstChild) {
        parent.insertBefore(el.firstChild, el);
      }
      parent.removeChild(el);
      parent.normalize();
    }
    var notes = findByAttrValue('.pc-note', 'data-note-for', id);
    for (var i = 0; i < notes.length; i++) {
      if (notes[i].parentNode) notes[i].parentNode.removeChild(notes[i]);
    }
    state.highlights = (state.highlights || []).filter(function (h) { return h.id !== id; });
  };

  window.__paperclipClearSelection = function () {
    clearCachedSelection(false);
  };

  window.__paperclipGoToPage = function (idx, smooth) {
    goToPage(idx, Boolean(smooth));
  };

  window.__paperclipJumpToTop = function () {
    if (state.paginate) {
      goToPage(0, true);
    } else {
      try { scroller.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { scroller.scrollTop = 0; }
      reportScrollProgress(true);
    }
  };

  var lastTtsMatchEndNormOffset = 0;

  function clearTtsDomOnly() {
    var root = getSearchRoot();
    var spans = root.querySelectorAll('span.paperclip-tts-active, mark.pc-tts');
    var parents = [];
    for (var i = 0; i < spans.length; i++) {
      var el = spans[i];
      var parent = el.parentNode;
      if (!parent) continue;
      if (parents.indexOf(parent) < 0) parents.push(parent);
      while (el.firstChild) {
        parent.insertBefore(el.firstChild, el);
      }
      parent.removeChild(el);
    }
    for (var j = 0; j < parents.length; j++) {
      try { parents[j].normalize(); } catch (e) {}
    }
    var activeBlocks = root.querySelectorAll('.pc-tts-block');
    for (var k = 0; k < activeBlocks.length; k++) {
      activeBlocks[k].classList.remove('pc-tts-block');
    }
  }

  function normalizeTtsChar(ch) {
    if (ch === '\\u201C' || ch === '\\u201D' || ch === '\\u201E' || ch === '\\u201F') return '"';
    if (ch === '\\u2018' || ch === '\\u2019' || ch === '\\u201A' || ch === '\\u201B') return "'";
    if (ch === '\\u2013' || ch === '\\u2014' || ch === '\\u2212') return '-';
    if (ch === '\\u00A0') return ' ';
    return ch.toLowerCase();
  }

  function normalizeTtsString(str) {
    var s = String(str || '');
    var out = '';
    var prevSpace = true;
    for (var i = 0; i < s.length; i++) {
      var ch = normalizeTtsChar(s[i]);
      var isWs = (ch === ' ' || ch === '\\n' || ch === '\\r' || ch === '\\t');
      if (isWs) {
        if (!prevSpace) {
          out += ' ';
          prevSpace = true;
        }
      } else {
        out += ch;
        prevSpace = false;
      }
    }
    if (out.length > 0 && out[out.length - 1] === ' ') {
      out = out.slice(0, -1);
    }
    return out;
  }

  function buildNormalizedTextIndex(root) {
    var nodes = getTextNodes(root);
    var norm = '';
    var mapNodes = [];
    var mapOffsets = [];
    var prevSpace = true;
    for (var nIdx = 0; nIdx < nodes.length; nIdx++) {
      var node = nodes[nIdx];
      var text = node.nodeValue || '';
      for (var i = 0; i < text.length; i++) {
        var ch = normalizeTtsChar(text[i]);
        var isWs = (ch === ' ' || ch === '\\n' || ch === '\\r' || ch === '\\t');
        if (isWs) {
          if (!prevSpace) {
            norm += ' ';
            mapNodes.push(node);
            mapOffsets.push(i);
            prevSpace = true;
          }
        } else {
          norm += ch;
          mapNodes.push(node);
          mapOffsets.push(i);
          prevSpace = false;
        }
      }
    }
    return { norm: norm, mapNodes: mapNodes, mapOffsets: mapOffsets };
  }

  function wrapNormalizedRange(index, startNorm, endNorm, className) {
    if (!index || endNorm <= startNorm || startNorm < 0 || startNorm >= index.mapNodes.length) {
      return null;
    }
    var clampedEnd = Math.min(index.mapNodes.length, endNorm);
    var endCharIdx = clampedEnd - 1;
    // Group contiguous slices per Text node.
    var groups = [];
    var curNode = null;
    var curStart = 0;
    var curEnd = 0;
    for (var i = startNorm; i <= endCharIdx; i++) {
      var node = index.mapNodes[i];
      var off = index.mapOffsets[i];
      if (node === curNode) {
        curEnd = off + 1;
      } else {
        if (curNode !== null) {
          groups.push({ node: curNode, start: curStart, end: curEnd });
        }
        curNode = node;
        curStart = off;
        curEnd = off + 1;
      }
    }
    if (curNode !== null) {
      groups.push({ node: curNode, start: curStart, end: curEnd });
    }
    var firstSpan = null;
    for (var g = groups.length - 1; g >= 0; g--) {
      var grp = groups[g];
      var target = grp.node;
      if (!target.parentNode) continue;
      var len = (target.nodeValue || '').length;
      if (grp.end < len) {
        target.splitText(grp.end);
      }
      if (grp.start > 0) {
        target = target.splitText(grp.start);
      }
      var span = document.createElement('span');
      span.className = className;
      target.parentNode.replaceChild(span, target);
      span.appendChild(target);
      firstSpan = span;
    }
    return firstSpan;
  }

  function findFullTtsNormRange(normText, rawNeedle, searchFrom) {
    var needle = normalizeTtsString(rawNeedle);
    if (!needle || needle.length < 3) return null;

    // 1. Exact sequential forward match starting slightly before lastMatchedEndOffset.
    var exactIdx = normText.indexOf(needle, searchFrom);
    if (exactIdx < 0 && searchFrom > 0) {
      exactIdx = normText.indexOf(needle);
    }
    if (exactIdx >= 0) {
      return { start: exactIdx, end: exactIdx + needle.length };
    }

    // 2. Anchor fallback for stripped citations/URLs/minor inline clutter:
    // match first 4-5 words -> last 4-5 words within chunkLength * 1.45 forward.
    var words = needle.split(' ');
    if (words.length >= 6) {
      var head = words.slice(0, Math.min(5, words.length)).join(' ');
      var tail = words.slice(-Math.min(5, words.length)).join(' ');
      var startIdx = normText.indexOf(head, searchFrom);
      if (startIdx < 0 && searchFrom > 0) {
        startIdx = normText.indexOf(head);
      }
      if (startIdx >= 0) {
        var maxEnd = Math.min(normText.length, startIdx + Math.ceil(needle.length * 1.45) + 32);
        var tailIdx = normText.indexOf(tail, startIdx + head.length);
        if (tailIdx >= 0 && tailIdx + tail.length <= maxEnd) {
          var endIdx = tailIdx + tail.length;
          // Expand to trailing sentence punctuation / closing quote.
          while (endIdx < normText.length && /[.!?…"')\\]]/.test(normText[endIdx])) {
            endIdx += 1;
          }
          return { start: startIdx, end: endIdx };
        }
        // Try shorter 3-word tail anchor before giving up.
        if (words.length >= 4) {
          var shortTail = words.slice(-3).join(' ');
          var sTailIdx = normText.indexOf(shortTail, startIdx + head.length);
          if (sTailIdx >= 0 && sTailIdx + shortTail.length <= maxEnd) {
            var sEndIdx = sTailIdx + shortTail.length;
            while (sEndIdx < normText.length && /[.!?…"')\\]]/.test(normText[sEndIdx])) {
              sEndIdx += 1;
            }
            return { start: startIdx, end: sEndIdx };
          }
        }
      }
    }

    return null;
  }

  function findTtsTargetElement(hint) {
    var root = getSearchRoot();
    var active = root.querySelector('span.paperclip-tts-active') || root.querySelector('mark.pc-tts') || root.querySelector('.pc-tts-block');
    if (active) return active;
    if (!hint) return null;
    if (hint.snippet) {
      var idx = buildNormalizedTextIndex(root);
      var range = findFullTtsNormRange(idx.norm, hint.snippet, Math.max(0, lastTtsMatchEndNormOffset - 120));
      if (range && range.start < idx.mapNodes.length) {
        var node = idx.mapNodes[range.start];
        return node.parentElement || node;
      }
    }
    return getBlockByKey(hint.blockKey || '', '');
  }

  function isElementVisibleInScroller(el) {
    if (state.paginate && pageElements.length > 0) {
      var idx = getPageIndexOfElement(el);
      return idx >= 0 && idx === currentPage;
    }
    var sr = scroller.getBoundingClientRect();
    var er = getFirstVisualRect(el);
    if (!er) return false;
    return er.bottom > sr.top + 8 && er.top < sr.bottom - 8;
  }

  function snapToTtsElement(el, forceInstant) {
    if (!el) return;
    if (state.paginate && pageElements.length > 0) {
      var page = getPageIndexOfElement(el);
      if (page >= 0) {
        goToPage(page, { immediate: forceInstant || state.reduceMotion });
      }
      return;
    }
    var sr = scroller.getBoundingClientRect();
    var er = getFirstVisualRect(el);
    if (!er) return;
    var maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    var targetTop = clamp((er.top - sr.top) + scroller.scrollTop - (scroller.clientHeight * 0.36), 0, maxScroll);
    if (forceInstant || state.reduceMotion) {
      var prevVertBeh = scroller.style.scrollBehavior;
      scroller.style.scrollBehavior = 'auto';
      scroller.scrollTop = targetTop;
      requestAnimationFrame(function () {
        scroller.style.scrollBehavior = prevVertBeh;
      });
    } else {
      try {
        scroller.scrollTo({ top: targetTop, behavior: 'smooth' });
      } catch (e) {
        scroller.scrollTop = targetTop;
      }
    }
    reportScrollProgress(true);
  }

  function scrollTtsElementIntoView(el) {
    if (!el) return;
    ttsProgrammaticScrollUntil = Date.now() + 750;
    snapToTtsElement(el, false);
  }

  function findTtsRangeInBlock(blockEl, snippet) {
    if (!blockEl || !snippet) return null;
    var blockText = getPlainText(blockEl);
    var lowerBlock = blockText.toLowerCase();
    var target = String(snippet).replace(/\\s+/g, ' ').trim();
    if (!target) return null;
    var stripped = target.replace(/[“”"'‘’\\x60\\[\\]()]/g, '').replace(/\\s+/g, ' ').trim();
    var candidates = [target];
    if (stripped && stripped !== target) candidates.push(stripped);
    if (target.length > 56) candidates.push(target.slice(0, 56).trim());
    var words = target.split(' ');
    if (words.length >= 8) candidates.push(words.slice(0, 8).join(' '));
    if (words.length >= 6) candidates.push(words.slice(0, 6).join(' '));
    if (words.length >= 4) candidates.push(words.slice(0, 4).join(' '));
    if (words.length >= 3) candidates.push(words.slice(0, 3).join(' '));
    for (var c = 0; c < candidates.length; c++) {
      var needle = candidates[c].toLowerCase();
      if (needle.length < 4) continue;
      var idx = lowerBlock.indexOf(needle);
      if (idx >= 0) {
        return { start: idx, end: Math.min(blockText.length, idx + candidates[c].length) };
      }
    }
    return null;
  }

  function setTtsHighlight(payload) {
    // Freeze TTS DOM mutations while selecting or dragging handles so Chromium never drops selection.
    if (hasActiveDomSelection() || (isPointerDown && window.__paperclipPendingSelection)) {
      pendingTtsClear = false;
      pendingTtsPayload = payload || null;
      return;
    }
    clearTtsDomOnly();
    if (!payload) {
      ttsActive = false;
      return;
    }
    if (payload.accentBg) {
      document.documentElement.style.setProperty('--tts-bg', payload.accentBg);
    }
    if (payload.accentBorder) {
      document.documentElement.style.setProperty('--tts-border', payload.accentBorder);
    }

    var root = getSearchRoot();
    var snippet = payload.snippet || '';
    var scrollTarget = null;

    if (snippet) {
      var index = buildNormalizedTextIndex(root);
      var searchFrom = Math.max(0, lastTtsMatchEndNormOffset - 120);
      var found = findFullTtsNormRange(index.norm, snippet, searchFrom);
      if (found) {
        lastTtsMatchEndNormOffset = found.end;
        scrollTarget = wrapNormalizedRange(index, found.start, found.end, 'paperclip-tts-active');
      }
    }

    // Fallback to whole block highlight if chunk text couldn't be matched directly (e.g. "Code block skipped.")
    if (!scrollTarget) {
      var blockEls = getBlocksByKey(payload.blockKey || '', payload.legacyKey || '');
      if (blockEls.length > 0) {
        blockEls[0].classList.add('pc-tts-block');
        scrollTarget = blockEls[0];
      }
    }

    if (!scrollTarget) {
      ttsActive = false;
      return;
    }

    ttsActive = true;
    if (!ttsFollowPaused && payload.autoScroll !== false) {
      scrollTtsElementIntoView(scrollTarget);
    }
  }

  window.__paperclipSetTtsHighlight = function (payload) {
    setTtsHighlight(payload);
  };

  window.__paperclipClearTtsHighlight = function () {
    if (hasActiveDomSelection() || (isPointerDown && window.__paperclipPendingSelection)) {
      pendingTtsPayload = null;
      pendingTtsClear = true;
      return;
    }
    pendingTtsPayload = null;
    pendingTtsClear = false;
    clearTtsDomOnly();
    ttsActive = false;
    lastTtsMatchEndNormOffset = 0;
    if (ttsFollowVerifyTimer) {
      clearTimeout(ttsFollowVerifyTimer);
      ttsFollowVerifyTimer = null;
    }
    if (ttsFollowVerifyTimer2) {
      clearTimeout(ttsFollowVerifyTimer2);
      ttsFollowVerifyTimer2 = null;
    }
    if (ttsFollowPaused) {
      ttsFollowPaused = false;
      post({ type: 'ttsFollowState', paused: false });
    }
  };

  window.__paperclipFollowTts = function (hint) {
    if (ttsFollowVerifyTimer) {
      clearTimeout(ttsFollowVerifyTimer);
      ttsFollowVerifyTimer = null;
    }
    if (ttsFollowVerifyTimer2) {
      clearTimeout(ttsFollowVerifyTimer2);
      ttsFollowVerifyTimer2 = null;
    }
    if (scrollIdleTimer) {
      clearTimeout(scrollIdleTimer);
      scrollIdleTimer = null;
    }
    ttsProgrammaticScrollUntil = Date.now() + 750;
    var target = findTtsTargetElement(hint);
    if (!target) {
      post({ type: 'ttsFollowArrived', arrived: false, currentPage: currentPage, totalPages: totalPages });
      return;
    }
    snapToTtsElement(target, true);
    // Double post-settle verification (150ms & 320ms): re-snap if trailing native fling moved target off-page.
    ttsFollowVerifyTimer = setTimeout(function () {
      ttsFollowVerifyTimer = null;
      var check1 = findTtsTargetElement(hint) || target;
      if (check1 && !isElementVisibleInScroller(check1)) {
        snapToTtsElement(check1, true);
      }
    }, 150);
    ttsFollowVerifyTimer2 = setTimeout(function () {
      ttsFollowVerifyTimer2 = null;
      var check2 = findTtsTargetElement(hint) || target;
      if (check2 && !isElementVisibleInScroller(check2)) {
        snapToTtsElement(check2, true);
      }
      ttsFollowPaused = false;
      post({
        type: 'ttsFollowArrived',
        arrived: true,
        currentPage: currentPage,
        totalPages: totalPages
      });
    }, 320);
  };

  window.__paperclipSearch = function (query, activeIndex) {
    applySearch(query, activeIndex, true);
  };

  // Boot: apply saved highlights, restore position, measure pages, then signal ready.
  function boot() {
    renderHighlights(state.highlights);
    if (currentSearchQuery) {
      applySearch(currentSearchQuery, 0, false);
    }
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        restoreReadingPosition(
          state.initialProgress,
          state.initialOffset,
          state.initialPageIndex,
          state.initialMode
        );
        var layout = state.paginate ? measurePagination() : { currentPage: 0, totalPages: 1 };
        var maxScroll = state.paginate ? 0 : Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        var progress = state.paginate
          ? (layout.totalPages > 0 ? (layout.currentPage + 1) / layout.totalPages : 0)
          : (maxScroll > 0 ? scroller.scrollTop / maxScroll : 1);
        lastPostedProgress = progress;
        post({
          type: 'ready',
          mode: state.paginate ? 'pages' : 'scroll',
          currentPage: layout.currentPage,
          totalPages: layout.totalPages,
          progress: progress,
          scrollTop: state.paginate ? 0 : Math.round(scroller.scrollTop),
          maxScroll: Math.round(maxScroll)
        });
      });
    });
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    boot();
  } else {
    document.addEventListener('DOMContentLoaded', boot);
  }
})();
</script>
</body>
</html>`;
}

export function buildReaderUpdatePrefsScript(
  style: ReaderWebViewStyleConfig
): string {
  const payload = buildCssVarsPayload(style);
  return `if (window.__paperclipUpdatePrefs) { window.__paperclipUpdatePrefs(${safeJsonForScript(payload)}); } true;`;
}

export function buildReaderApplyHighlightsScript(
  annotations: ReaderAnnotation[]
): string {
  return `if (window.__paperclipApplyHighlights) { window.__paperclipApplyHighlights(${safeJsonForScript(normalizeHighlights(annotations))}); } true;`;
}

export function buildReaderCommitHighlightScript(
  annotation: ReaderAnnotation
): string {
  const payload = normalizeHighlights([annotation])[0];
  return `if (window.__paperclipCommitPendingHighlight) { window.__paperclipCommitPendingHighlight(${safeJsonForScript(payload)}); } true;`;
}

export function buildReaderRecolorHighlightScript(
  id: string,
  color: HighlightColor
): string {
  return `if (window.__paperclipRecolorHighlight) { window.__paperclipRecolorHighlight(${safeJsonForScript(id)}, ${safeJsonForScript(color)}); } true;`;
}

export function buildReaderRemoveHighlightScript(id: string): string {
  return `if (window.__paperclipRemoveHighlight) { window.__paperclipRemoveHighlight(${safeJsonForScript(id)}); } true;`;
}

export function buildReaderClearSelectionScript(): string {
  return `if (window.__paperclipClearSelection) { window.__paperclipClearSelection(); } true;`;
}

export function buildReaderSearchScript(
  query: string,
  activeIndex: number
): string {
  return `if (window.__paperclipSearch) { window.__paperclipSearch(${safeJsonForScript(query)}, ${Math.max(0, Math.floor(activeIndex))}); } true;`;
}

export function buildReaderJumpToTopScript(): string {
  return `if (window.__paperclipJumpToTop) { window.__paperclipJumpToTop(); } true;`;
}

export function buildReaderAnnotateModeScript(enabled: boolean): string {
  return `window.__paperclipAnnotateMode = ${enabled ? "true" : "false"}; true;`;
}

export function buildReaderSetTtsHighlightScript(payload: {
  blockKey?: string;
  legacyKey?: string;
  snippet: string;
  accentBg?: string;
  accentBorder?: string;
  autoScroll?: boolean;
}): string {
  return `if (window.__paperclipSetTtsHighlight) { window.__paperclipSetTtsHighlight(${safeJsonForScript(payload)}); } true;`;
}

export function buildReaderClearTtsHighlightScript(): string {
  return `if (window.__paperclipClearTtsHighlight) { window.__paperclipClearTtsHighlight(); } true;`;
}

export function buildReaderFollowTtsScript(hint?: {
  blockKey?: string;
  snippet?: string;
}): string {
  return `if (window.__paperclipFollowTts) { window.__paperclipFollowTts(${safeJsonForScript(hint ?? null)}); } true;`;
}
