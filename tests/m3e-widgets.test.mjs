import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildSmartHeroDeck,
  estimateReadTimeMinutes,
  isUnreadBookmark,
} from "../src/features/home/smartHero.ts";
import {
  BENTO_MAX_IMAGE_BYTES,
  BENTO_MAX_IMAGE_EDGE,
  SPOTLIGHT_MAX_IMAGE_BYTES,
  SPOTLIGHT_MAX_IMAGE_EDGE,
  WIDGET_SAFE_TOTAL_BENTO_BYTES,
  buildWidgetSnapshot,
  computeWidgetImageResize,
  getMagazineBentoLayout,
  getPaperclipDockLayout,
  getSpotlightLayout,
  isWidgetBookmarkPublic,
  isWidgetImageWithinBudget,
} from "../src/features/widgets/widgetModel.ts";
import { classifyLink } from "../src/shared/utils/linkClassifier.ts";

const DEPS = {
  classifyLink,
  buildSmartHeroDeck,
  estimateReadTimeMinutes,
  isUnreadBookmark,
};

const NOW_MS = Date.UTC(2026, 11, 29, 12, 0, 0);

function makeItem(overrides = {}) {
  return {
    id: "b1",
    title: "Saved Article",
    domain: "example.com",
    sourceName: null,
    originalUrl: "https://example.com/article",
    canonicalUrl: null,
    previewImagePath: null,
    previewStatus: "success",
    readingProgress: null,
    readingUpdatedAt: null,
    wordCount: 900,
    isPrivate: false,
    folderIsPrivate: false,
    transferTarget: null,
    createdAt: NOW_MS - 1_000,
    updatedAt: NOW_MS - 1_000,
    ...overrides,
  };
}

test("strictly excludes private, locked-folder, and pending-private bookmarks from counts, Bento tiles, and Spotlight", () => {
  const items = [
    makeItem({ id: "pub-1", title: "Public Essay", wordCount: 800, readingProgress: 0.35 }),
    makeItem({ id: "priv-1", title: "Private Vault Note", isPrivate: true, readingProgress: 0.5 }),
    makeItem({ id: "priv-2", title: "Locked Folder Item", folderIsPrivate: true, readingProgress: null }),
    makeItem({ id: "priv-3", title: "Moving To Vault", transferTarget: "private", readingProgress: null }),
  ];

  assert.equal(isWidgetBookmarkPublic(items[0]), true);
  assert.equal(isWidgetBookmarkPublic(items[1]), false);
  assert.equal(isWidgetBookmarkPublic(items[2]), false);
  assert.equal(isWidgetBookmarkPublic(items[3]), false);

  const snapshot = buildWidgetSnapshot(items, DEPS, { nowMs: NOW_MS });
  assert.equal(snapshot.totalCount, 1);
  assert.equal(snapshot.unreadCount, 0);
  assert.deepEqual(
    snapshot.queueItems.map((item) => item.id),
    ["pub-1"]
  );
  assert.equal(snapshot.upNextArticle?.id, "pub-1");
  assert.equal(snapshot.upNextArticle?.badgeLabel, "CONTINUE READING · 35%");
});

test("Spotlight strictly selects articles and ignores YouTube, X, and GitHub links", () => {
  const items = [
    makeItem({
      id: "yt",
      title: "Conference Talk",
      domain: "youtube.com",
      originalUrl: "https://www.youtube.com/watch?v=abc123",
      wordCount: 1200,
      readingProgress: 0.4,
    }),
    makeItem({
      id: "xpost",
      title: "Short thread on design",
      domain: "x.com",
      originalUrl: "https://x.com/user/status/12345",
      wordCount: 80,
      readingProgress: null,
    }),
    makeItem({
      id: "gh",
      title: "microsoft/typescript",
      domain: "github.com",
      originalUrl: "https://github.com/microsoft/typescript",
      wordCount: 1800,
      readingProgress: 0.25,
    }),
  ];

  const nonArticleSnapshot = buildWidgetSnapshot(items, DEPS, { nowMs: NOW_MS });
  assert.equal(nonArticleSnapshot.upNextArticle, null);
  assert.equal(nonArticleSnapshot.totalCount, 3);
  assert.equal(nonArticleSnapshot.unreadCount, 1);

  const byId = new Map(nonArticleSnapshot.queueItems.map((row) => [row.id, row]));
  assert.equal(byId.get("yt")?.linkType, "video");
  assert.equal(byId.get("yt")?.progress, null);
  assert.equal(byId.get("yt")?.readTimeMinutes, null);
  assert.equal(byId.get("xpost")?.linkType, "post");
  assert.equal(byId.get("xpost")?.progress, null);
  assert.equal(byId.get("gh")?.linkType, "link");
  assert.equal(byId.get("gh")?.progress, null);

  const withArticle = buildWidgetSnapshot(
    [
      ...items,
      makeItem({
        id: "art-quick",
        title: "A Quick Guide to M3E",
        domain: "m3.material.io",
        originalUrl: "https://m3.material.io/blog/m3e",
        wordCount: 660,
        readingProgress: null,
      }),
    ],
    DEPS,
    { nowMs: NOW_MS }
  );

  assert.equal(withArticle.upNextArticle?.id, "art-quick");
  assert.equal(withArticle.upNextArticle?.badgeLabel, "QUICK READ");
  assert.equal(withArticle.upNextArticle?.readTimeMinutes, 3);
  assert.equal(withArticle.upNextArticle?.readerUri, "paperclip://read/art-quick");
});

