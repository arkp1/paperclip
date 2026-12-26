import { READABILITY_SOURCE } from "@/features/reader/utils/readabilitySource";

export const CLEAN_CHROME_MOBILE_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const MAX_POST_HTML_CHARS = 350_000;
const MAX_POST_TEXT_CHARS = 200_000;

export type WebViewExtractionPayload = {
  ok: boolean;
  title: string | null;
  byline: string | null;
  content: string | null;
  textContent: string | null;
  excerpt: string | null;
  leadImage: string | null;
  leadMediaType?: "image" | "video";
  wordCount: number;
  url: string;
  reason?: string;
};

type ExtractionScriptOptions = {
  pollForHydration: boolean;
  maxWaitMs?: number;
  pollIntervalMs?: number;
  minWords?: number;
};

/**
 * Builds a lightweight extraction script using locally bundled
 * @mozilla/readability (no CDN). Targets semantic article subtrees directly
 * instead of calling document.cloneNode(true) on huge pages like NY Times,
 * strips overlays/scripts/iframes, and caps bridge payload size at ~350KB.
 */
export function buildExtractionScript(options: ExtractionScriptOptions): string {
  const maxWaitMs = options.maxWaitMs ?? 3500;
  const pollIntervalMs = options.pollIntervalMs ?? 350;
  const minWords = options.minWords ?? 120;
  const poll = options.pollForHydration ? "true" : "false";

  return `(function () {
  var RUN_KEY = "__paperclipExtractRunning";
  if (window[RUN_KEY]) return true;
  window[RUN_KEY] = true;

  var MAX_HTML = ${MAX_POST_HTML_CHARS};
  var MAX_TEXT = ${MAX_POST_TEXT_CHARS};

  function post(payload) {
    window[RUN_KEY] = false;
    try {
      if (payload && typeof payload.content === "string" && payload.content.length > MAX_HTML) {
        payload.content = payload.content.slice(0, MAX_HTML);
      }
      if (payload && typeof payload.textContent === "string" && payload.textContent.length > MAX_TEXT) {
        payload.textContent = payload.textContent.slice(0, MAX_TEXT);
      }
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function") {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    } catch (e) {}
  }

  function loadReadability() {
    if (window.__PaperclipReadability) return window.__PaperclipReadability;
    try {
      var module = { exports: {} };
      var exports = module.exports;
      ${READABILITY_SOURCE}
      window.__PaperclipReadability =
        (module && typeof module.exports === "function" ? module.exports : null) ||
        (typeof Readability === "function" ? Readability : null);
      return window.__PaperclipReadability;
    } catch (e) {
      return null;
    }
  }

  function countWords(str) {
    if (!str) return 0;
    var trimmed = String(str).replace(/\\s+/g, " ").trim();
    return trimmed ? trimmed.split(" ").length : 0;
  }

  function decodeEntities(str) {
    if (!str) return "";
    var el = document.createElement("textarea");
    el.innerHTML = String(str);
    return el.value;
  }

  function cleanPunctuation(str) {
    if (!str) return "";
    return String(str)
      .replace(/\\s+/g, " ")
      .replace(/\\s+([,.;:!?])/g, "$1")
      .replace(/\\(\\s+/g, "(")
      .replace(/\\s+\\)/g, ")")
      .trim();
  }

  function hasProtectedMedia(el) {
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toLowerCase();
    if (tag === "figure" || tag === "img" || tag === "picture" || tag === "video") {
      return true;
    }
    return Boolean(el.querySelector && el.querySelector("img, figure, picture, video"));
  }

  function stripNoiseNodes(root) {
    if (!root || !root.querySelectorAll) return;
    var hardSelectors = [
      "script",
      "style",
      "iframe",
      "object",
      "embed",
      "noscript",
      "form",
      "button",
      "svg",
      "canvas",
      "input",
      "textarea",
      "select",
      '[role="dialog"]',
      '[aria-modal="true"]',
      "#gateway-content",
      '[data-testid*="gateway"]',
      '[data-testid*="modal"]',
      '[data-testid*="paywall"]',
      ".tp-modal",
      ".tp-backdrop",
      ".tp-active",
      ".piano-offer",
      '[id*="paywall"]',
      '[class*="paywall-modal"]',
      '[class*="modal-backdrop"]',
      '[class*="overlay-backdrop"]',
      ".fc-consent-root",
      "#onetrust-consent-sdk",
    ];
    for (var s = 0; s < hardSelectors.length; s++) {
      try {
        var matched = root.querySelectorAll(hardSelectors[s]);
        for (var i = 0; i < matched.length; i++) {
          if (matched[i].parentNode) matched[i].parentNode.removeChild(matched[i]);
        }
      } catch (e) {}
    }

    var hiddenSelectors = [
      ".visually-hidden",
      ".sr-only",
      ".u-hidden-visually",
      ".offscreen",
      '[aria-hidden="true"]',
      "[hidden]",
    ];
    for (var h = 0; h < hiddenSelectors.length; h++) {
      try {
        var hiddenMatched = root.querySelectorAll(hiddenSelectors[h]);
        for (var j = 0; j < hiddenMatched.length; j++) {
          var node = hiddenMatched[j];
          if (node.parentNode && !hasProtectedMedia(node)) {
            node.parentNode.removeChild(node);
          }
        }
      } catch (e) {}
    }

    try {
      var allNodes = root.querySelectorAll("*");
      for (var k = allNodes.length - 1; k >= 0; k--) {
        var el = allNodes[k];
        if (!el.parentNode || hasProtectedMedia(el)) continue;
        var cls = (el.getAttribute("class") || "").toLowerCase();
        var isHiddenClass =
          cls &&
          /(?:^|\\s)(?:[^\\s]*[-_])?(?:visually[-_]?hidden|sr[-_]only)(?=\\s|$)/i.test(cls);
        var styleAttr = (el.getAttribute("style") || "").toLowerCase();
        var isInlineHidden =
          (styleAttr &&
            (/(?:^|;)\\s*display\\s*:\\s*none\\s*(?:!important)?\\s*(?:;|$)/.test(styleAttr) ||
              /(?:^|;)\\s*visibility\\s*:\\s*hidden\\s*(?:!important)?\\s*(?:;|$)/.test(styleAttr))) ||
          (el.style && (el.style.display === "none" || el.style.visibility === "hidden"));
        if (isHiddenClass || isInlineHidden) {
          el.parentNode.removeChild(el);
        }
      }
    } catch (e) {}
  }

  function sanitizeHtml(rawHtml) {
    if (!rawHtml) return "";
    var container = document.createElement("div");
    container.innerHTML = rawHtml.slice(0, MAX_HTML + 50000);
    stripNoiseNodes(container);
    var all = container.querySelectorAll("*");
    for (var j = 0; j < all.length; j++) {
      var node = all[j];
      var attrs = node.attributes;
      for (var k = attrs.length - 1; k >= 0; k--) {
        var name = attrs[k].name.toLowerCase();
        var value = attrs[k].value || "";
        if (name.indexOf("on") === 0) {
          node.removeAttribute(attrs[k].name);
        } else if ((name === "href" || name === "src") && /^\\s*javascript:/i.test(value)) {
          node.removeAttribute(attrs[k].name);
        }
      }
    }
    return container.innerHTML;
  }

  function readMeta(selectorList) {
    for (var i = 0; i < selectorList.length; i++) {
      var el = document.querySelector(selectorList[i]);
      if (el) {
        var c = el.getAttribute("content");
        if (c && c.trim()) return c.trim();
      }
    }
    return null;
  }

  function extractJsonLd() {
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    var bestText = "";
    var bestTitle = null;
    var bestImage = null;

    function pickImage(val) {
      if (!val) return null;
      if (typeof val === "string") return val;
      if (Array.isArray(val)) {
        for (var i = 0; i < val.length; i++) {
          var found = pickImage(val[i]);
          if (found) return found;
        }
        return null;
      }
      if (typeof val === "object" && typeof val.url === "string") return val.url;
      return null;
    }

    function walk(node) {
      if (!node) return;
      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) walk(node[i]);
        return;
      }
      if (typeof node !== "object") return;
      if (Array.isArray(node["@graph"])) walk(node["@graph"]);
      if (typeof node.articleBody === "string") {
        var decoded = decodeEntities(node.articleBody).trim();
        if (countWords(decoded) > countWords(bestText)) {
          bestText = decoded;
          bestTitle = typeof node.headline === "string" ? decodeEntities(node.headline).trim() : bestTitle;
          bestImage = pickImage(node.image) || bestImage;
        }
      }
    }

    for (var i = 0; i < scripts.length; i++) {
      try {
        var raw = scripts[i].textContent || "";
        if (!raw.trim()) continue;
        walk(JSON.parse(raw));
      } catch (e) {}
    }

    if (!bestText) return null;
    var paragraphs = bestText
      .split(/\\n\\s*\\n|\\r\\n\\s*\\r\\n/)
      .map(function (p) { return p.replace(/\\s+/g, " ").trim(); })
      .filter(Boolean);
    if (paragraphs.length === 1 && bestText.length > 600) {
      var singleLines = bestText
        .split(/\\n+/)
        .map(function (p) { return p.replace(/\\s+/g, " ").trim(); })
        .filter(Boolean);
      if (singleLines.length > 1) paragraphs = singleLines;
    }
    var html = paragraphs
      .map(function (p) {
        var d = document.createElement("p");
        d.textContent = p;
        return d.outerHTML;
      })
      .join("\\n");
    return {
      title: bestTitle,
      content: html,
      textContent: paragraphs.join("\\n\\n"),
      leadImage: bestImage,
      wordCount: countWords(bestText),
    };
  }

  function extractFromSubtree(subtree) {
    if (!subtree) return null;
    var clone = subtree.cloneNode(true);
    stripNoiseNodes(clone);
    var nodes = clone.querySelectorAll("h1, h2, h3, h4, p, blockquote, figure, img, video");
    var parts = [];
    var textParts = [];
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      if (
        el.parentElement &&
        el.parentElement.closest &&
        el.parentElement.closest("blockquote")
      ) {
        continue;
      }
      var tag = el.tagName.toLowerCase();
      if (tag === "video") {
        if (el.parentElement && el.parentElement.closest && el.parentElement.closest("figure")) {
          continue;
        }
        var vSource = el.querySelector && el.querySelector("source");
        var vSrc = el.getAttribute("src") || el.getAttribute("data-src") || (vSource && (vSource.getAttribute("src") || vSource.getAttribute("data-src")));
        if (vSrc) parts.push(el.outerHTML);
      } else if (tag === "img") {
        if (el.parentElement && el.parentElement.closest && el.parentElement.closest("figure")) {
          continue;
        }
        var src = el.getAttribute("src") || el.getAttribute("data-src");
        if (src) parts.push(el.outerHTML);
      } else if (tag === "figure") {
        var figVid = el.querySelector("video");
        if (figVid) {
          parts.push(figVid.outerHTML);
        } else {
          var figImg = el.querySelector("img");
          if (figImg) parts.push(figImg.outerHTML);
        }
      } else {
        var t = cleanPunctuation(el.textContent || "");
        if (t && (tag.indexOf("h") === 0 || t.length >= 30)) {
          parts.push(el.outerHTML);
          textParts.push(t);
        }
      }
    }
    var joinedText = textParts.join("\\n\\n");
    var wc = countWords(joinedText);
    if (wc === 0) return null;
    return {
      content: sanitizeHtml(parts.join("\\n")),
      textContent: joinedText,
      wordCount: wc,
      clone: clone,
    };
  }

  function pickBestSubtree() {
    var selectors = [
      'section[name="articleBody"]',
      '[itemprop="articleBody"]',
      "article",
      '[role="main"]',
      "main",
    ];
    var best = null;
    var bestWords = 0;
    for (var s = 0; s < selectors.length; s++) {
      var list = document.querySelectorAll(selectors[s]);
      for (var i = 0; i < list.length && i < 6; i++) {
        var el = list[i];
        var w = countWords(el.innerText || el.textContent || "");
        if (w > bestWords) {
          bestWords = w;
          best = el;
        }
      }
      // Prefer exact articleBody containers once they have substantial text.
      if (s <= 1 && best && bestWords >= ${minWords}) {
        return best;
      }
    }
    return best;
  }

  function measureArticleWords() {
    var el =
      document.querySelector('section[name="articleBody"]') ||
      document.querySelector('[itemprop="articleBody"]') ||
      document.querySelector("article") ||
      document.querySelector('[role="main"]') ||
      document.querySelector("main") ||
      document.body;
    return countWords(el ? el.innerText || el.textContent : "");
  }

  function runExtraction() {
    try {
      var leadMedia = null;
      var leadCandidates = [
        { selector: 'meta[property="og:video:secure_url"]', type: "video" },
        { selector: 'meta[property="og:video"]', type: "video" },
        { selector: 'meta[name="twitter:player:stream"]', type: "video" },
        { selector: 'meta[property="og:image"]', type: "image" },
        { selector: 'meta[property="og:image:secure_url"]', type: "image" },
        { selector: 'meta[name="twitter:image"]', type: "image" },
      ];
      for (var lc = 0; lc < leadCandidates.length; lc++) {
        var metaEl = document.querySelector(leadCandidates[lc].selector);
        var metaContent = metaEl ? metaEl.getAttribute("content") : null;
        if (metaContent && metaContent.trim()) {
          leadMedia = { url: metaContent.trim(), mediaType: leadCandidates[lc].type };
          break;
        }
      }
      if (!leadMedia) {
        var heroVideo = document.querySelector("article video, main video, header video");
        if (heroVideo) {
          var hvSource = heroVideo.querySelector && heroVideo.querySelector("source");
          var hvSrc =
            heroVideo.getAttribute("src") ||
            heroVideo.getAttribute("data-src") ||
            (hvSource && (hvSource.getAttribute("src") || hvSource.getAttribute("data-src"))) ||
            null;
          if (hvSrc) {
            leadMedia = { url: hvSrc, mediaType: "video" };
          } else {
            var hvPoster = heroVideo.getAttribute("poster");
            if (hvPoster) {
              leadMedia = { url: hvPoster, mediaType: "image" };
            }
          }
        }
      }
      var leadImage = leadMedia ? leadMedia.url : null;
      var leadMediaType = leadMedia ? leadMedia.mediaType : undefined;
      var metaTitle = readMeta([
        'meta[property="og:title"]',
        'meta[name="twitter:title"]',
      ]);
      var fallbackTitle = metaTitle || (document.title ? document.title.trim() : null);

      var best = null;

      // 1. Targeted semantic subtree only (never clone the full document on huge sites).
      var subtree = pickBestSubtree();
      if (subtree) {
        var subtreeResult = extractFromSubtree(subtree);
        if (subtreeResult) {
          // Run Readability on a tiny synthetic document wrapping ONLY the subtree.
          var ReadabilityCtor = loadReadability();
          if (ReadabilityCtor && document.implementation && document.implementation.createHTMLDocument) {
            try {
              var miniDoc = document.implementation.createHTMLDocument(fallbackTitle || "");
              var imported = miniDoc.importNode(subtreeResult.clone, true);
              miniDoc.body.appendChild(imported);
              var parsed = new ReadabilityCtor(miniDoc).parse();
              if (parsed && parsed.content) {
                var rWords = countWords(parsed.textContent || "");
                if (rWords >= subtreeResult.wordCount * 0.7) {
                  best = {
                    title: parsed.title || fallbackTitle,
                    byline: parsed.byline || null,
                    content: sanitizeHtml(parsed.content),
                    textContent: parsed.textContent || "",
                    excerpt: parsed.excerpt || null,
                    leadImage: leadImage,
                    wordCount: rWords,
                  };
                }
              }
            } catch (e) {}
          }
          if (!best || subtreeResult.wordCount > best.wordCount) {
            best = {
              title: fallbackTitle,
              byline: best ? best.byline : null,
              content: subtreeResult.content,
              textContent: subtreeResult.textContent,
              excerpt: subtreeResult.textContent.slice(0, 220),
              leadImage: leadImage,
              wordCount: subtreeResult.wordCount,
            };
          }
        }
      }

      // 2. JSON-LD articleBody fallback.
      if (!best || best.wordCount < ${minWords}) {
        var jsonLd = extractJsonLd();
        if (jsonLd && (!best || jsonLd.wordCount > best.wordCount)) {
          best = {
            title: jsonLd.title || (best ? best.title : fallbackTitle),
            byline: best ? best.byline : null,
            content: sanitizeHtml(jsonLd.content),
            textContent: jsonLd.textContent,
            excerpt: jsonLd.textContent.slice(0, 220),
            leadImage: leadImage || jsonLd.leadImage || null,
            wordCount: jsonLd.wordCount,
          };
        }
      }

      if (!best || best.wordCount < 40) {
        post({
          ok: false,
          title: fallbackTitle,
          byline: null,
          content: null,
          textContent: null,
          excerpt: null,
          leadImage: leadImage,
          leadMediaType: leadMediaType,
          wordCount: best ? best.wordCount : 0,
          url: location.href,
          reason: "insufficient_text",
        });
        return;
      }

      post({
        ok: true,
        title: best.title || fallbackTitle,
        byline: best.byline || null,
        content: best.content,
        textContent: (best.textContent || "")
          .split(/\\n\\s*\\n/)
          .map(function (p) { return cleanPunctuation(p); })
          .filter(Boolean)
          .join("\\n\\n"),
        excerpt: best.excerpt ? cleanPunctuation(best.excerpt) : null,
        leadImage: best.leadImage || null,
        leadMediaType: leadMediaType || undefined,
        wordCount: best.wordCount,
        url: location.href,
      });
    } catch (e) {
      post({
        ok: false,
        title: null,
        byline: null,
        content: null,
        textContent: null,
        excerpt: null,
        leadImage: null,
        wordCount: 0,
        url: location.href,
        reason: String(e && e.message ? e.message : e),
      });
    }
  }

  if (!${poll}) {
    runExtraction();
    return true;
  }

  var start = Date.now();
  var lastWords = -1;
  var stableTicks = 0;

  function tick() {
    var words = measureArticleWords();
    if (words > 0 && words === lastWords) {
      stableTicks += 1;
    } else {
      stableTicks = 0;
    }
    lastWords = words;

    var elapsed = Date.now() - start;
    if ((words >= ${minWords} && stableTicks >= 2) || elapsed >= ${maxWaitMs}) {
      runExtraction();
      return;
    }
    setTimeout(tick, ${pollIntervalMs});
  }

  tick();
  return true;
})(); true;`;
}
