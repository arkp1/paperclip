import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  MIN_ARTICLE_WORD_COUNT,
  classifyLink,
  getLinkTypeMeta,
  isLikelyArticleUrl,
  normalizeOpenMode,
  resolveOpenTarget,
} from "../src/shared/utils/linkClassifier.ts";
import {
  convertDoubleBrToParagraphs,
  extractNyTimesPreloadedBlocks,
  extractOuterTagHtml,
  isAccessCheckBoilerplate,
  isBotChallengeHtml,
  isNyTimesHost,
  isPlaceholderImageUrl,
  isRootPathUrl,
  isShortlinkHost,
  pickPreferredImageSource,
  shouldRejectRootLandingPage,
} from "../src/features/reader/utils/cleanArticleHtml.ts";
import {
  filterBookmarkList,
  isQuickBookmarkItem,
} from "../src/features/bookmarks/utils/bookmarkFilters.ts";
import {
  buildSmartHeroDeck,
  filterHomeBookmarks,
} from "../src/features/home/smartHero.ts";

function makeItem(overrides = {}) {
  return {
    id: "b1",
    title: "Saved item",
    domain: null,
    originalUrl: "https://example.com/page",
    canonicalUrl: null,
    previewImagePath: null,
    previewStatus: "success",
    readingProgress: null,
    readingUpdatedAt: null,
    wordCount: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    ...overrides,
  };
}

test("classifyLink detects explicit video URLs ahead of extracted word count", () => {
  const videos = [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://m.youtube.com/watch?v=abc123",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://youtube.com/shorts/xyz987",
    "https://vimeo.com/123456789",
    "https://player.vimeo.com/video/123456789",
    "https://www.twitch.tv/somechannel",
    "https://www.dailymotion.com/video/x8abcde",
    "https://www.tiktok.com/@creator/video/7123456789012345678",
  ];

  for (const url of videos) {
    assert.equal(classifyLink({ originalUrl: url, wordCount: null }), "video", url);
    assert.equal(
      classifyLink({ originalUrl: url, wordCount: 800 }),
      "video",
      `${url} should stay video even with long description`
    );
  }

  // Canonical video URL also classifies as video.
  assert.equal(
    classifyLink({
      originalUrl: "https://example.com/redirect",
      canonicalUrl: "https://youtu.be/abc123",
      wordCount: 500,
    }),
    "video"
  );
});

test("classifyLink classifies short social posts as post and long-form extracted posts as article", () => {
  const socialUrls = [
    "https://x.com/user/status/12345",
    "https://twitter.com/user/status/12345",
    "https://www.threads.net/@user/post/abc",
    "https://www.threads.com/@user/post/abc",
    "https://bsky.app/profile/alice.bsky.social/post/xyz",
    "https://www.instagram.com/p/abc123/",
    "https://www.reddit.com/r/programming/comments/abc/short_question/",
    "https://old.reddit.com/r/reactjs/comments/xyz/help/",
    "https://www.linkedin.com/posts/alice_design-12345",
    "https://www.linkedin.com/feed/update/urn:li:activity:123",
    "https://www.facebook.com/someone/posts/12345",
  ];

  for (const url of socialUrls) {
    assert.equal(classifyLink({ originalUrl: url, wordCount: null }), "post", url);
    assert.equal(
      classifyLink({ originalUrl: url, wordCount: MIN_ARTICLE_WORD_COUNT - 1 }),
      "post",
      `${url} with thin extraction stays post`
    );
    assert.equal(
      classifyLink({ originalUrl: url, wordCount: MIN_ARTICLE_WORD_COUNT }),
      "article",
      `${url} with >= ${MIN_ARTICLE_WORD_COUNT} words becomes article`
    );
  }

  // Extracted Substack -> article; GitHub repo README -> link; *.github.io essay -> article
  assert.equal(
    classifyLink({
      originalUrl: "https://author.substack.com/p/deep-dive",
      wordCount: 1800,
    }),
    "article"
  );
  for (const codeUrl of [
    "https://github.com/user/repo",
    "https://www.github.com/org/repo",
    "https://gist.github.com/user/123456",
    "https://raw.githubusercontent.com/org/repo/main/README.md",
    "https://gitlab.com/org/repo",
    "https://bitbucket.org/org/repo",
    "https://codeberg.org/org/repo",
  ]) {
    assert.equal(
      classifyLink({ originalUrl: codeUrl, wordCount: 650 }),
      "link",
      `${codeUrl} must always classify as link even with 650 words`
    );
    assert.equal(
      resolveOpenTarget({ originalUrl: codeUrl, wordCount: 650 }, "smart"),
      "browser",
      `${codeUrl} opens externally in Smart mode`
    );
    assert.equal(
      resolveOpenTarget({ originalUrl: codeUrl, wordCount: 650, isPrivate: true }, "smart"),
      "reader",
      `private ${codeUrl} stays in protected Reader`
    );
  }
  assert.equal(
    classifyLink({
      originalUrl: "https://user.github.io/some-essay",
      wordCount: 550,
    }),
    "article"
  );
});