test("Magazine Bento caps default snapshot to 4 public items with honest linkType fields", () => {
  const items = [
    makeItem({ id: "a1", title: "Long Read", wordCount: 1100, readingProgress: 0.42 }),
    makeItem({ id: "a2", title: "Unread Essay", wordCount: 440, readingProgress: 0 }),
    makeItem({ id: "v1", title: "Demo Video", domain: "youtu.be", originalUrl: "https://youtu.be/xyz", wordCount: 300, readingProgress: null }),
    makeItem({ id: "l1", title: "Docs", domain: "example.org", originalUrl: "https://example.org", wordCount: 40, readingProgress: null }),
    makeItem({ id: "a3", title: "Older Article", wordCount: 600, readingProgress: null }),
  ];

  const snapshot = buildWidgetSnapshot(items, DEPS, { nowMs: NOW_MS });
  assert.equal(snapshot.totalCount, 5);
  assert.equal(snapshot.unreadCount, 4);
  assert.equal(snapshot.queueItems.length, 4);

  const rowMap = new Map(snapshot.queueItems.map((row) => [row.id, row]));
  assert.equal(rowMap.get("a1")?.linkType, "article");
  assert.equal(rowMap.get("a1")?.readTimeMinutes, 5);
  assert.equal(rowMap.get("a1")?.progress, 0.42);
  assert.equal(rowMap.get("a1")?.openUri, "paperclip://open/a1");

  assert.equal(rowMap.get("v1")?.linkType, "video");
  assert.equal(rowMap.get("v1")?.readTimeMinutes, null);
  assert.equal(rowMap.get("v1")?.progress, null);

  assert.equal(rowMap.get("l1")?.linkType, "link");
  assert.equal(rowMap.get("l1")?.readTimeMinutes, null);
  assert.equal(rowMap.get("l1")?.progress, null);
});

