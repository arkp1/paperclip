import type { HighlightColor, ReaderAnnotation } from "@/features/reader/services/annotationService";
import type {
  ReaderAlign,
  ReaderBackground,
  ReaderFont,
  ReaderWidth,
} from "@/features/reader/hooks/useReaderPreferences";

export type ReaderWebViewBlock =
  | {
      type: "heading" | "paragraph" | "quote";
      text: string;
      blockKey: string;
      legacyKey: string;
    }
  | {
      type: "image";
      src: string;
      fallbackSrc?: string;
      poster?: string;
      mediaType?: "image" | "video";
      alt: string;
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
  if (block.type === "image") {
    if (!isSafeDisplayImageUri(block.src)) {
      return "";
    }
    const safeSrc = escapeHtml(block.src);
    const safeFallback =
      block.fallbackSrc && isSafeDisplayImageUri(block.fallbackSrc)
        ? escapeHtml(block.fallbackSrc)
        : "";
    const altText = block.alt && block.alt !== "Article image" ? block.alt : "";
    const safeAlt = escapeHtml(block.alt || "Article image");
    const captionHtml = altText
      ? `<figcaption class="pc-caption">${escapeHtml(altText)}</figcaption>`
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
  const inner = renderInlineHtml(block.text);

  if (block.type === "heading") {
    return `<h2 class="pc-block pc-heading" ${attrs}>${inner}</h2>`;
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
  const headingFontSize = style.fontSize + 4;
  const headingLineHeightPx = Math.round(headingFontSize * style.lineHeightMultiplier);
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
      "--font-family": getReaderWebViewFontStack(style.font),
      "--font-size": `${style.fontSize}px`,
      "--line-height": `${bodyLineHeightPx}px`,
      "--heading-size": `${headingFontSize}px`,
      "--heading-line-height": `${headingLineHeightPx}px`,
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
      "--image-height": style.paginate ? "150px" : "220px",
      "--hl-ink": tokens.highlightInk,
      "--hl-yellow-bg": tokens.tints.yellow.background,
      "--hl-yellow-border": tokens.tints.yellow.border,
      "--hl-green-bg": tokens.tints.green.background,
      "--hl-green-border": tokens.tints.green.border,
      "--hl-blue-bg": tokens.tints.blue.background,
      "--hl-blue-border": tokens.tints.blue.border,
      "--hl-pink-bg": tokens.tints.pink.background,
      "--hl-pink-border": tokens.tints.pink.border,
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
    overflow-x: auto;
    overflow-y: hidden;
    scroll-snap-type: x mandatory;
    overscroll-behavior-x: none;
  }
  body.mode-pages.has-selection #reader-scroller {
    overflow-x: hidden !important;
  }
  #snap-track {
    display: none;
  }
  body.mode-pages #snap-track {
    display: flex;
    position: absolute;
    top: 0;
    left: 0;
    height: 1px;
    pointer-events: none;
    z-index: 0;
  }
  .pc-snap-stop {
    flex: 0 0 var(--page-width);
    width: var(--page-width);
    height: 1px;
    scroll-snap-align: start;
    scroll-snap-stop: always;
  }
  #reader-page-inner {
    position: relative;
    z-index: 1;
    width: 100%;
  }
  body.mode-scroll #reader-page-inner {
    padding-top: var(--scroll-pad-top);
    padding-bottom: calc(148px + var(--safe-bottom, 0px));
    display: flex;
    justify-content: center;
  }
  body.mode-pages #reader-page-inner {
    height: var(--page-height);
    padding-top: var(--page-pad-top);
    padding-bottom: var(--page-pad-bottom);
  }
  #article-columns {
    width: 100%;
  }
  body.mode-scroll #article-columns {
    max-width: 100%;
    column-width: auto;
    height: auto;
  }
  body.mode-pages #article-columns {
    height: 100%;
    width: var(--page-width);
    column-width: var(--page-width);
    column-gap: 0px;
    column-fill: auto;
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
    margin-top: 18px;
    font-size: var(--heading-size);
    line-height: var(--heading-line-height);
    font-weight: 700;
    text-align: left;
    break-after: avoid;
    -webkit-column-break-after: avoid;
    break-inside: avoid;
    -webkit-column-break-inside: avoid;
  }
  .pc-quote {
    font-style: italic;
    margin-left: var(--pad-left);
    margin-right: var(--pad-right);
    padding-left: 16px;
    padding-right: 0;
    border-left: 2px solid var(--muted);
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
    margin-top: 8px;
    font-family: var(--font-family);
    font-size: 11px;
    line-height: 16px;
    color: var(--muted);
    user-select: none;
    -webkit-user-select: none;
  }
  a {
    color: var(--text);
    text-decoration: underline;
    text-decoration-color: var(--muted);
    text-underline-offset: 2px;
  }
  mark.pc-hl {
    color: var(--hl-ink);
    border-radius: 2px;
    padding: 0 1px;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
    cursor: pointer;
  }
  mark.pc-hl[data-color="yellow"] {
    background: var(--hl-yellow-bg);
    border-bottom: 1.5px solid var(--hl-yellow-border);
  }
  mark.pc-hl[data-color="green"] {
    background: var(--hl-green-bg);
    border-bottom: 1.5px solid var(--hl-green-border);
  }
  mark.pc-hl[data-color="blue"] {
    background: var(--hl-blue-bg);
    border-bottom: 1.5px solid var(--hl-blue-border);
  }
  mark.pc-hl[data-color="pink"] {
    background: var(--hl-pink-bg);
    border-bottom: 1.5px solid var(--hl-pink-border);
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
    </div>
  </div>
<script>
(function () {
  var state = ${initialStateJson};
  var scroller = document.getElementById('reader-scroller');
  var snapTrack = document.getElementById('snap-track');
  var columns = document.getElementById('article-columns');
  var bodyRoot = document.getElementById('article-body');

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
      if (node.parentNode && node.parentNode.closest && node.parentNode.closest('.pc-note, .pc-caption, .pc-figure')) {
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
    var skip = clone.querySelectorAll('.pc-note, .pc-caption, .pc-figure');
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
    var blocks = bodyRoot.querySelectorAll('.pc-block[data-block-key]');
    for (var i = 0; i < blocks.length; i++) {
      var el = blocks[i];
      if (blockKey && el.getAttribute('data-block-key') === blockKey) return el;
      if (blockKey && el.getAttribute('data-legacy-key') === blockKey) return el;
      if (legacyKey && el.getAttribute('data-legacy-key') === legacyKey) return el;
    }
    return null;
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
    var marks = bodyRoot.querySelectorAll(selector);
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
    var notes = bodyRoot.querySelectorAll('.pc-note');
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

    if (item.note && item.note.trim()) {
      var targetBlock = getBlockByKey(item.blockKey, item.legacyKey);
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
    var els = bodyRoot.querySelectorAll(selector);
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
    var blockEls = Array.prototype.slice.call(bodyRoot.querySelectorAll('[data-block-key]'));
    if (blockEls.length === 0) {
      blockEls = [bodyRoot];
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
    currentSearchHits = Array.prototype.slice.call(bodyRoot.querySelectorAll('mark.pc-search-hit'));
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
      var vw = getPageWidth();
      var rect = el.getBoundingClientRect();
      var absLeft = rect.left + scroller.scrollLeft;
      var page = clamp(Math.floor(Math.max(0, absLeft) / vw), 0, totalPages - 1);
      goToPage(page, false);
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

  function measurePagination() {
    if (!state.paginate) {
      totalPages = 1;
      currentPage = 0;
      return { currentPage: 0, totalPages: 1 };
    }
    var vw = getPageWidth();
    var maxScrollWidth = Math.max(columns.scrollWidth || 0, bodyRoot.scrollWidth || 0);
    var measured = Math.max(1, Math.round(maxScrollWidth / vw));
    // Guard against a stray 2-4px overflow creating a phantom blank trailing page.
    if (measured > 1 && maxScrollWidth - (measured - 1) * vw < 12) {
      measured = measured - 1;
    }
    totalPages = Math.max(1, measured);
    updateSnapTrack(totalPages, vw);
    currentPage = clamp(Math.round(scroller.scrollLeft / vw), 0, totalPages - 1);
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

  function goToPage(index, smooth) {
    if (!state.paginate) return;
    var vw = getPageWidth();
    var target = clamp(index, 0, Math.max(0, totalPages - 1));
    currentPage = target;
    var targetLeft = target * vw;
    suppressScrollReportUntil = Date.now() + 260;
    try {
      scroller.scrollTo({ left: targetLeft, top: 0, behavior: smooth ? 'smooth' : 'auto' });
    } catch (e) {
      scroller.scrollLeft = targetLeft;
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
      scroller.scrollLeft = targetPage * getPageWidth();
    } else {
      var maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      var targetTop = mode === 'scroll' && offset > 0
        ? Math.min(maxScroll, offset)
        : Math.min(maxScroll, progress * maxScroll);
      scroller.scrollTop = Math.max(0, targetTop);
    }
  }

  function snapshotSelection() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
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
        }, 120);
      }
      return;
    }
    if (collapseGraceTimer) {
      clearTimeout(collapseGraceTimer);
      collapseGraceTimer = null;
    }
    var range = sel.getRangeAt(0);
    if (!bodyRoot.contains(range.commonAncestorContainer)) {
      return;
    }
    var text = sel.toString().replace(/\\s+/g, ' ').trim();
    var rawText = sel.toString();
    if (!text) return;

    var globalStart = getNodeOffsetFromRangePoint(bodyRoot, range.startContainer, range.startOffset);
    var globalEnd = getNodeOffsetFromRangePoint(bodyRoot, range.endContainer, range.endOffset);
    var startBlock = closestBlock(range.startContainer);
    var endBlock = closestBlock(range.endContainer);
    var blockKey = startBlock ? startBlock.getAttribute('data-block-key') || '' : '';
    var legacyKey = startBlock ? startBlock.getAttribute('data-legacy-key') || '' : '';
    var startOffset = null;
    var endOffset = null;
    if (startBlock && startBlock === endBlock) {
      startOffset = getNodeOffsetFromRangePoint(startBlock, range.startContainer, range.startOffset);
      endOffset = getNodeOffsetFromRangePoint(startBlock, range.endContainer, range.endOffset);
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
    document.body.classList.add('has-selection');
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

  function clearCachedSelection(notifyRn) {
    if (collapseGraceTimer) {
      clearTimeout(collapseGraceTimer);
      collapseGraceTimer = null;
    }
    var had = Boolean(window.__paperclipPendingSelection);
    window.__paperclipPendingSelection = null;
    window.__paperclipLastValidRange = null;
    document.body.classList.remove('has-selection');
    try {
      var sel = window.getSelection();
      if (sel) sel.removeAllRanges();
    } catch (e) {}
    if (state.paginate) {
      scroller.scrollLeft = currentPage * getPageWidth();
    }
    if (notifyRn && had) {
      post({ type: 'selectionChange', hasSelection: false });
    }
  }

  document.addEventListener('selectionchange', function () {
    if (selectionTimer) clearTimeout(selectionTimer);
    selectionTimer = setTimeout(function () {
      selectionTimer = null;
      snapshotSelection();
    }, 35);
  });

  // Scroll listener (paginated page tracking + scroll percentage)
  scroller.addEventListener('scroll', function () {
    if (state.paginate) {
      if (document.body.classList.contains('has-selection')) {
        return;
      }
      if (scrollIdleTimer) clearTimeout(scrollIdleTimer);
      scrollIdleTimer = setTimeout(function () {
        scrollIdleTimer = null;
        if (Date.now() < suppressScrollReportUntil) return;
        var vw = getPageWidth();
        var nextPage = clamp(Math.round(scroller.scrollLeft / vw), 0, Math.max(0, totalPages - 1));
        if (nextPage !== currentPage) {
          currentPage = nextPage;
          var progress = totalPages > 0 ? (currentPage + 1) / totalPages : 0;
          lastPostedProgress = progress;
          post({
            type: 'pageChange',
            currentPage: currentPage,
            totalPages: totalPages,
            progress: progress
          });
        }
      }, 90);
    } else {
      reportScrollProgress(false);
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
    if (!e.touches || e.touches.length !== 1) {
      touchStart = null;
      return;
    }
    var t = e.touches[0];
    var sel = window.getSelection();
    var hasDomSel = Boolean(sel && sel.rangeCount > 0 && !sel.isCollapsed);
    touchStart = {
      x: t.clientX,
      y: t.clientY,
      time: Date.now(),
      moved: false,
      target: e.target,
      hadSelection: hasDomSel || Boolean(window.__paperclipPendingSelection)
    };
  }, { passive: true });

  scroller.addEventListener('touchmove', function (e) {
    if (!touchStart || !e.touches || e.touches.length !== 1) return;
    var t = e.touches[0];
    if (Math.hypot(t.clientX - touchStart.x, t.clientY - touchStart.y) >= 10) {
      touchStart.moved = true;
    }
  }, { passive: true });

  scroller.addEventListener('touchend', function (e) {
    if (!touchStart) return;
    var info = touchStart;
    touchStart = null;
    var duration = Date.now() - info.time;
    if (info.moved || duration >= 260) {
      lastTap = null;
      return;
    }
    var targetEl = info.target && info.target.nodeType === 3 ? info.target.parentElement : info.target;

    // Wait briefly so native selection handles / selectionchange win if active.
    if (info.hadSelection) {
      lastTap = null;
      // Single tap outside clears selection without turning page or toggling chrome.
      clearCachedSelection(false);
      post({ type: 'selectionClear' });
      return;
    }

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
      prevPageW !== cfg.vars['--page-width'];
    var layoutChanged = typographyChanged || viewportChanged;

    if (typographyChanged) {
      clearCachedSelection(false);
    }

    if (!layoutChanged && !state.paginate) {
      return;
    }

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (state.paginate) {
          scroller.scrollTop = 0;
          measurePagination();
          var targetPage = prevProgress <= 0
            ? 0
            : clamp(Math.floor(Math.min(1, prevProgress) * totalPages - 0.0001), 0, totalPages - 1);
          currentPage = targetPage;
          scroller.scrollLeft = targetPage * getPageWidth();
        } else {
          scroller.scrollLeft = 0;
          var maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
          scroller.scrollTop = prevMode === 'scroll'
            ? clamp(prevProgress * maxScroll, 0, maxScroll)
            : clamp(prevProgress * maxScroll, 0, maxScroll);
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