test("classifyLink falls back safely to link for tools, thin/failed extractions, pending items, and malformed URLs", () => {
  const linkCases = [
    { originalUrl: "https://github.com/org/repo", wordCount: null },
    { originalUrl: "https://docs.expo.dev/", wordCount: 80, previewStatus: "partial" },
    { originalUrl: "https://linear.app", wordCount: 0, previewStatus: "failed" },
    { originalUrl: "https://example.com/new-save", wordCount: null, previewStatus: "pending" },
    { originalUrl: "https://www.linkedin.com/in/alice", wordCount: 50 },
    { originalUrl: "not-a-valid-url", wordCount: null },
    { originalUrl: "", domain: null, wordCount: null },
    { originalUrl: "javascript:alert(1)", wordCount: null },
  ];

  for (const item of linkCases) {
    assert.equal(classifyLink(item), "link", JSON.stringify(item));
  }

  // Malformed URL with social domain still classifies safely as post.
  assert.equal(
    classifyLink({ originalUrl: "not-a-url", domain: "x.com", wordCount: null }),
    "post"
  );
});

test("getLinkTypeMeta returns quiet labels and valid icon names", () => {
  assert.deepEqual(getLinkTypeMeta("article"), {
    type: "article",
    label: "Article",
    icon: "text-box-outline",
  });
  assert.deepEqual(getLinkTypeMeta("post"), {
    type: "post",
    label: "Post",
    icon: "message-text-outline",
  });
  assert.deepEqual(getLinkTypeMeta("video"), {
    type: "video",
    label: "Video",
    icon: "play-circle-outline",
  });
  assert.deepEqual(getLinkTypeMeta("link"), {
    type: "link",
    label: "Link",
    icon: "open-in-new",
  });
});

test("normalizeOpenMode defaults unset to smart and respects explicit reader/browser", () => {
  assert.equal(normalizeOpenMode(null), "smart");
  assert.equal(normalizeOpenMode(undefined), "smart");
  assert.equal(normalizeOpenMode(""), "smart");
  assert.equal(normalizeOpenMode("unexpected"), "smart");
  assert.equal(normalizeOpenMode("smart"), "smart");
  assert.equal(normalizeOpenMode("reader"), "reader");
  assert.equal(normalizeOpenMode("browser"), "browser");
});

test("resolveOpenTarget respects smart/reader/browser and always keeps private links in reader", () => {
  const article = { originalUrl: "https://blog.example.com/essay", wordCount: 900 };
  const video = { originalUrl: "https://youtu.be/abc123", wordCount: 500 };
  const post = { originalUrl: "https://x.com/a/status/1", wordCount: 40 };
  const link = { originalUrl: "https://github.com/org/repo", wordCount: null };

  // Smart mode
  assert.equal(resolveOpenTarget(article, "smart"), "reader");
  assert.equal(resolveOpenTarget(video, "smart"), "browser");
  assert.equal(resolveOpenTarget(post, "smart"), "browser");
  assert.equal(resolveOpenTarget(link, "smart"), "browser");

  // Reader mode
  for (const item of [article, video, post, link]) {
    assert.equal(resolveOpenTarget(item, "reader"), "reader");
  }

  // Browser mode
  for (const item of [article, video, post, link]) {
    assert.equal(resolveOpenTarget(item, "browser"), "browser");
  }

  // Private Vault override (HIGHEST PRIORITY across EVERY mode and link type)
  for (const mode of ["smart", "reader", "browser"]) {
    for (const item of [article, video, post, link]) {
      assert.equal(
        resolveOpenTarget({ ...item, isPrivate: true }, mode),
        "reader",
        `private ${classifyLink(item)} must stay in reader in ${mode} mode`
      );
    }
  }
});

