import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildCssVarsPayload,
  buildReaderDocumentHtml,
  buildReaderUpdatePrefsScript,
  computeReaderSidePadding,
  escapeHtml,
  getReaderWebViewThemeTokens,
  isSafeDisplayImageUri,
  isVideoMediaUrl,
  splitTextIntoLinkParts,
} from "../src/features/reader/utils/readerWebViewHtml.ts";
import { resolveBlockHighlightRanges } from "../src/features/reader/utils/selection.ts";

const BASE_STYLE = {
  background: "black",
  font: "serif",
  fontSize: 18,
  lineHeightMultiplier: 1.55,
  paragraphSpacing: 16,
  width: "standard",
  align: "left",
  paginate: true,
  viewportWidth: 390,
  viewportHeight: 720,
};

test("getReaderWebViewThemeTokens returns exact Paperclip AMOLED palette", () => {
  const tokens = getReaderWebViewThemeTokens("black");
  assert.equal(tokens.background, "#000000");
  assert.equal(tokens.text, "#E8E5DD");
  assert.equal(tokens.isDark, true);
  assert.equal(tokens.tints.yellow.background, "#4A421B");
});

test("escapeHtml neutralizes HTML injection characters", () => {
  assert.equal(
    escapeHtml(`<script>alert("x" & 'y')</script>`),
    "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;"
  );
});

test("splitTextIntoLinkParts preserves text offsets and strips trailing punctuation", () => {
  const input = "Read https://example.com/post, then continue.";
  const parts = splitTextIntoLinkParts(input);
  assert.deepEqual(parts, [
    { type: "text", value: "Read " },
    { type: "link", value: "https://example.com/post" },
    { type: "text", value: ", then continue." },
  ]);
  assert.equal(parts.map((p) => p.value).join(""), input);
});

test("isSafeDisplayImageUri allows offline file/content/data and http(s) only", () => {
  assert.equal(isSafeDisplayImageUri("file:///data/img.jpg"), true);
  assert.equal(isSafeDisplayImageUri("content://media/1"), true);
  assert.equal(isSafeDisplayImageUri("data:image/png;base64,abc"), true);
  assert.equal(isSafeDisplayImageUri("https://example.com/a.jpg"), true);
  assert.equal(isSafeDisplayImageUri("javascript:alert(1)"), false);
});

test("computeReaderSidePadding scales across narrow, standard, and wide modes", () => {
  const narrow = computeReaderSidePadding("narrow", 420);
  const standard = computeReaderSidePadding("standard", 420);
  const wide = computeReaderSidePadding("wide", 420);
  assert.ok(narrow.left > standard.left);
  assert.ok(standard.left > wide.left);
  assert.equal(wide.right - wide.left, 10);
});

test("buildReaderDocumentHtml generates offline self-contained HTML with pagination and selection cache", () => {
  const html = buildReaderDocumentHtml({
    title: "Offline <Test> Title",
    domain: "example.com",
    wordCount: 440,
    blocks: [
      {
        type: "image",
        src: "file:///data/hero.jpg",
        fallbackSrc: "https://example.com/hero.jpg",
        alt: "Hero caption",
        blockKey: "block-img-0",
      },
      {
        type: "paragraph",
        text: "Hello world from https://example.com/link today.",
        blockKey: "block-p-0",
        legacyKey: "paragraph:Hello world",
      },
    ],
    style: BASE_STYLE,
    highlights: [
      {
        id: "hl-1",
        blockKey: "block-p-0",
        color: "yellow",
        note: "Saved note",
        createdAt: 1,
        startOffset: 0,
        endOffset: 11,
        selectedText: "Hello world",
      },
      {
        id: "hl-legacy",
        blockKey: "paragraph:Hello world",
        color: "blue",
        note: "",
        createdAt: 2,
      },
    ],
  });

  // Zero external scripts, stylesheets, or font URLs
  assert.equal(/<script[^>]+src=/i.test(html), false);
  assert.equal(/<link[^>]+href=/i.test(html), false);

  // Viewport disables zoom
  assert.ok(html.includes("user-scalable=no"));

  // Exact AMOLED theme + escaped title + metadata
  assert.ok(html.includes("--bg: #000000;"));
  assert.ok(html.includes("--text: #E8E5DD;"));
  assert.ok(html.includes("Offline &lt;Test&gt; Title"));
  assert.ok(html.includes("example.com · 2 min read"));

  // Local image + caption + fallback attribute
  assert.ok(html.includes('src="file:///data/hero.jpg"'));
  assert.ok(html.includes('data-fallback-src="https://example.com/hero.jpg"'));
  assert.ok(html.includes("Hero caption"));

  // External link rendered safely
  assert.ok(html.includes('data-external="1"'));

  // Android selection cache & CSS pagination present
  assert.ok(html.includes("window.__paperclipPendingSelection"));
  assert.ok(html.includes("id=\"pages-stage\""));
  assert.ok(html.includes(".pc-page.is-active"));
  assert.ok(html.includes("buildDiscretePages"));
  assert.ok(html.includes("body.mode-pages.has-selection #reader-scroller"));
  assert.ok(html.includes("hl-legacy"));
  assert.ok(html.includes("hl-1"));
});

