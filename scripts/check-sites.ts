// @ts-nocheck
/**
 * Opt-in live smoke-test CLI for Paperclip's real `classifyLink` and
 * `articleService.loadArticle` extraction pipeline.
 *
 * Run via:
 *   npm run check:sites
 *   npm run check:sites -- --category news
 *   npm run check:sites -- --url https://www.nytimes.com/...
 *   npm run check:sites -- --url https://example.com/... --save-fixture tmp/fail.html
 *
 * Zero extra dependencies: uses Node 22 native TypeScript execution plus
 * `node:module` `registerHooks` to alias `@/` and stub only Expo/SQLite
 * persistence imports while executing the real fetch, redirect validation,
 * extraction, and classification modules directly.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const SRC_ROOT = path.join(REPO_ROOT, "src");
const MATRIX_PATH = path.join(SCRIPT_DIR, "site-matrix.json");

const CONCURRENCY = 4;
const PER_URL_TIMEOUT_MS = 12_000;

// --- Per-request telemetry + in-memory repository state ---
const requestStore = new AsyncLocalStorage();
const bookmarkStore = new Map();
const savedArticleStore = new Map();

const state = {
  requestStore,
  bookmarkStore,
  savedArticleStore,
};
globalThis.__PAPERCLIP_CHECK_SITES__ = state;

const SHIM_PREFIX = "paperclip-shim:";

const SHIM_MODULES = {
  "expo/fetch": `
    export async function fetch(url, init = {}) {
      const ctx = globalThis.__PAPERCLIP_CHECK_SITES__.requestStore.getStore();
      const timeoutController = ctx?.controller;
      let signal = init.signal;
      if (timeoutController && signal) {
        signal = AbortSignal.any([signal, timeoutController.signal]);
      } else if (timeoutController) {
        signal = timeoutController.signal;
      }
      const response = await globalThis.fetch(url, { ...init, signal });
      if (ctx) {
        if (response.status >= 300 && response.status < 400) {
          ctx.hops.push({ status: response.status, from: String(url), to: response.headers.get("location") });
        } else {
          ctx.httpStatus = response.status;
          ctx.finalUrl = String(url);
          ctx.contentType = response.headers.get("content-type") ?? "";
          const origText = response.text.bind(response);
          response.text = async () => {
            const text = await origText();
            ctx.rawHtml = text;
            return text;
          };
          const origArrayBuffer = response.arrayBuffer?.bind(response);
          if (origArrayBuffer) {
            response.arrayBuffer = async () => {
              const buf = await origArrayBuffer();
              try {
                ctx.rawHtml = new TextDecoder("utf-8", { fatal: false }).decode(buf);
              } catch {}
              return buf;
            };
          }
          const origGetReader = response.body?.getReader?.bind(response.body);
          if (origGetReader && response.body) {
            const chunks = [];
            response.body.getReader = () => {
              const reader = origGetReader();
              return {
                async read() {
                  const res = await reader.read();
                  if (res.value) chunks.push(res.value);
                  if (res.done) {
                    try {
                      const total = chunks.reduce((n, c) => n + c.byteLength, 0);
                      const merged = new Uint8Array(total);
                      let offset = 0;
                      for (const c of chunks) {
                        merged.set(c, offset);
                        offset += c.byteLength;
                      }
                      ctx.rawHtml = new TextDecoder("utf-8", { fatal: false }).decode(merged);
                    } catch {}
                  }
                  return res;
                },
                cancel: (...args) => reader.cancel(...args),
                releaseLock: () => reader.releaseLock(),
              };
            };
          }
        }
      }
      return response;
    }
  `,
  "@/core/database/database": `
    export async function getDatabase() {
      const store = globalThis.__PAPERCLIP_CHECK_SITES__.savedArticleStore;
      return {
        async getFirstAsync() { return null; },
        async runAsync(sql, bookmarkId, blocks, wordCount, fetchedAt) {
          if (typeof sql === "string" && sql.includes("INSERT INTO article_contents")) {
            store.set(bookmarkId, {
              blocks: JSON.parse(blocks),
              wordCount,
              fetchedAt,
            });
          }
        },
      };
    }
  `,
  "@/core/database/privacyWriteLock": `
    export async function withPrivacyWriteLock(fn) { return await fn(); }
  `,
  "@/core/database/privateVault": `
    export async function getVaultSetting() { return null; }
    export async function setVaultSetting() {}
  `,
  "@/core/database/privateVaultRepository": `
    export async function getBookmarkPrivacy() { return "public"; }
    export async function getVaultArticle() { return null; }
    export async function saveVaultArticle() {}
  `,
  "@/core/preferences/appSettingsRepository": `
    export async function getSetting() { return null; }
    export async function setSetting() {}
  `,
  "@/features/reader/services/annotationService": `
    export function contentAnnotationKey() { return "stub"; }
  `,
  "@/features/reader/utils/paginate": `
    export function stableBlockKey(identity, occurrence = 0) {
      return \`\${identity}#\${occurrence}\`;
    }
  `,
  "@/features/bookmarks/data/bookmarkRepository": `
    export async function getReadableBookmarkById(id) {
      return globalThis.__PAPERCLIP_CHECK_SITES__.bookmarkStore.get(id) ?? null;
    }
    export async function updateBookmarkMetadata(id, update) {
      const bm = globalThis.__PAPERCLIP_CHECK_SITES__.bookmarkStore.get(id);
      if (!bm) return;
      if (update.title) bm.title = update.title;
      if (update.description) bm.description = update.description;
      if (update.sourceName) bm.sourceName = update.sourceName;
      if (update.canonicalUrl) bm.canonicalUrl = update.canonicalUrl;
      if (update.previewStatus) bm.previewStatus = update.previewStatus;
      if (update.previewImagePath !== undefined) bm.previewImagePath = update.previewImagePath;
    }
  `,
  "@/features/bookmarks/services/bookmarkEvents": `
    export function emitBookmarkChanged() {}
  `,
  "@/core/files/previewFileStore": `
    export function beginArticleImagePublication() { return () => {}; }
    export async function cacheArticleImage() { return null; }
    export function resolvePreviewImageUri() { return null; }
  `,
};

function resolveTsFile(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.js`,
    `${basePath}.mjs`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (Object.hasOwn(SHIM_MODULES, specifier)) {
      return {
        url: `${SHIM_PREFIX}${encodeURIComponent(specifier)}`,
        shortCircuit: true,
      };
    }
    if (specifier.startsWith("@/")) {
      const mapped = path.join(SRC_ROOT, specifier.slice(2));
      const found = resolveTsFile(mapped);
      if (found) {
        return { url: found, shortCircuit: true };
      }
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file://") &&
      !path.extname(specifier)
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const found = resolveTsFile(path.resolve(parentDir, specifier));
      if (found) {
        return { url: found, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith(SHIM_PREFIX)) {
      const key = decodeURIComponent(url.slice(SHIM_PREFIX.length));
      return {
        format: "module",
        source: SHIM_MODULES[key],
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

// Now dynamically import Paperclip's ACTUAL modules after hooks are registered.
const { classifyLink } = await import("../src/shared/utils/linkClassifier.ts");
const { loadArticle, NeedsWebViewError } = await import(
  "../src/features/reader/services/articleService.ts"
);
const {
  extractNyTimesPreloadedBlocks,
  isBotChallengeHtml,
  isNyTimesHost,
} = await import("../src/features/reader/utils/cleanArticleHtml.ts");
const { isReadableArticleUrl } = await import(
  "../src/features/reader/utils/isReadableArticleUrl.ts"
);
const { runWithConcurrency } = await import(
  "../src/shared/utils/runWithConcurrency.ts"
);

// --- CLI arg parsing ---
function parseArgs(argv) {
  const args = {
    url: null,
    category: null,
    saveFixture: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--url" && argv[i + 1]) {
      args.url = argv[++i];
    } else if (token.startsWith("--url=")) {
      args.url = token.slice("--url=".length);
    } else if (token === "--category" && argv[i + 1]) {
      args.category = argv[++i];
    } else if (token.startsWith("--category=")) {
      args.category = token.slice("--category=".length);
    } else if (token === "--save-fixture" && argv[i + 1]) {
      args.saveFixture = argv[++i];
    } else if (token.startsWith("--save-fixture=")) {
      args.saveFixture = token.slice("--save-fixture=".length);
    } else if (token === "--help" || token === "-h") {
      console.log(`Usage: npm run check:sites -- [options]
  --url <single-url>        Inspect one ad-hoc URL in detail
  --category <name>         Run one bucket (news, blogs, edge, negative)
  --save-fixture <path>     Save raw HTML of failing URL(s) for offline tests`);
      process.exit(0);
    }
  }
  return args;
}

function extractPageTitle(html) {
  if (!html) return null;
  const og =
    html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<meta[^>]*name=["']twitter:title["'][^>]*content=["']([^"']+)["']/i)?.[1];
  const raw = og ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  if (!raw) return null;
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function detectMethod(ctx, article, error) {
  if (error) {
    if (error instanceof NeedsWebViewError || error?.name === "NeedsWebViewError") {
      if (ctx.rawHtml && isBotChallengeHtml(ctx.rawHtml)) {
        return "bot-challenge";
      }
      if (ctx.httpStatus === 401 || ctx.httpStatus === 403 || ctx.httpStatus === 429) {
        return `http-${ctx.httpStatus}`;
      }
      if (/insufficient article text/i.test(error.message)) {
        return "thin-html";
      }
      return "webview-needed";
    }
    if (/cannot be read in the app/i.test(error.message ?? "")) {
      return "url-guard";
    }
    if (/not an article page/i.test(error.message ?? "")) {
      return "non-html";
    }
    if (error.name === "AbortError") {
      return "timeout";
    }
    return "error";
  }
  if (!article) return "none";
  if (typeof article.extractionMethod === "string" && article.extractionMethod) {
    return article.extractionMethod;
  }
  return "html";
}

function firstTextSnippet(article, maxLen = 160) {
  if (!article?.blocks?.length) return "";
  const joined = article.blocks
    .filter((b) => b.type !== "image" && b.text)
    .map((b) => b.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return joined.length > maxLen ? `${joined.slice(0, maxLen)}…` : joined;
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function saveFixtureIfRequested(savePath, entry, rawHtml, isSingle) {
  if (!savePath || !rawHtml) return null;
  let target = path.resolve(REPO_ROOT, savePath);
  if (!isSingle && !savePath.endsWith(path.sep) && path.extname(savePath)) {
    const ext = path.extname(savePath);
    const stem = path.basename(savePath, ext);
    target = path.join(path.dirname(target), `${stem}-${slugify(entry.name)}${ext}`);
  } else if (!isSingle) {
    target = path.join(target, `${slugify(entry.name)}.html`);
  }
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, rawHtml, "utf8");
  return target;
}

async function checkEntry(entry, index) {
  const bookmarkId = `smoke-${index}-${slugify(entry.name || "url")}`;
  let domain = null;
  try {
    domain = new URL(entry.url).hostname.replace(/^www\./, "");
  } catch {}

  const bookmark = {
    id: bookmarkId,
    originalUrl: entry.url,
    canonicalUrl: null,
    title: entry.name || domain || entry.url,
    description: null,
    note: null,
    folderId: null,
    sourceName: domain,
    domain,
    previewStatus: "pending",
    previewImagePath: null,
    wordCount: null,
  };
  bookmarkStore.set(bookmarkId, bookmark);
  savedArticleStore.delete(bookmarkId);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PER_URL_TIMEOUT_MS);
  const ctx = {
    controller,
    httpStatus: null,
    finalUrl: entry.url,
    contentType: "",
    rawHtml: null,
    hops: [],
  };

  const startedAt = Date.now();
  let article = null;
  let error = null;

  try {
    article = await requestStore.run(ctx, async () => {
      try {
        return await loadArticle(bookmarkId, true);
      } finally {
        // Allow fire-and-forget backfillCanonicalUrl microtask to settle.
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    });
  } catch (err) {
    error = err;
  } finally {
    clearTimeout(timer);
  }

  const ms = Date.now() - startedAt;
  const wordCount = article?.wordCount ?? null;
  const finalBookmark = bookmarkStore.get(bookmarkId) ?? bookmark;
  const gotType = classifyLink({
    originalUrl: finalBookmark.originalUrl,
    canonicalUrl: finalBookmark.canonicalUrl,
    domain: finalBookmark.domain,
    wordCount,
    previewStatus: finalBookmark.previewStatus,
  });

  const isWebViewFallback =
    error instanceof NeedsWebViewError || error?.name === "NeedsWebViewError";
  const method = detectMethod(ctx, article, error);
  const minWords = entry.minWords ?? 150;

  let result = "PASS";
  let reason = "";

  if (entry.expectType === "article") {
    if (isWebViewFallback) {
      result = "WEBVIEW_FALLBACK";
      reason = `${error.message}${ctx.httpStatus ? ` (HTTP ${ctx.httpStatus})` : ""}`;
    } else if (error) {
      result = "FAIL";
      reason = error.message ?? String(error);
    } else if (gotType !== "article") {
      result = "FAIL";
      reason = `expected article, got ${gotType}`;
    } else if ((wordCount ?? 0) < minWords) {
      result = "FAIL";
      reason = `low word count (${wordCount ?? 0} < ${minWords})`;
    }
  } else if (entry.expectType === "non-article") {
    if (gotType === "article") {
      result = "FAIL";
      reason = `false positive: classified as article (words=${wordCount ?? 0})`;
    } else if (error) {
      const message = error.message ?? String(error);
      if (
        /cannot be read in the app/i.test(message) ||
        /not an article page/i.test(message)
      ) {
        result = "PASS";
      } else if (isWebViewFallback) {
        result = "WEBVIEW_FALLBACK";
        reason = `${message}${ctx.httpStatus ? ` (HTTP ${ctx.httpStatus})` : ""}`;
      } else {
        result = "UNAVAILABLE";
        reason = `${message}${ctx.httpStatus ? ` (HTTP ${ctx.httpStatus})` : ""}`;
      }
    } else {
      result = "PASS";
    }
  }

  const title = extractPageTitle(ctx.rawHtml) ?? finalBookmark.title;
  return {
    entry,
    gotType,
    httpStatus: ctx.httpStatus,
    finalUrl: finalBookmark.canonicalUrl ?? ctx.finalUrl,
    hops: ctx.hops,
    words: wordCount,
    method,
    ms,
    result,
    reason,
    title,
    snippet: firstTextSnippet(article),
    rawHtml: ctx.rawHtml,
    readable: isReadableArticleUrl(entry.url),
  };
}

function pad(val, width) {
  const s = String(val ?? "-");
  return s.length >= width ? s : s + " ".repeat(width - s.length);
}

function printTable(rows) {
  const headers = [
    ["Category", 9],
    ["Site", 22],
    ["Expected", 11],
    ["Got", 8],
    ["HTTP", 5],
    ["Words", 6],
    ["Method", 18],
    ["ms", 6],
    ["Result", 16],
  ];
  const headerLine = headers.map(([h, w]) => pad(h, w)).join(" | ");
  const divider = headers.map(([, w]) => "-".repeat(w)).join("-+-");
  console.log(headerLine);
  console.log(divider);
  for (const r of rows) {
    console.log(
      [
        pad(r.entry.category, 9),
        pad(r.entry.name.slice(0, 22), 22),
        pad(r.entry.expectType, 11),
        pad(r.gotType, 8),
        pad(r.httpStatus ?? "-", 5),
        pad(r.words ?? "-", 6),
        pad(r.method.slice(0, 18), 18),
        pad(r.ms, 6),
        pad(r.result, 16),
      ].join(" | ")
    );
  }
}

// --- Main ---
const args = parseArgs(process.argv.slice(2));

if (args.url) {
  const row = await checkEntry(
    { name: "ad-hoc", category: "single", url: args.url, expectType: "article" },
    0
  );
  console.log(`URL:          ${args.url}`);
  console.log(`HTTP Status:  ${row.httpStatus ?? "none"}`);
  if (row.hops.length > 0) {
    console.log(
      `Redirects:    ${row.hops.map((h) => `${h.status} -> ${h.to}`).join(" | ")}`
    );
  }
  console.log(`Final URL:    ${row.finalUrl}`);
  console.log(`Readable URL: ${row.readable}`);
  console.log(`classifyLink: ${row.gotType}`);
  console.log(`Method:       ${row.method}`);
  console.log(`Word Count:   ${row.words ?? 0}`);
  console.log(`Title:        ${row.title ?? "(none)"}`);
  console.log(`Duration:     ${row.ms}ms`);
  console.log(`Result:       ${row.result}${row.reason ? ` — ${row.reason}` : ""}`);
  if (row.snippet) {
    console.log(`Excerpt:      ${row.snippet}`);
  }
  if (args.saveFixture) {
    const saved = saveFixtureIfRequested(args.saveFixture, row.entry, row.rawHtml, true);
    if (saved) console.log(`Saved HTML:   ${saved}`);
    else console.log(`Saved HTML:   (no raw HTML captured)`);
  }
  process.exit(row.result === "FAIL" ? 1 : 0);
}

const fullMatrix = JSON.parse(readFileSync(MATRIX_PATH, "utf8"));
const entries = args.category
  ? fullMatrix.filter((e) => e.category.toLowerCase() === args.category.toLowerCase())
  : fullMatrix;

if (entries.length === 0) {
  console.error(`No entries found for category "${args.category}".`);
  process.exit(1);
}

const results = new Array(entries.length);
await runWithConcurrency(
  entries.map((entry, index) => ({ entry, index })),
  CONCURRENCY,
  async ({ entry, index }) => {
    results[index] = await checkEntry(entry, index);
  }
);

console.log("");
printTable(results);
console.log("");

const passed = results.filter((r) => r.result === "PASS").length;
const webviewFallbacks = results.filter((r) => r.result === "WEBVIEW_FALLBACK");
const unavailable = results.filter((r) => r.result === "UNAVAILABLE");
const failures = results.filter((r) => r.result === "FAIL");

console.log(
  `Summary: ${passed} / ${results.length} PASS | ${webviewFallbacks.length} WEBVIEW_FALLBACK | ${unavailable.length} UNAVAILABLE | ${failures.length} FAIL`
);

if (webviewFallbacks.length > 0) {
  console.log("\nWebView fallback (needs on-device verification):");
  for (const r of webviewFallbacks) {
    console.log(`  - ${r.entry.name} (${r.entry.url}): ${r.reason}`);
  }
}

if (unavailable.length > 0) {
  console.log("\nUnavailable negative checks (inconclusive):");
  for (const r of unavailable) {
    console.log(`  - ${r.entry.name} (${r.entry.url}): ${r.reason}`);
  }
}

if (failures.length > 0) {
  console.log("\nHard failures:");
  for (const r of failures) {
    console.log(`  - ${r.entry.name} (${r.entry.url}): ${r.reason}`);
  }
}

if (args.saveFixture) {
  const toDump = results.filter((r) => r.result !== "PASS" && r.rawHtml);
  for (const r of toDump) {
    const saved = saveFixtureIfRequested(args.saveFixture, r.entry, r.rawHtml, false);
    if (saved) console.log(`Saved fixture: ${saved}`);
  }
}

process.exit(failures.length > 0 ? 1 : 0);
