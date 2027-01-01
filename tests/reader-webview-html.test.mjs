import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildCssVarsPayload,
  buildReaderDocumentHtml,
  buildReaderUpdatePrefsScript,
  computeReaderSidePadding,
  escapeHtml,
  getReaderWebViewThemeTokens,
  isLowSignalSeoAltText,
  isSafeDisplayImageUri,
  isVideoMediaUrl,
  splitTextIntoLinkParts,
} from "../src/features/reader/utils/readerWebViewHtml.ts";
import {
  deduplicateImageBlocks,
  estimateImageResolution,
  extractPlainTextFromHtml,
  getCanonicalImageKey,
  sanitizeInlineSemanticHtml,
  sanitizeSemanticHtml,
  stripGalleryThumbnailStrips,
} from "../src/features/reader/utils/cleanArticleHtml.ts";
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

test("semantic HTML sanitizer preserves rich tags & converts styled spans while stripping noise and publisher styles", () => {
  const rawInline =
    '<span style="font-family: Georgia; font-weight: 700; color: red;"><span style="font-style: italic">Question:</span></span> ' +
    'Read <a href="/story/42" class="link" onclick="evil()" style="color:#00f"><strong>this</strong> <em>piece</em></a>, ' +
    'or <a href="javascript:alert(1)">unsafe link</a>, with <font face="Comic Sans"><code>inlineCode()</code></font>, ' +
    '<u>under</u>, <s>strike</s>, <sup>2</sup>, <sub>0</sub><script>alert(1)</script>' +
    '<span class="sr-only">, external</span>!';

  const cleaned = sanitizeInlineSemanticHtml(rawInline, "https://example.com/news/post");
  assert.ok(cleaned.includes("<strong><em>Question:</em></strong>"));
  assert.ok(cleaned.includes('<a href="https://example.com/story/42" data-external="1"><strong>this</strong> <em>piece</em></a>'));
  assert.equal(cleaned.includes("javascript:"), false);
  assert.ok(cleaned.includes("unsafe link"));
  assert.ok(cleaned.includes("<code>inlineCode()</code>"));
  assert.ok(cleaned.includes("<u>under</u>"));
  assert.ok(cleaned.includes("<s>strike</s>"));
  assert.ok(cleaned.includes("<sup>2</sup>"));
  assert.ok(cleaned.includes("<sub>0</sub>"));
  assert.equal(cleaned.includes("style="), false);
  assert.equal(cleaned.includes("class="), false);
  assert.equal(cleaned.includes("<font"), false);
  assert.equal(cleaned.includes("<script"), false);
  assert.equal(cleaned.includes(", external"), false);

  // Combined bold + italic on a single <span> converts to nested <strong><em>...</em></strong>.
  const combo = sanitizeInlineSemanticHtml(
    '<span style="color:#111; font-weight: bold; font-style: italic;">Bold Italic Lead</span>'
  );
  assert.equal(combo, "<strong><em>Bold Italic Lead</em></strong>");

  // Full semantic block sanitizer keeps block hierarchy and strips overlays/scripts/styles.
  const rawBlock =
    '<div class="article-body">' +
    '<h2 id="sec-1" class="hed" style="font-size:40px">The Nightingale (March 19)</h2>' +
    '<figure class="hero"><img src="https://cdn.example.com/pic.jpg" class="img" alt="Film still" /><figcaption class="cap">Image Credit: <em>Sony Pictures</em></figcaption></figure>' +
    '<p class="graf"><span style="font-weight:600">Opening</span> paragraph with <em>emphasis</em>.</p>' +
    '<blockquote class="pull">A memorable quote.</blockquote>' +
    '<ul class="list"><li>First item</li><li>Second item</li></ul>' +
    '<pre class="code">const x = 1;</pre>' +
    '<div class="social-share-bar"><button>Share</button></div>' +
    '<iframe src="https://ads.example.com"></iframe>' +
    '<script>bad()</script>' +
    '</div>';
  const sanitized = sanitizeSemanticHtml(rawBlock, "https://example.com/");
  assert.ok(sanitized.includes("<h2>The Nightingale (March 19)</h2>"));
  assert.ok(sanitized.includes('<figure><img src="https://cdn.example.com/pic.jpg" alt="Film still" /><figcaption>Image Credit: <em>Sony Pictures</em></figcaption></figure>'));
  assert.ok(sanitized.includes("<p><strong>Opening</strong> paragraph with <em>emphasis</em>.</p>"));
  assert.ok(sanitized.includes("<blockquote>A memorable quote.</blockquote>"));
  assert.ok(sanitized.includes("<ul><li>First item</li><li>Second item</li></ul>"));
  assert.ok(sanitized.includes("<pre>const x = 1;</pre>"));
  assert.equal(sanitized.includes("social-share"), false);
  assert.equal(sanitized.includes("<iframe"), false);
  assert.equal(sanitized.includes("<script"), false);
  assert.equal(sanitized.includes("style="), false);
  assert.equal(sanitized.includes("class="), false);
  assert.equal(sanitized.includes("id="), false);

  // Plain-text extraction preserves inline word integrity and breaks across block boundaries.
  assert.equal(
    extractPlainTextFromHtml("<h2>The Nightingale</h2><p>It was <em>un</em>believable.</p>"),
    "The Nightingale It was unbelievable."
  );
});