test("Home Hero Deck and Quick filters exclude video, post, and link while keeping Highlight Slip and All/Unread intact", () => {
  const articleContinue = makeItem({
    id: "art-continue",
    originalUrl: "https://blog.example.com/deep",
    wordCount: 880,
    readingProgress: 0.45,
    readingUpdatedAt: 5_000,
    createdAt: 1_000,
  });
  const articleRediscover = makeItem({
    id: "art-rediscover",
    originalUrl: "https://author.substack.com/p/craft",
    wordCount: 660,
    previewImagePath: "cover.jpg",
    createdAt: 2_000,
  });
  const longArticle = makeItem({
    id: "art-long",
    originalUrl: "https://blog.example.com/book",
    wordCount: 2_200,
    createdAt: 1_500,
  });
  const videoWithLongDesc = makeItem({
    id: "vid-1",
    originalUrl: "https://www.youtube.com/watch?v=abc123",
    wordCount: 600,
    readingProgress: 0.5,
    readingUpdatedAt: 9_999,
    previewImagePath: "thumb.jpg",
    createdAt: 3_000,
  });
  const shortPost = makeItem({
    id: "post-1",
    originalUrl: "https://x.com/alice/status/42",
    wordCount: 40,
    readingProgress: 0.5,
    readingUpdatedAt: 9_500,
    createdAt: 3_100,
  });
  const plainLink = makeItem({
    id: "link-1",
    originalUrl: "https://github.com/org/repo",
    wordCount: 100,
    readingProgress: 0.25,
    readingUpdatedAt: 9_000,
    createdAt: 3_200,
  });
  const pendingLink = makeItem({
    id: "pending-1",
    originalUrl: "https://example.com/just-saved",
    wordCount: null,
    previewStatus: "pending",
    createdAt: 3_300,
  });

  const githubLongReadme = makeItem({
    id: "gh-readme",
    originalUrl: "https://github.com/org/awesome-repo",
    wordCount: 800,
    readingProgress: 0.4,
    readingUpdatedAt: 9_800,
    createdAt: 3_400,
  });
  const ghPagesEssay = makeItem({
    id: "gh-pages",
    originalUrl: "https://user.github.io/deep-essay",
    wordCount: 700,
    previewImagePath: "pages.jpg",
    createdAt: 2_100,
  });
  const olderUnreadArticle = makeItem({
    id: "older-essay",
    originalUrl: "https://www.theatlantic.com/technology/archive/essay/",
    wordCount: 950,
    previewImagePath: "atlantic.jpg",
    createdAt: 500,
  });

  const allItems = [
    githubLongReadme,
    pendingLink,
    plainLink,
    shortPost,
    videoWithLongDesc,
    ghPagesEssay,
    articleRediscover,
    longArticle,
    articleContinue,
  ];

  // Highlights on non-articles (post/link/video) or private articles must be excluded from Hero Deck.
  const highlights = [
    {
      id: "h-link",
      bookmarkId: "link-1",
      bookmarkTitle: "Repo",
      bookmarkDomain: "github.com",
      text: "Should be excluded because link-1 is not an article.",
      note: "",
      color: "yellow",
      createdAt: 4_000,
    },
    {
      id: "h-post",
      bookmarkId: "post-1",
      bookmarkTitle: "Tweet",
      bookmarkDomain: "x.com",
      text: "Should be excluded because post-1 is a post.",
      note: "",
      color: "blue",
      createdAt: 4_100,
    },
    {
      id: "h-article",
      bookmarkId: "older-essay",
      bookmarkTitle: "Essay",
      bookmarkDomain: "theatlantic.com",
      text: "A great quote from a real extracted article.",
      note: "",
      color: "green",
      createdAt: 4_200,
    },
  ];

  // Pass olderUnreadArticle only via rediscoverCandidates (simulating >60 bookmarks).
  const { cards, heroBookmarkIds } = buildSmartHeroDeck(allItems, highlights, {
    dateKey: "2026-12-28",
    nowMs: 10 * 86_400_000,
    rediscoverCandidates: [olderUnreadArticle],
    classifier: classifyLink,
  });

  assert.equal(cards.length, 4, "Hero Deck produces full 4 cards (continue first, highlight last)");
  assert.equal(cards[0]?.kind, "continue");
  assert.equal(cards[0]?.bookmark.id, "art-continue");
  assert.equal(cards[cards.length - 1]?.kind, "highlight");
  assert.equal(cards[cards.length - 1]?.highlight.id, "h-article");
  assert.equal(heroBookmarkIds.size, 4, "zero duplicate bookmarks in Hero Deck");
  for (const card of cards) {
    if (card.kind !== "highlight") {
      assert.equal(classifyLink(card.bookmark), "article", `Hero card ${card.key} must be article`);
    }
  }

  // Quick filters (Home & List screens) exclude video, post, link, GitHub repo, pending, and >5min articles.
  const homeQuick = filterHomeBookmarks(allItems, "quick", heroBookmarkIds);
  assert.deepEqual(
    homeQuick.map((b) => b.id).sort(),
    ["art-continue", "art-rediscover", "gh-pages"]
  );

  const listQuick = filterBookmarkList(allItems, "quick");
  assert.deepEqual(
    listQuick.map((b) => b.id).sort(),
    ["art-continue", "art-rediscover", "gh-pages"]
  );

  // Parity check between classifyLink, smartHero, and bookmarkFilters.
  for (const item of allItems) {
    const isShortArticle =
      classifyLink(item) === "article" &&
      Math.max(1, Math.round(item.wordCount / 220)) <= 5;
    assert.equal(isQuickBookmarkItem(item), isShortArticle, item.id);
  }

  // Non-articles remain visible in All / Unread.
  const homeUnread = filterHomeBookmarks(allItems, "unread", heroBookmarkIds);
  assert.ok(homeUnread.some((b) => b.id === "pending-1"));
  for (const id of ["link-1", "post-1", "vid-1"]) {
    assert.ok(
      allItems.some((b) => b.id === id),
      `${id} remains present in library`
    );
  }
  const homeAll = filterHomeBookmarks(allItems, "all", heroBookmarkIds);
  assert.ok(homeAll.some((b) => b.id === "vid-1"));
  assert.ok(homeAll.some((b) => b.id === "post-1"));
  assert.ok(homeAll.some((b) => b.id === "pending-1"));
});