test("buildReaderUpdatePrefsScript emits valid JS updating CSS custom properties", () => {
  const payload = buildCssVarsPayload({ ...BASE_STYLE, background: "sepia", paginate: false });
  assert.equal(payload.vars["--bg"], "#F4ECD8");
  assert.equal(payload.vars["--image-height"], "220px");

  const script = buildReaderUpdatePrefsScript({
    ...BASE_STYLE,
    background: "sepia",
    paginate: false,
  });
  assert.ok(script.includes("window.__paperclipUpdatePrefs("));
  assert.ok(script.includes("#F4ECD8"));
  assert.ok(script.endsWith("true;"));
});

test("resolveBlockHighlightRanges handles global/inline offsets and legacy blocks safely", () => {
  const blockText = "Reading inside WebView keeps offsets accurate.";
  const segments = resolveBlockHighlightRanges(blockText, [
    { id: "partial", startOffset: 15, endOffset: 22, selectedText: "WebView" },
    { id: "legacy" },
  ]);
  assert.equal(segments.length, 3);
  assert.equal(blockText.slice(segments[1].start, segments[1].end), "WebView");
});

test("buildReaderDocumentHtml emits properly escaped /\\s+/g regex and preserves lowercase s", () => {
  const html = buildReaderDocumentHtml({
    title: "Test",
    domain: "example.com",
    wordCount: 120,
    blocks: [],
    style: BASE_STYLE,
    highlights: [],
  });

  // Extract inline script block
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  const script = scriptMatch[1];

  // Must emit literal /\s+/g (never corrupted /s+/g)
  assert.ok(script.includes(".replace(/\\s+/g, ' ')"));
  assert.equal(script.includes(".replace(/s+/g"), false);

  // Verify the emitted regex round-trips sentences with multiple 's' characters intact
  const regexMatch = script.match(/function normWs\(s\)\s*\{\s*return String\(s \|\| ''\)\.replace\((\/[^/]+\/g), ' '\)\.trim\(\);/);
  assert.ok(regexMatch);
  const normalize = new Function(
    "input",
    `return String(input || '').replace(${regexMatch[1]}, ' ').trim();`
  );
  const sample = "The public has a right to know how their government is surveilling and monitoring them,";
  assert.equal(normalize(sample), sample);
  assert.equal(normalize("  has   a   right   is   surveilling  "), "has a right is surveilling");
});

test("isVideoMediaUrl detects MP4, WebM, M4V, and CDN video filters while keeping GIF/WebP as images", () => {
  assert.equal(
    isVideoMediaUrl(
      "https://cdn.theatlantic.com/thumbor/abc123/filters:format(vp9)/media/cinemagraph/2026/Cybersecurity_fears_loop.mp4"
    ),
    true
  );
  assert.equal(isVideoMediaUrl("https://example.com/loop.webm?v=1"), true);
  assert.equal(isVideoMediaUrl("https://example.com/clip.m4v#t=0"), true);
  assert.equal(
    isVideoMediaUrl("https://cdn.example.com/img/filters:format(mp4)/hero"),
    true
  );
  assert.equal(isVideoMediaUrl("https://example.com/anim.gif"), false);
  assert.equal(isVideoMediaUrl("https://example.com/anim.webp"), false);
  assert.equal(isVideoMediaUrl("https://example.com/photo.jpg"), false);
});

test("buildReaderDocumentHtml renders looping muted video cinemagraphs and respects reduceMotion", () => {
  const videoUrl =
    "https://cdn.theatlantic.com/thumbor/abc/filters:format(vp9)/media/cinemagraph/Cybersecurity_fears_loop.mp4";
  const posterUrl = "https://cdn.theatlantic.com/poster.jpg";

  const animatedHtml = buildReaderDocumentHtml({
    title: "Welcome to the Era of Cyberstress",
    domain: "theatlantic.com",
    wordCount: 1200,
    blocks: [
      {
        type: "image",
        src: videoUrl,
        poster: posterUrl,
        alt: "Cyberstress hero",
        blockKey: "hero-0",
      },
    ],
    style: BASE_STYLE,
    highlights: [],
    reduceMotion: false,
  });

  assert.ok(animatedHtml.includes(`<video class="pc-video" src="${videoUrl}"`));
  assert.ok(animatedHtml.includes(`poster="${posterUrl}"`));
  assert.ok(animatedHtml.includes(" autoplay loop muted playsinline preload=\"auto\""));
  assert.ok(animatedHtml.includes("loadedmetadata"));
  assert.ok(animatedHtml.includes("loadeddata"));
  assert.ok(animatedHtml.includes("max-height: 40vh;"));

  const reducedHtml = buildReaderDocumentHtml({
    title: "Welcome to the Era of Cyberstress",
    domain: "theatlantic.com",
    wordCount: 1200,
    blocks: [
      {
        type: "image",
        src: videoUrl,
        alt: "Cyberstress hero",
        blockKey: "hero-0",
      },
    ],
    style: BASE_STYLE,
    highlights: [],
    reduceMotion: true,
  });

  assert.ok(reducedHtml.includes("<video class=\"pc-video\""));
  assert.equal(reducedHtml.includes(" autoplay "), false);

  const gifHtml = buildReaderDocumentHtml({
    title: "GIF test",
    domain: "example.com",
    wordCount: 200,
    blocks: [
      {
        type: "image",
        src: "https://example.com/loop.gif",
        alt: "Looping gif",
        blockKey: "gif-0",
      },
    ],
    style: BASE_STYLE,
    highlights: [],
  });
  assert.ok(gifHtml.includes('<img class="pc-image" src="https://example.com/loop.gif"'));
});