test("buildReaderDocumentHtml renders rich semantic formatting and crisp theme-aware CSS across AMOLED/Light/Sepia", () => {
  const html = buildReaderDocumentHtml({
    title: "Rich Editorial Test",
    domain: "deadline.com",
    wordCount: 600,
    blocks: [
      { type: "heading", level: 2, text: "The Nightingale (March 19)", blockKey: "h-2", legacyKey: "h2" },
      { type: "heading", level: 3, text: "Cast & Crew", blockKey: "h-3", legacyKey: "h3" },
      { type: "heading", level: 4, text: "Production Notes", blockKey: "h-4", legacyKey: "h4" },
      {
        type: "image",
        src: "https://cdn.example.com/still.jpg",
        alt: "Still",
        caption: "Image Credit: Sony Pictures",
        captionHtml: "Image Credit: <em>Sony Pictures</em>",
        blockKey: "img-0",
      },
      {
        type: "paragraph",
        text: "Question: How did it happen? Read more here.",
        html: '<strong><em>Question:</em></strong> How did it happen? <a href="https://deadline.com/story" data-external="1">Read more here.</a><script>evil()</script>',
        blockKey: "p-0",
        legacyKey: "p0",
      },
      {
        type: "quote",
        text: "A great quote with emphasis.",
        html: "A great quote with <strong>emphasis</strong>.",
        blockKey: "q-0",
        legacyKey: "q0",
      },
      {
        type: "list",
        ordered: false,
        text: "Alpha\nBeta",
        items: [
          { text: "Alpha", html: "<strong>Alpha</strong> item" },
          { text: "Beta" },
        ],
        blockKey: "ul-0",
        legacyKey: "ul0",
      },
      {
        type: "code",
        text: "console.log('hi');",
        blockKey: "code-0",
        legacyKey: "code0",
      },
      { type: "hr", blockKey: "hr-0" },
    ],
    style: BASE_STYLE,
    highlights: [],
  });

  // Font synthesis + bold/italic/combo rules present
  assert.ok(html.includes("font-synthesis: weight style;"));
  assert.ok(html.includes("strong, b {"));
  assert.ok(html.includes("em, i {"));
  assert.ok(html.includes("strong em, em strong"));

  // Theme-aware readable link accent on AMOLED (never jarring #0000EE)
  const amoledTokens = getReaderWebViewThemeTokens("black");
  assert.equal(amoledTokens.link.toLowerCase(), "#9cc5f0");
  assert.ok(html.includes("--link-color: #9CC5F0;"));
  assert.ok(html.includes("text-decoration-thickness: 1px;"));
  assert.ok(html.includes("text-underline-offset: 2px;"));

  // Semantic tags preserved and defense-in-depth script stripped
  assert.ok(html.includes('<h2 class="pc-block pc-heading pc-h2"'));
  assert.ok(html.includes('<h3 class="pc-block pc-heading pc-h3"'));
  assert.ok(html.includes('<h4 class="pc-block pc-heading pc-h4"'));
  assert.ok(html.includes('<figcaption class="pc-caption">Image Credit: <em>Sony Pictures</em></figcaption>'));
  assert.ok(html.includes("<strong><em>Question:</em></strong>"));
  assert.ok(html.includes('<a href="https://deadline.com/story" data-external="1">Read more here.</a>'));
  assert.ok(html.includes('<blockquote class="pc-block pc-quote"'));
  assert.ok(html.includes('<ul class="pc-block pc-list pc-ul"'));
  assert.ok(html.includes("<li><strong>Alpha</strong> item</li>"));
  assert.ok(html.includes('<pre class="pc-block pc-pre"'));
  assert.ok(html.includes('<hr class="pc-hr"'));
  assert.equal(html.includes("<script>evil()</script>"), false);
  assert.ok(html.includes("border-left: 3px solid var(--quote-border);"));
  assert.ok(html.includes("font-size: 0.85em;"));
});