test("Magazine Bento, Paperclip Dock, and Spotlight layout selectors cover all breakpoints cleanly", () => {
  // Magazine Bento: 4x3 / 4x4 / 4x5 / 3x3 -> 2x2 weighted grid (4 tiles)
  const bento4x3 = getMagazineBentoLayout(340, 250);
  assert.equal(bento4x3.mode, "grid2x2");
  assert.equal(bento4x3.rows, 2);
  assert.equal(bento4x3.cols, 2);
  assert.equal(bento4x3.maxTiles, 4);
  assert.equal(bento4x3.showUnreadPill, true);

  const bento3x3 = getMagazineBentoLayout(250, 240);
  assert.equal(bento3x3.mode, "grid2x2");
  assert.equal(bento3x3.maxTiles, 4);

  // Magazine Bento: short wide (4x2 / 3x2) -> 1x2 side-by-side (2 tall tiles)
  const bento4x2 = getMagazineBentoLayout(340, 175);
  assert.equal(bento4x2.mode, "row1x2");
  assert.equal(bento4x2.rows, 1);
  assert.equal(bento4x2.cols, 2);
  assert.equal(bento4x2.maxTiles, 2);

  const bento3x2 = getMagazineBentoLayout(240, 165);
  assert.equal(bento3x2.mode, "row1x2");
  assert.equal(bento3x2.maxTiles, 2);

  // Magazine Bento: narrow tall (width < 220, height >= 180) -> 2x1 vertical stack (2 tiles)
  const bentoNarrow = getMagazineBentoLayout(190, 260);
  assert.equal(bentoNarrow.mode, "col2x1");
  assert.equal(bentoNarrow.rows, 2);
  assert.equal(bentoNarrow.cols, 1);
  assert.equal(bentoNarrow.maxTiles, 2);
  assert.equal(bentoNarrow.showUnreadPill, false);
  const narrowAvailableH = 260 - bentoNarrow.padding * 2 - bentoNarrow.headerHeight - 8;
  assert.ok(bentoNarrow.tileHeightDp * 2 + bentoNarrow.gap <= narrowAvailableH);

  // Magazine Bento: ultra-compact narrow (180x110) -> single tile so stacked covers never clip
  const bentoUltraCompact = getMagazineBentoLayout(180, 110);
  assert.equal(bentoUltraCompact.mode, "single");
  assert.equal(bentoUltraCompact.rows, 1);
  assert.equal(bentoUltraCompact.maxTiles, 1);
  const compactAvailableH = 110 - bentoUltraCompact.padding * 2 - bentoUltraCompact.headerHeight - 8;
  assert.ok(bentoUltraCompact.tileHeightDp <= compactAvailableH);

  // Paperclip Dock: 2x2 square, 4x1 wide bar, 2x1 compact pill
  const dockSquare = getPaperclipDockLayout(160, 160);
  assert.equal(dockSquare.mode, "square");
  assert.equal(dockSquare.showSearch, true);
  assert.equal(dockSquare.showSavedCaption, true);

  const dockWide = getPaperclipDockLayout(330, 82);
  assert.equal(dockWide.mode, "wideBar");
  assert.equal(dockWide.showSearch, true);
  assert.equal(dockWide.showSavedCaption, false);

  const dockCompact = getPaperclipDockLayout(160, 74);
  assert.equal(dockCompact.mode, "compactPill");
  assert.equal(dockCompact.showSearch, false);
  assert.equal(dockCompact.showSavedCaption, false);

  // Editorial Spotlight: compact 2x2 hides watermark; wide 4x2 shows watermark
  const spotCompact = getSpotlightLayout(160, 150);
  assert.equal(spotCompact.isCompact, true);
  assert.equal(spotCompact.showWatermark, false);
  assert.equal(spotCompact.headlineMaxLines, 2);

  const spotWide = getSpotlightLayout(330, 165);
  assert.equal(spotWide.isCompact, false);
  assert.equal(spotWide.showWatermark, true);
  assert.equal(spotWide.headlineMaxLines, 3);
});

test("bitmap resize and budget helpers stay strictly Binder-safe across landscape and portrait images", () => {
  // Large landscape image clamped to 320px edge for Bento
  const bentoLandscape = computeWidgetImageResize(1920, 1080, BENTO_MAX_IMAGE_EDGE);
  assert.equal(bentoLandscape.width, 320);
  assert.equal(bentoLandscape.height, 180);

  // Large portrait image clamped to 320px edge for Bento
  const bentoPortrait = computeWidgetImageResize(1080, 1920, BENTO_MAX_IMAGE_EDGE);
  assert.equal(bentoPortrait.width, 180);
  assert.equal(bentoPortrait.height, 320);

  // Tiny image is not upscaled
  const tiny = computeWidgetImageResize(120, 90, BENTO_MAX_IMAGE_EDGE);
  assert.deepEqual(tiny, { width: 120, height: 90 });

  // Spotlight clamped to 640px edge
  const spotlight = computeWidgetImageResize(2400, 1200, SPOTLIGHT_MAX_IMAGE_EDGE);
  assert.equal(spotlight.width, 640);
  assert.equal(spotlight.height, 320);

  // Budget checks stay comfortably under Android's ~1MB Binder limit
  assert.ok(WIDGET_SAFE_TOTAL_BENTO_BYTES + SPOTLIGHT_MAX_IMAGE_BYTES < 400_000);
  assert.equal(isWidgetImageWithinBudget(32_000, BENTO_MAX_IMAGE_BYTES), true);
  assert.equal(isWidgetImageWithinBudget(0, BENTO_MAX_IMAGE_BYTES), false);
  assert.equal(isWidgetImageWithinBudget(BENTO_MAX_IMAGE_BYTES + 1, BENTO_MAX_IMAGE_BYTES), false);
});