test("buildSmartHeroDeck 2-pass backfill handles no highlights, no quick reads, all-read, small library, daily rotation, and private/post highlights", () => {
  const DAY = 86_400_000;
  const nowMs = 20 * DAY;
  const art = (id, overrides = {}) =>
    makeItem({
      id,
      originalUrl: `https://blog.example.com/${id}`,
      wordCount: 2_000, // ~9m (deep dive)
      previewImagePath: `${id}.jpg`,
      createdAt: nowMs - 10 * DAY,
      updatedAt: nowMs - 10 * DAY,
      ...overrides,
    });

  // 1. No highlights + no short (<=5m) articles -> still 4 article cards via backfill
  const deepOnly = [
    art("d1", { readingProgress: 0.3, readingUpdatedAt: nowMs - 1_000 }),
    art("d2", { createdAt: nowMs - 5 * DAY }),
    art("d3", { createdAt: nowMs - 6 * DAY }),
    art("d4", { createdAt: nowMs - 1 * DAY }),
    art("d5", { createdAt: nowMs - 8 * DAY }),
  ];
  const noHighlights = buildSmartHeroDeck(deepOnly, [], {
    dateKey: "2026-12-28",
    nowMs,
    classifier: classifyLink,
  });
  assert.equal(noHighlights.cards.length, 4);
  assert.equal(noHighlights.cards[0]?.kind, "continue");
  assert.equal(noHighlights.heroBookmarkIds.size, 4);
  assert.ok(noHighlights.cards.every((c) => c.kind !== "quick" && c.kind !== "highlight"));

  // 2. All finished (>= 95%) or partially read -> falls back cleanly to continue + reread (4 cards)
  const finishedPool = [
    art("f1", { readingProgress: 0.96 }),
    art("f2", { readingProgress: 0.99 }),
    art("f3", { readingProgress: 1 }),
    art("f4", { readingProgress: 0.95 }),
  ];
  const allRead = buildSmartHeroDeck(finishedPool, [], {
    dateKey: "2026-12-28",
    nowMs,
    classifier: classifyLink,
  });
  assert.equal(allRead.cards.length, 4);
  assert.ok(allRead.cards.every((c) => c.kind === "reread"));

  const partialPool = [
    art("p1", { readingProgress: 0.2, readingUpdatedAt: nowMs - 1_000 }),
    art("p2", { readingProgress: 0.4, readingUpdatedAt: nowMs - 2_000 }),
    art("p3", { readingProgress: 0.6, readingUpdatedAt: nowMs - 3_000 }),
    art("p4", { readingProgress: 0.8, readingUpdatedAt: nowMs - 4_000 }),
  ];
  const allPartial = buildSmartHeroDeck(partialPool, [], {
    dateKey: "2026-12-28",
    nowMs,
    classifier: classifyLink,
  });
  assert.equal(allPartial.cards.length, 4);
  assert.equal(allPartial.cards[0]?.kind, "continue");
  assert.equal(allPartial.cards[0]?.bookmark.id, "p1");

  // 3. Small library (2 articles, 0 highlights) -> stops cleanly with 2 unique cards
  const small = buildSmartHeroDeck([art("s1"), art("s2")], [], {
    dateKey: "2026-12-28",
    nowMs,
    classifier: classifyLink,
  });
  assert.equal(small.cards.length, 2);
  assert.equal(small.heroBookmarkIds.size, 2);

  // 4. Daily determinism & rotation across different todayKeys
  const bigPool = Array.from({ length: 12 }, (_, i) =>
    art(`b${i}`, { wordCount: 2_000, createdAt: nowMs - 10 * DAY })
  );
  const day1a = buildSmartHeroDeck(bigPool, [], { dateKey: "2026-12-28", nowMs, classifier: classifyLink });
  const day1b = buildSmartHeroDeck(bigPool, [], { dateKey: "2026-12-28", nowMs, classifier: classifyLink });
  assert.deepEqual(
    day1a.cards.map((c) => c.key),
    day1b.cards.map((c) => c.key)
  );
  const dayKeys = new Set();
  for (let d = 1; d <= 10; d += 1) {
    const res = buildSmartHeroDeck(bigPool, [], {
      dateKey: `2026-12-${String(d).padStart(2, "0")}`,
      nowMs,
      classifier: classifyLink,
    });
    dayKeys.add(res.cards.map((c) => c.key).join("|"));
  }
  assert.ok(dayKeys.size > 1, "Hero Deck rotates across different dates");

  // 5. Private article & private/post highlights strictly excluded
  const mixedWithPrivate = [
    art("pub1"),
    art("priv1", { isPrivate: true }),
    makeItem({ id: "tw1", originalUrl: "https://x.com/u/status/1", wordCount: 40 }),
  ];
  const badHighlights = [
    {
      id: "hp",
      bookmarkId: "priv1",
      bookmarkTitle: "Secret",
      bookmarkDomain: "secret.com",
      text: "Private quote",
      note: "",
      color: "pink",
      createdAt: 1,
    },
    {
      id: "ht",
      bookmarkId: "tw1",
      bookmarkTitle: "Tweet",
      bookmarkDomain: "x.com",
      text: "Post quote",
      note: "",
      color: "blue",
      createdAt: 2,
    },
  ];
  const safeDeck = buildSmartHeroDeck(mixedWithPrivate, badHighlights, {
    dateKey: "2026-12-28",
    nowMs,
    classifier: classifyLink,
  });
  assert.equal(safeDeck.cards.length, 1);
  assert.equal(safeDeck.cards[0]?.bookmark.id, "pub1");
  assert.ok(!safeDeck.heroBookmarkIds.has("priv1"));
  assert.ok(!safeDeck.heroBookmarkIds.has("tw1"));
  // 6. CodeRabbit regression: multiple Continue backfill cards preserve most-recent-first order
  const twoMidRead = [
    art("older", { wordCount: 1400, readingProgress: 0.5, createdAt: nowMs - DAY, readingUpdatedAt: nowMs - 2 * 3_600_000 }),
    art("latest", { wordCount: 1400, readingProgress: 0.5, createdAt: nowMs - DAY, readingUpdatedAt: nowMs - 3_600_000 }),
  ];
  const continueOrder = buildSmartHeroDeck(twoMidRead, [], {
    dateKey: "2026-12-28",
    nowMs,
    classifier: classifyLink,
  });
  assert.deepEqual(
    continueOrder.cards.map((c) => c.bookmark.id),
    ["latest", "older"]
  );
});