test("buildReaderDocumentHtml does not promote raw wire-service alt strings into visible figcaption", () => {
  const html = buildReaderDocumentHtml({
    title: "Clean Caption Test",
    domain: "variety.com",
    wordCount: 300,
    blocks: [
      {
        type: "image",
        src: "https://variety.com/photo.jpg",
        alt: "LOS ANGELES, CALIFORNIA - Actor attends the premiere (Photo by Wire Service / Getty Images)",
        blockKey: "img-wire",
      },
      {
        type: "image",
        src: "https://variety.com/still.jpg",
        alt: "A long descriptive alt text string exceeding ninety characters that describes the entire scene in raw wire format for screen readers only",
        blockKey: "img-long-alt",
      },
      {
        type: "image",
        src: "https://variety.com/hero.jpg",
        alt: "Raw wire credit / Getty Images",
        caption: "Editorial caption",
        blockKey: "img-cap",
      },
    ],
    style: BASE_STYLE,
    highlights: [],
  });
  assert.equal(html.includes('<figcaption class="pc-caption">LOS ANGELES'), false);
  assert.equal(html.includes('<figcaption class="pc-caption">A long descriptive'), false);
  assert.ok(html.includes('<figcaption class="pc-caption">Editorial caption</figcaption>'));
});

test("stripGalleryThumbnailStrips removes carousel thumbnail nav containers while keeping main gallery slides", () => {
  const html =
    '<div class="article-gallery">' +
    '<div class="swiper-wrapper">' +
    '<figure><img src="https://cdn.example.com/photo-1.jpg?w=1200" alt="Slide 1" /><figcaption>Photo: Jane Doe</figcaption></figure>' +
    '<figure><img src="https://cdn.example.com/photo-2.jpg?w=1200" alt="Slide 2" /></figure>' +
    '</div>' +
    '<div class="gallery-thumbs"><img src="https://cdn.example.com/photo-1.jpg?w=300" /><img src="https://cdn.example.com/photo-2.jpg?w=300" /></div>' +
    '<ul class="slick-dots"><li><button>1</button></li><li><button>2</button></li></ul>' +
    '<nav class="thumbnail-strip"><img src="https://cdn.example.com/photo-1.jpg?w=150" /></nav>' +
    '</div>';

  const stripped = stripGalleryThumbnailStrips(html);
  assert.ok(stripped.includes("https://cdn.example.com/photo-1.jpg?w=1200"));
  assert.ok(stripped.includes("https://cdn.example.com/photo-2.jpg?w=1200"));
  assert.ok(stripped.includes("<figcaption>Photo: Jane Doe</figcaption>"));
  assert.equal(stripped.includes("gallery-thumbs"), false);
  assert.equal(stripped.includes("?w=300"), false);
  assert.equal(stripped.includes("?w=150"), false);
  assert.equal(stripped.includes("slick-dots"), false);
  assert.equal(stripped.includes("thumbnail-strip"), false);
});