test("guardrails: no SQLite migrations or native changes; UI wires honest cards, 3-way Settings, and safe dialog", () => {
  const cardSrc = readFileSync(
    new URL("../src/features/bookmarks/components/BookmarkCard.tsx", import.meta.url),
    "utf8"
  );
  assert.match(cardSrc, /isArticle \? \(?\s*<ReadingProgressBar/);
  assert.match(cardSrc, /classifyLink/);
  assert.match(cardSrc, /styles\.metaDomain/);
  assert.match(cardSrc, /styles\.metaTrailing/);

  const rowSrc = readFileSync(
    new URL("../src/features/home/components/HomeInboxRow.tsx", import.meta.url),
    "utf8"
  );
  assert.match(rowSrc, /const showProgress = isArticle/);
  assert.match(rowSrc, /classifyLink/);
  assert.match(rowSrc, /styles\.metaDomain/);
  assert.match(rowSrc, /styles\.metaTrailing/);

  const settingsSrc = readFileSync(
    new URL("../src/features/settings/screens/SettingsScreen.tsx", import.meta.url),
    "utf8"
  );
  assert.match(settingsSrc, /label: "Smart"/);
  assert.match(settingsSrc, /label: "Reader"/);
  assert.match(settingsSrc, /label: "Browser"/);

  const dialogSrc = readFileSync(
    new URL("../src/features/bookmarks/components/BookmarkActionsDialog.tsx", import.meta.url),
    "utf8"
  );
  assert.match(dialogSrc, /const showOpenInBrowser = !resolvedIsPrivate && isActiveArticle/);
  assert.match(dialogSrc, /isReadableArticleUrl\(activeBookmark\.originalUrl\)/);
  assert.match(dialogSrc, /label="Open in Reader"/);
  assert.match(dialogSrc, /label="Open in Browser"/);

  const readerSrc = readFileSync(
    new URL("../src/features/reader/screens/ReaderScreen.tsx", import.meta.url),
    "utf8"
  );
  assert.match(readerSrc, /bookmark && canOpenInBrowser/);
  assert.match(readerSrc, /openBookmarkInBrowser\(bookmark, router\)/);
  assert.doesNotMatch(readerSrc, /WebBrowser\.openBrowserAsync/);

  const articleServiceSrc = readFileSync(
    new URL("../src/features/reader/services/articleService.ts", import.meta.url),
    "utf8"
  );
  assert.match(articleServiceSrc, /if \(wrotePublic\) \{\s*emitBookmarkChanged\(bookmarkId\);/);

  const folderRepoSrc = readFileSync(
    new URL("../src/features/folders/data/folderRepository.ts", import.meta.url),
    "utf8"
  );
  assert.match(folderRepoSrc, /movePublicFolderToVault\(folderId\);[\s\S]{0,400}emitBookmarkChanged\(`folder:\$\{folderId\}`\)/);
});

test("nytimes.com articles classify as article when unextracted; nyti.ms resolves via canonicalUrl; indexes/tools stay link", () => {
  const articleUrls = [
    "https://www.nytimes.com/2026/12/30/world/americas/cuba-military-weaknesses.html",
    "https://nytimes.com/2025/04/12/opinion/something.html?unlocked_article_code=abc",
    "https://mobile.nytimes.com/2025/04/12/us/story.html",
  ];
  for (const url of articleUrls) {
    assert.equal(isLikelyArticleUrl(url), true, url);
    assert.equal(classifyLink({ originalUrl: url, wordCount: null }), "article", url);
    assert.equal(resolveOpenTarget({ originalUrl: url, wordCount: null }, "smart"), "reader", url);
    assert.equal(
      resolveOpenTarget({ originalUrl: url, wordCount: null, isPrivate: true }, "browser"),
      "reader",
      `private ${url} stays in Reader`
    );
  }

  // Confirmed short extraction is never overridden by URL heuristic.
  assert.equal(
    classifyLink({
      originalUrl: "https://www.nytimes.com/2026/12/30/us/story.html",
      wordCount: 50,
    }),
    "link"
  );

  // nyti.ms shortlinks must resolve to a canonical nytimes.com article URL first.
  assert.equal(isShortlinkHost("https://nyti.ms/3xYzAbC"), true);
  assert.equal(isNyTimesHost("https://www.nytimes.com/2026/12/30/us/story.html"), true);
  assert.equal(
    classifyLink({ originalUrl: "https://nyti.ms/3xYzAbC", canonicalUrl: null, wordCount: null }),
    "link"
  );
  assert.equal(
    classifyLink({
      originalUrl: "https://nyti.ms/3xYzAbC",
      canonicalUrl: "https://www.nytimes.com/2026/12/30/world/americas/story.html",
      wordCount: null,
    }),
    "article"
  );
  assert.equal(
    classifyLink({
      originalUrl: "https://nyti.ms/3xYzAbC",
      canonicalUrl: "https://www.nytimes.com/section/world",
      wordCount: null,
    }),
    "link"
  );
  assert.equal(
    classifyLink({
      originalUrl: "https://nyti.ms/3xYzAbC",
      canonicalUrl: "https://www.nytimes.com/",
      wordCount: null,
    }),
    "link"
  );

  // False-positive guards: homepages, section indexes, interactives, games, cooking, live, video, podcasts.
  const nonArticleUrls = [
    "https://www.nytimes.com/",
    "https://www.nytimes.com/section/world",
    "https://www.nytimes.com/interactive/2026/12/30/us/map.html",
    "https://www.nytimes.com/2026/12/30/interactive/world/map.html",
    "https://www.nytimes.com/2026/12/30/live/world/updates.html",
    "https://www.nytimes.com/2026/12/30/video/world/clip.html",
    "https://www.nytimes.com/2026/12/30/podcasts/the-daily/episode.html",
    "https://cooking.nytimes.com/recipes/12345-pasta",
    "https://www.nytimes.com/games/wordle/index.html",
    "https://www.nytimes.com/wirecutter/reviews/best-laptop/",
  ];
  for (const url of nonArticleUrls) {
    assert.equal(isLikelyArticleUrl(url), false, url);
    assert.equal(classifyLink({ originalUrl: url, wordCount: null }), "link", url);
  }
});

test("NYTimes DataDome challenge detection, boilerplate filtering, and __preloadedData fallback extraction", () => {
  const dataDomeHtml =
    '<html lang="en"><head><title>nytimes.com</title></head><body><p id="cmsg">Please enable JS and disable any ad blocker</p><script data-cfasync="false">var dd={\'rt\':\'i\',\'cid\':\'AHrlqAAAA\'}</script></body></html>';
  assert.equal(isBotChallengeHtml(dataDomeHtml), true);
  assert.equal(isBotChallengeHtml("<article><p>Real article paragraph with plenty of readable text.</p></article>"), false);

  assert.equal(
    isAccessCheckBoilerplate(
      "Thank you for your patience while we verify access. If you are in Reader mode please exit and log into your Times account."
    ),
    true
  );
  assert.equal(isAccessCheckBoilerplate("Related Content"), true);
  assert.equal(
    isAccessCheckBoilerplate("It was once one of Latin America's largest militaries."),
    false
  );

  const preloadedPayload = JSON.stringify({
    initialData: {
      data: {
        article: {
          sprinkledBody: {
            __typename: "DocumentBlock",
            content: [
              {
                __typename: "Heading1Block",
                content: [{ __typename: "TextInline", text: "Real Headline" }],
              },
              {
                __typename: "ParagraphBlock",
                content: [
                  {
                    __typename: "TextInline",
                    text: "First full paragraph from hydration payload.",
                  },
                ],
              },
              {
                __typename: "ParagraphBlock",
                content: [
                  {
                    __typename: "TextInline",
                    text: "Thank you for your patience while we verify access.",
                  },
                ],
              },
              {
                __typename: "ParagraphBlock",
                content: [
                  {
                    __typename: "TextInline",
                    text: "Second full paragraph from hydration payload.",
                  },
                ],
              },
            ],
          },
        },
      },
    },
  }).replace(/\}\}\}\}\}$/, ',"meta":undefined}}}}}');
  const preloadedHtml = `<html><body><script>window.__preloadedData = ${preloadedPayload};</script></body></html>`;
  const extracted = extractNyTimesPreloadedBlocks(preloadedHtml);
  assert.deepEqual(extracted, [
    { type: "heading", text: "Real Headline" },
    { type: "paragraph", text: "First full paragraph from hydration payload." },
    { type: "paragraph", text: "Second full paragraph from hydration payload." },
  ]);

  assert.equal(extractNyTimesPreloadedBlocks("<html><body>no data</body></html>"), null);
  assert.equal(
    extractNyTimesPreloadedBlocks("<script>window.__preloadedData = {broken;</script>"),
    null
  );
});

test("convertDoubleBrToParagraphs handles legacy <br><br> and table-layout essays", () => {
  const legacyHtml = `<html><body><table><tr><td><font face="verdana">First long paragraph about compounding returns and exponential curves in ambitious careers.<br /><br />Second long paragraph describing how early feedback loops accelerate mastery and create durable leverage over time.<br><br>Tiny<br><br>Third substantial paragraph explaining why choosing the right problem matters far more than raw hours worked.</font></td></tr></table></body></html>`;
  const converted = convertDoubleBrToParagraphs(legacyHtml);
  const pMatches = [...converted.matchAll(/<p>([\s\S]*?)<\/p>/gi)].map((m) => m[1]);
  assert.equal(pMatches.length, 3);
  assert.match(pMatches[0], /First long paragraph/);
  assert.match(pMatches[1], /Second long paragraph/);
  assert.match(pMatches[2], /Third substantial paragraph/);
});

test("shouldRejectRootLandingPage rejects marketing homepages while allowing real articles", () => {
  assert.equal(isRootPathUrl("https://linear.app/"), true);
  assert.equal(isRootPathUrl("https://linear.app"), true);
  assert.equal(isRootPathUrl("https://linear.app/blog/post"), false);

  const marketingBlocks = Array.from({ length: 12 }, (_, i) => ({
    type: "paragraph",
    text: `Feature card ${i + 1}. Plan, build, and ship faster with modern workflows.`,
  }));
  const marketingHtml = "<html><head><title>Acme App</title></head><body><main>...</main></body></html>";
  assert.equal(
    shouldRejectRootLandingPage("https://linear.app/", marketingHtml, marketingBlocks),
    true
  );

  // Root URL WITH explicit og:type=article or JSON-LD BlogPosting passes.
  const ogArticleHtml =
    '<html><head><meta property="og:type" content="article" /></head><body>...</body></html>';
  assert.equal(
    shouldRejectRootLandingPage("https://essay.example/", ogArticleHtml, marketingBlocks),
    false
  );
  const jsonLdHtml =
    '<html><head><script type="application/ld+json">{"@type":"BlogPosting","headline":"Essay"}</script></head><body>...</body></html>';
  assert.equal(
    shouldRejectRootLandingPage("https://essay.example/", jsonLdHtml, marketingBlocks),
    false
  );

  // Non-root path is never rejected by root landing page guard.
  assert.equal(
    shouldRejectRootLandingPage("https://example.com/blog/launch", marketingHtml, marketingBlocks),
    false
  );

  // Root single-page essay with genuine multi-sentence prose density passes.
  const essayBlocks = Array.from({ length: 4 }, (_, i) => ({
    type: "paragraph",
    text: `Paragraph ${i + 1} explores the historical foundations of computing systems in careful detail. It connects early theoretical insights to practical software engineering constraints. Readers gain a durable mental model for designing resilient tools.`,
  }));
  assert.equal(
    shouldRejectRootLandingPage("https://singlepage.example/", marketingHtml, essayBlocks),
    false
  );

  // Dense 2-paragraph (~152 word) root essay passes without requiring 3 separate blocks.
  const twoParaEssay = [
    {
      type: "paragraph",
      text: "Software tools shape how people think about complex problems over long periods of time. When an interface removes unnecessary friction and keeps context visible, readers can follow difficult arguments from start to finish without losing track of the underlying thesis. Careful typographic pacing, reliable offline caching, and honest extraction rules all contribute to a calmer reading environment that rewards sustained attention.",
    },
    {
      type: "paragraph",
      text: "Engineering teams often underestimate how strongly small heuristics influence perceived quality. A single brittle pattern or premature redirect write can turn a dependable bookmark library into a confusing pile of broken links. Treating root essays fairly while still rejecting thin marketing landing pages keeps the distinction meaningful, predictable, and easy to verify with automated regression tests across real-world documents.",
    },
  ];
  assert.equal(
    shouldRejectRootLandingPage("https://two-para.example/", marketingHtml, twoParaEssay),
    false
  );
});