test("deduplicateImageBlocks collapses resized gallery thumbnails to highest-res while keeping distinct photos", () => {
  assert.equal(
    getCanonicalImageKey("https://static0.polygonimages.com/wp-content/uploads/2026/04/scene.jpg?q=49&fit=crop&w=300&h=200"),
    getCanonicalImageKey("https://static0.polygonimages.com/wp-content/uploads/2026/04/scene.jpg?q=70&fit=crop&w=1200&h=800")
  );
  assert.equal(
    getCanonicalImageKey("https://cdn.example.com/wp-content/uploads/2026/04/still-300x200.jpg"),
    getCanonicalImageKey("https://cdn.example.com/wp-content/uploads/2026/04/still-1200x800.jpg")
  );
  assert.equal(
    getCanonicalImageKey("https://cdn.example.com/resize/300x200/2026/frame.jpg"),
    getCanonicalImageKey("https://cdn.example.com/resize/1200x800/2026/frame.jpg")
  );
  assert.ok(
    estimateImageResolution("https://cdn.example.com/still.jpg?w=1200") >
      estimateImageResolution("https://cdn.example.com/still.jpg?w=300")
  );
  assert.ok(
    estimateImageResolution("https://cdn.example.com/still.jpg") >
      estimateImageResolution("https://cdn.example.com/still-300x200.jpg")
  );

  const blocks = [
    { type: "paragraph", text: "Opening paragraph." },
    {
      type: "image",
      src: "https://cdn.example.com/photo-a.jpg?w=300&h=200",
      alt: "scene a",
      caption: "Image: Polygon",
    },
    {
      type: "image",
      src: "https://cdn.example.com/photo-a.jpg?w=1200&h=800",
      alt: "scene a",
    },
    {
      type: "image",
      src: "https://cdn.example.com/photo-b-300x200.jpg",
      alt: "scene b",
    },
    {
      type: "image",
      src: "https://cdn.example.com/photo-b-1400x933.jpg",
      alt: "scene b",
      caption: "Image: Warner Bros.",
    },
    {
      type: "image",
      src: "https://cdn.example.com/resize/300x200/2026/photo-c.jpg",
      alt: "scene c",
    },
    {
      type: "image",
      src: "https://cdn.example.com/resize/1600x1000/2026/photo-c.jpg",
      alt: "scene c",
    },
  ];

  const deduped = deduplicateImageBlocks(blocks);
  assert.equal(deduped.length, 4);
  assert.equal(deduped[0].type, "paragraph");
  assert.equal(deduped[1].src, "https://cdn.example.com/photo-a.jpg?w=1200&h=800");
  assert.equal(deduped[1].caption, "Image: Polygon");
  assert.equal(deduped[2].src, "https://cdn.example.com/photo-b-1400x933.jpg");
  assert.equal(deduped[2].caption, "Image: Warner Bros.");
  assert.equal(deduped[3].src, "https://cdn.example.com/resize/1600x1000/2026/photo-c.jpg");
});

test("buildReaderDocumentHtml suppresses raw lowercase SEO alt strings while keeping genuine editorial figcaption", () => {
  assert.equal(isLowSignalSeoAltText("the prestige hugh jackman backstage"), true);
  assert.equal(isLowSignalSeoAltText("the prestige hugh jackman seated"), true);
  assert.equal(isLowSignalSeoAltText("the-prestige-hugh-jackman"), true);
  assert.equal(isLowSignalSeoAltText("IMG_4821.jpg"), true);
  assert.equal(isLowSignalSeoAltText("photo"), true);
  assert.equal(isLowSignalSeoAltText("Hugh Jackman and Christian Bale in The Prestige."), false);

  const html = buildReaderDocumentHtml({
    title: "SEO Alt Cleanup Test",
    domain: "polygon.com",
    wordCount: 400,
    blocks: [
      {
        type: "image",
        src: "https://static0.polygonimages.com/prestige-1.jpg",
        alt: "the prestige hugh jackman backstage",
        blockKey: "img-seo-1",
      },
      {
        type: "image",
        src: "https://static0.polygonimages.com/prestige-2.jpg",
        alt: "the prestige hugh jackman seated",
        blockKey: "img-seo-2",
      },
      {
        type: "image",
        src: "https://static0.polygonimages.com/prestige-3.jpg",
        alt: "the prestige backstage alt",
        caption: "Image: Buena Vista Pictures",
        blockKey: "img-cap-3",
      },
    ],
    style: BASE_STYLE,
    highlights: [],
  });

  // Alt attributes remain on <img> for accessibility
  assert.ok(html.includes('alt="the prestige hugh jackman backstage"'));
  assert.ok(html.includes('alt="the prestige hugh jackman seated"'));
  // Junk lowercase SEO alt strings must NOT become visible <figcaption> elements
  assert.equal(html.includes('<figcaption class="pc-caption">the prestige hugh jackman backstage</figcaption>'), false);
  assert.equal(html.includes('<figcaption class="pc-caption">the prestige hugh jackman seated</figcaption>'), false);
  // Real editorial <figcaption> stays intact
  assert.ok(html.includes('<figcaption class="pc-caption">Image: Buena Vista Pictures</figcaption>'));

  // Verify gallery DOM grouping pass, CSS tokens, gesture isolation, and TTS exclusion are present
  assert.ok(html.includes("groupConsecutiveImageGalleries(bodyRoot);"));
  assert.ok(html.includes(".pc-gallery-stage"));
  assert.ok(html.includes("aspect-ratio: 16 / 10;"));
  assert.ok(html.includes("max-height: 44vh;"));
  assert.ok(html.includes(".pc-gallery-counter"));
  assert.ok(html.includes(".pc-gallery-prev"));
  assert.ok(html.includes(".pc-gallery-next"));
  assert.ok(html.includes(".pc-gallery-thumbs"));
  assert.ok(html.includes(".pc-gallery-dots"));
  assert.ok(html.includes(".pc-note, .pc-caption, .pc-figure, .pc-gallery"));
  assert.ok(html.includes("--gallery-bg: rgba(255, 255, 255, 0.05);"));

  // Light theme uses dark-tinted neutral backdrop
  const lightHtml = buildReaderDocumentHtml({
    title: "Light Gallery",
    domain: "polygon.com",
    wordCount: 200,
    blocks: [],
    style: { ...BASE_STYLE, background: "white" },
    highlights: [],
  });
  assert.ok(lightHtml.includes("--gallery-bg: rgba(0, 0, 0, 0.06);"));

  // Inline script must compile cleanly with zero syntax errors
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  assert.doesNotThrow(() => new Function(scriptMatch[1]));
});