test("PR #34 CodeRabbit regression guards: JSON string undefined preservation, ReDoS safety, media retention, stale bypass, and fallback canonical provenance", () => {
  // 1. Quoted ": undefined" inside JSON strings must stay intact while literal `: undefined` converts to `:null`.
  const jsonWithQuotedUndefined = `{"initialData":{"data":{"article":{"body":{"__typename":"DocumentBlock","content":[{"__typename":"ParagraphBlock","content":[{"__typename":"TextInline","text":"The result: undefined behavior appears here."}]}]},"meta":undefined}}}}`;
  const extracted = extractNyTimesPreloadedBlocks(
    `<script>window.__preloadedData = ${jsonWithQuotedUndefined};</script>`
  );
  assert.deepEqual(extracted, [
    { type: "paragraph", text: "The result: undefined behavior appears here." },
  ]);

  // 2. ReDoS guard: single <br> followed by 64,000 spaces must complete linearly.
  const start = Date.now();
  convertDoubleBrToParagraphs(`<br>${" ".repeat(64_000)}`);
  assert.ok(Date.now() - start < 500, "convertDoubleBrToParagraphs took too long on 64k spaces");

  // 3. Structural guards for articleService & previewService.
  const articleSrc = readFileSync(
    new URL("../src/features/reader/services/articleService.ts", import.meta.url),
    "utf8"
  );
  assert.match(articleSrc, /if \(error instanceof NonArticlePageError\) \{\s*throw error;\s*\}/);
  assert.match(articleSrc, /const existingMedia = htmlBlocks\.filter/);
  assert.match(articleSrc, /extractionMethod = "json-ld"/);

  const previewSrc = readFileSync(
    new URL("../src/features/bookmarks/services/previewService.ts", import.meta.url),
    "utf8"
  );
  assert.match(previewSrc, /metadata\.canonicalUrlIsFallback/);
});