test("CodeRabbit fixes: list pagination, gallery removal persistence, image URL keys, Cloudflare scoring, and nested spans", () => {
  // 1. Ordered list carries pc-block class and pagination logic preserves <ol start>
  const listHtml = buildReaderDocumentHtml({
    title: "List Pagination",
    domain: "example.com",
    wordCount: 300,
    blocks: [
      {
        type: "list",
        ordered: true,
        text: "First\nSecond\nThird",
        items: [{ text: "First" }, { text: "Second" }, { text: "Third" }],
        blockKey: "ol-0",
        legacyKey: "ol0",
      },
    ],
    style: { ...BASE_STYLE, paginate: true },
    highlights: [],
  });
  assert.ok(listHtml.includes('<ol class="pc-block pc-list pc-ol"'));
  assert.ok(listHtml.includes("clone.setAttribute('start', String(baseStart + skipped));"));
  assert.ok(listHtml.includes("sourceBodyHtml = srcTmp.innerHTML;"));

  // Inline script still compiles cleanly with zero syntax errors
  const scriptMatch = listHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  assert.doesNotThrow(() => new Function(scriptMatch[1]));

  // 2. Canonical image key preserves pathname case and encodes retained query params
  assert.notEqual(
    getCanonicalImageKey("https://CDN.Example.com/Images/Hero.jpg"),
    getCanonicalImageKey("https://cdn.example.com/images/hero.jpg")
  );
  assert.equal(
    getCanonicalImageKey("https://CDN.Example.com/Images/Hero.jpg?w=400"),
    "cdn.example.com/Images/Hero.jpg"
  );
  assert.notEqual(
    getCanonicalImageKey("https://cdn.example.com/img.jpg?a=1&b=2"),
    getCanonicalImageKey("https://cdn.example.com/img.jpg?a=1%26b%3D2")
  );

  // 3. Cloudflare /cdn-cgi/image/ resize options score by width*dpr
  assert.equal(
    estimateImageResolution("https://example.com/cdn-cgi/image/width=600,dpr=2,format=auto/photo.jpg"),
    1200
  );
  assert.equal(
    estimateImageResolution("https://example.com/cdn-cgi/image/w=400/photo.jpg"),
    400
  );
  assert.equal(estimateImageResolution("https://example.com/photo.jpg"), 5000);

  // 4. Nested plain <span> does not prematurely close an ancestor emphasized <span>
  assert.equal(
    sanitizeInlineSemanticHtml(
      '<span style="font-weight:bold">start <span>mid</span> end</span>'
    ),
    "<strong>start mid end</strong>"
  );
  assert.equal(
    sanitizeSemanticHtml(
      '<p><span style="font-style:italic">a <span>b</span> c</span></p>'
    ),
    "<p><em>a b c</em></p>"
  );
});