test("extractOuterTagHtml preserves nested <article> lists and related-card embeds", () => {
  const listHtml = `<div class="page"><article class="outer"><p>Intro paragraph.</p><ul><li><article class="item"><p>Item 1</p></article></li><li><article class="item"><p>Item 2</p></article></li><li><article class="item"><p>Item 3</p></article></li></ul><p>Closing paragraph.</p></article><aside><article class="sidebar">Sidebar</article></aside></div>`;
  const inner = extractOuterTagHtml(listHtml, "article");
  assert.ok(inner);
  assert.match(inner, /Intro paragraph\./);
  assert.match(inner, /Item 1/);
  assert.match(inner, /Item 2/);
  assert.match(inner, /Item 3/);
  assert.match(inner, /Closing paragraph\./);
  assert.doesNotMatch(inner, /Sidebar/);

  // Self-closing tag / absent tag handling.
  assert.equal(extractOuterTagHtml("<div>no article here</div>", "article"), null);
});

test("pickPreferredImageSource prefers lazy-loading URLs over theme/pixel placeholders", () => {
  const pmcAttrs =
    'width="1000" height="674" src="https://www.hollywoodreporter.com/wp-content/themes/vip/pmc-hollywoodreporter-2021/assets/public/lazyload-fallback.gif" alt="Children of Blood and Bone" data-lazy-src="https://www.hollywoodreporter.com/wp-content/uploads/2026/12/CBNB.jpg?w=1000"';
  assert.equal(
    pickPreferredImageSource(pmcAttrs),
    "https://www.hollywoodreporter.com/wp-content/uploads/2026/12/CBNB.jpg?w=1000"
  );

  assert.equal(
    isPlaceholderImageUrl("data:image/gif;base64,R0lGODlhAQABAAAAACw="),
    true
  );
  assert.equal(
    pickPreferredImageSource(
      'src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-lazy-srcset="https://cdn.example.com/photo-800.jpg 800w, https://cdn.example.com/photo-1200.jpg 1200w"'
    ),
    "https://cdn.example.com/photo-800.jpg"
  );

  // Normal non-placeholder src still works when no lazy attrs exist.
  assert.equal(
    pickPreferredImageSource('src="https://cdn.example.com/real-photo.jpg" alt="Real"'),
    "https://cdn.example.com/real-photo.jpg"
  );

  // Placeholder-only img returns null.
  assert.equal(
    pickPreferredImageSource('src="https://example.com/wp-content/themes/site/assets/blank.gif"'),
    null
  );
});
