import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";
import { getSegmentedItemRadius } from "../src/theme/segmentedList.ts";
import {
  getContainerRippleColor,
  getSurfaceRippleColor,
  hexLightness,
  mixHex,
} from "../src/theme/colorMath.ts";
import {
  DARK_SURFACE_BASE,
  amoledColors,
  darkColors,
  lightColors,
} from "../src/theme/colors.ts";
import {
  buildSmartHeroDeck,
  compareBookmarksByCreatedDesc,
  countUnreadBookmarks,
  estimateReadTimeMinutes,
  filterHomeBookmarks,
  localDateKey,
  normalizeTimestampMs,
} from "../src/features/home/smartHero.ts";

function makeBookmark(overrides) {
  return {
    id: "b1",
    title: "Article title",
    domain: "example.com",
    originalUrl: "https://example.com/article",
    previewImagePath: null,
    readingProgress: null,
    readingUpdatedAt: null,
    wordCount: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    ...overrides,
  };
}

test("getSegmentedItemRadius computes M3 Expressive corners accurately", () => {
  assert.deepEqual(getSegmentedItemRadius(0, 1), {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  });

  assert.deepEqual(getSegmentedItemRadius(0, 3), {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  });

  assert.deepEqual(getSegmentedItemRadius(1, 3), {
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  });

  assert.deepEqual(getSegmentedItemRadius(2, 3), {
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  });
});

test("buildSmartHeroDeck returns empty deck for empty library", () => {
  const { cards, heroBookmarkIds } = buildSmartHeroDeck([], []);
  assert.equal(cards.length, 0);
  assert.equal(heroBookmarkIds.size, 0);
});

test("buildSmartHeroDeck prioritizes most recently opened in-progress link as Continue reading", () => {
  const bookmarks = [
    makeBookmark({
      id: "finished",
      readingProgress: 0.95,
      readingUpdatedAt: 9_000,
    }),
    makeBookmark({
      id: "barely-started",
      readingProgress: 0.02,
      readingUpdatedAt: 8_000,
    }),
    makeBookmark({
      id: "older-in-progress",
      readingProgress: 0.4,
      readingUpdatedAt: 4_000,
      wordCount: 1100,
    }),
    makeBookmark({
      id: "latest-in-progress",
      readingProgress: 0.42,
      readingUpdatedAt: 7_000,
      wordCount: 880,
    }),
  ];

  const { cards, heroBookmarkIds } = buildSmartHeroDeck(bookmarks, [], {
    dateKey: "2026-12-26",
  });

  assert.equal(cards[0]?.kind, "continue");
  assert.equal(cards[0]?.bookmark.id, "latest-in-progress");
  assert.equal(cards[0]?.progressPercent, 42);
  assert.equal(cards[0]?.readTimeMinutes, 4);
  assert.ok(heroBookmarkIds.has("latest-in-progress"));
});

test("buildSmartHeroDeck fills up to 4 rich article cards deterministically per date", () => {
  const bookmarks = [
    makeBookmark({ id: "plain1", createdAt: 100 }),
    makeBookmark({ id: "imgOnly", previewImagePath: "a.jpg", createdAt: 200 }),
    makeBookmark({
      id: "rich1",
      previewImagePath: "r1.jpg",
      wordCount: 900,
      createdAt: 300,
    }),
    makeBookmark({
      id: "rich2",
      previewImagePath: "r2.jpg",
      wordCount: 1200,
      createdAt: 400,
    }),
    makeBookmark({
      id: "rich3",
      previewImagePath: "r3.jpg",
      wordCount: 1500,
      createdAt: 500,
    }),
    makeBookmark({
      id: "rich4",
      previewImagePath: "r4.jpg",
      wordCount: 600,
      createdAt: 600,
    }),
  ];

  const run1 = buildSmartHeroDeck(bookmarks, [], { dateKey: "2026-12-26" });
  const run2 = buildSmartHeroDeck(bookmarks, [], { dateKey: "2026-12-26" });

  assert.deepEqual(
    run1.cards.map((card) => card.key),
    run2.cards.map((card) => card.key)
  );
  assert.equal(run1.cards.length, 4);
  assert.equal(new Set(run1.cards.map((card) => card.bookmark.id)).size, 4);
  assert.ok(
    run1.cards.every(
      (card) => card.bookmark.previewImagePath && (card.bookmark.wordCount ?? 0) > 0
    )
  );
});

test("buildSmartHeroDeck includes Highlight Slip while Recently saved keeps all items in created_at DESC order", () => {
  const bookmarks = [
    makeBookmark({
      id: "continue",
      readingProgress: 0.5,
      readingUpdatedAt: 5_000,
      wordCount: 660,
      createdAt: 3_000,
    }),
    makeBookmark({
      id: "unread1",
      previewImagePath: "u1.jpg",
      wordCount: 1000,
      createdAt: 2_000,
    }),
    makeBookmark({
      id: "unread2",
      previewImagePath: "u2.jpg",
      wordCount: 440,
      createdAt: 1_500,
    }),
    makeBookmark({
      id: "highlighted",
      wordCount: 880,
      createdAt: 1_200,
    }),
    makeBookmark({
      id: "inbox-only",
      wordCount: 1100,
      createdAt: 1_100,
    }),
  ];

  const highlights = [
    {
      id: "h1",
      bookmarkId: "highlighted",
      bookmarkTitle: "Deep craft",
      bookmarkDomain: "craft.io",
      text: "Simplicity is about subtracting the obvious and adding the meaningful.",
      note: "Keep this in mind for Home.",
      color: "yellow",
      createdAt: 3_000,
    },
    {
      id: "private-ghost",
      bookmarkId: "not-in-public-list",
      bookmarkTitle: "Secret",
      bookmarkDomain: "secret.io",
      text: "Should never appear.",
      note: "",
      color: "pink",
      createdAt: 9_000,
    },
  ];

  const { cards, heroBookmarkIds } = buildSmartHeroDeck(bookmarks, highlights, {
    dateKey: "2026-12-26",
  });

  const highlightCard = cards.find((card) => card.kind === "highlight");
  assert.ok(highlightCard);
  assert.equal(highlightCard.highlight.id, "h1");
  assert.ok(heroBookmarkIds.has("highlighted"));

  const allFiltered = filterHomeBookmarks(bookmarks, "all", heroBookmarkIds);
  assert.deepEqual(
    allFiltered.map((b) => b.id),
    ["continue", "unread1", "unread2", "highlighted", "inbox-only"],
    "Recently saved (All) must NOT remove Continue reading or Hero Deck items"
  );

  const unreadFiltered = filterHomeBookmarks(bookmarks, "unread", heroBookmarkIds);
  assert.deepEqual(
    unreadFiltered.map((b) => b.id),
    ["unread1", "unread2", "highlighted", "inbox-only"]
  );

  const quickFiltered = filterHomeBookmarks(bookmarks, "quick", heroBookmarkIds);
  assert.deepEqual(
    quickFiltered.map((b) => b.id),
    ["continue", "unread1", "unread2", "highlighted", "inbox-only"]
  );
  assert.equal(estimateReadTimeMinutes(1500), 7);
  assert.equal(countUnreadBookmarks(bookmarks), 4);
  assert.match(localDateKey(new Date(2026, 11, 26).getTime()), /^2026-12-26$/);
});

test("Recently saved stays locked to created_at DESC, id DESC across interactions and save paths", () => {
  const initial = [
    makeBookmark({ id: "b-newest", createdAt: 5_000, updatedAt: 5_000, wordCount: 800 }),
    makeBookmark({ id: "b-2", createdAt: 4_000, updatedAt: 4_000, wordCount: 800 }),
    makeBookmark({ id: "b-3", createdAt: 3_000, updatedAt: 3_000, wordCount: 800 }),
    makeBookmark({ id: "b-4", createdAt: 2_000, updatedAt: 2_000, wordCount: 800 }),
    makeBookmark({ id: "b-5", createdAt: 1_000, updatedAt: 1_000, wordCount: 800 }),
  ];

  const expectedOrder = ["b-newest", "b-2", "b-3", "b-4", "b-5"];

  // Tap row #4 (index 3), bump reading progress + readingUpdatedAt, refresh preview (updatedAt).
  const afterInteraction = initial.map((item) =>
    item.id === "b-4"
      ? {
          ...item,
          readingProgress: 0.45,
          readingUpdatedAt: 99_999,
          updatedAt: 99_999,
          title: "Refreshed title",
          previewImagePath: "refreshed.jpg",
        }
      : item
  );

  const deck = buildSmartHeroDeck(afterInteraction, [], {
    dateKey: "2026-12-26",
  });
  assert.equal(deck.cards[0]?.kind, "continue");
  assert.equal(deck.cards[0]?.bookmark.id, "b-4");

  for (const filter of ["all", "unread", "quick"]) {
    const ids = filterHomeBookmarks(afterInteraction, filter, deck.heroBookmarkIds).map(
      (b) => b.id
    );
    if (filter === "unread") {
      assert.deepEqual(ids, ["b-newest", "b-2", "b-3", "b-5"]);
    } else {
      assert.deepEqual(ids, expectedOrder);
      assert.equal(ids[3], "b-4");
    }
  }

  // Accidental tap / near-zero progress must NOT churn Continue reading hero card.
  const barelyTapped = initial.map((item) =>
    item.id === "b-2"
      ? { ...item, readingProgress: 0.02, readingUpdatedAt: 123_456 }
      : item
  );
  const calmDeck = buildSmartHeroDeck(barelyTapped, [], { dateKey: "2026-12-26" });
  assert.ok(calmDeck.cards.every((card) => card.kind !== "continue"));

  // Save a new link (either in-app or Share Sheet — both write UTC epoch ms via createBookmark).
  const savedLater = [
    ...afterInteraction,
    makeBookmark({ id: "b-share-new", createdAt: 10_000, updatedAt: 10_000 }),
  ];
  // Even after background enrichment bumps updatedAt on an older item, newest save stays index 0.
  const afterEnrichment = savedLater.map((item) =>
    item.id === "b-5" ? { ...item, updatedAt: 500_000 } : item
  );
  assert.equal(
    filterHomeBookmarks(afterEnrichment, "all", deck.heroBookmarkIds)[0]?.id,
    "b-share-new"
  );

  // Mixed legacy timestamp formats normalize cleanly and tie-break by id DESC.
  assert.equal(normalizeTimestampMs("2026-12-26T00:00:00.000Z"), Date.parse("2026-12-26T00:00:00.000Z"));
  assert.equal(normalizeTimestampMs("2026-12-26 00:00:00"), Date.parse("2026-12-26T00:00:00Z"));
  assert.equal(normalizeTimestampMs("5000"), 5000);
  const mixed = [
    makeBookmark({ id: "a-tie", createdAt: 5_000 }),
    makeBookmark({ id: "b-tie", createdAt: "5000" }),
    makeBookmark({ id: "iso-new", createdAt: "2026-12-26T00:00:00.000Z" }),
  ].sort(compareBookmarksByCreatedDesc);
  assert.deepEqual(
    mixed.map((item) => item.id),
    ["iso-new", "b-tie", "a-tie"]
  );
});

test("save paths share canonical createBookmark timestamp and repositories sort by created_at DESC, id DESC", () => {
  const repoSource = readFileSync(
    new URL("../src/features/bookmarks/data/bookmarkRepository.ts", import.meta.url),
    "utf8"
  );
  const homeRepoSource = readFileSync(
    new URL("../src/features/home/data/homeRepository.ts", import.meta.url),
    "utf8"
  );
  const saveScreenSource = readFileSync(
    new URL("../src/features/save-link/screens/SaveLinkScreen.tsx", import.meta.url),
    "utf8"
  );
  const quickSaveSource = readFileSync(
    new URL("../src/features/save-link/services/quickSaveService.ts", import.meta.url),
    "utf8"
  );
  const shareOverlaySource = readFileSync(
    new URL("../src/features/save-link/components/ShareOverlayRoot.tsx", import.meta.url),
    "utf8"
  );

  // Both entry points converge on createBookmark (UTC epoch ms via Date.now()).
  assert.match(saveScreenSource, /createBookmark\(/);
  assert.match(quickSaveSource, /createBookmark\(/);
  assert.match(shareOverlaySource, /quickSaveLink\(/);
  assert.match(repoSource, /const now = Date\.now\(\);/);

  // No UPDATE statement mutates created_at.
  assert.doesNotMatch(repoSource, /SET[^;]*created_at\s*=/is);

  // Deterministic tie-breaker and private vault exclusion.
  assert.match(homeRepoSource, /ORDER BY b\.created_at DESC, b\.id DESC/);
  assert.match(homeRepoSource, /PUBLIC_BOOKMARKS_FILTER/);
  assert.match(repoSource, /b\.created_at DESC, b\.id DESC/);
});

test("mixHex blends endpoints and clamps ratios cleanly", () => {
  assert.equal(mixHex("#000000", "#FFFFFF", 0), "#000000");
  assert.equal(mixHex("#000000", "#FFFFFF", 1), "#FFFFFF");
  assert.equal(mixHex("#121314", "#C9BDE5", -0.5), "#121314");
  assert.equal(mixHex("#121314", "#C9BDE5", 2), "#C9BDE5");
  assert.equal(mixHex("#000000", "#FFFFFF", 0.5), "#808080");
});

test("non-AMOLED Dark surfaces use subtle accent-tinted charcoal while Light and AMOLED stay intact", () => {
  assert.equal(lightColors.canvas, "#FFFFFF");
  assert.equal(lightColors.surface, "#FFFFFF");
  assert.equal(lightColors.ripple, getSurfaceRippleColor("light"));

  assert.equal(amoledColors.canvas, "#000000");
  assert.equal(amoledColors.background, "#000000");
  assert.equal(amoledColors.ripple, getSurfaceRippleColor("dark"));

  assert.equal(darkColors.ripple, getSurfaceRippleColor("dark"));
  assert.equal(darkColors.surface, DARK_SURFACE_BASE.surface);
  assert.equal(darkColors.surfaceContainerLow, DARK_SURFACE_BASE.surfaceContainerLow);
  assert.equal(darkColors.surfaceContainer, DARK_SURFACE_BASE.surfaceContainer);
  assert.equal(darkColors.surfaceContainerHigh, DARK_SURFACE_BASE.surfaceContainerHigh);
  assert.equal(
    darkColors.surfaceContainerHighest,
    DARK_SURFACE_BASE.surfaceContainerHighest
  );

  // Sample all 6 accent primaries against the neutral charcoal ladder.
  const accentPrimaries = [
    "#C9BDE5", // violet
    "#E6B4AA", // coral
    "#B5CEBC", // moss
    "#A9C7D2", // ocean
    "#DCC795", // amber
    "#D8D2DE", // black
  ];

  for (const primary of accentPrimaries) {
    const surface = mixHex(DARK_SURFACE_BASE.surface, primary, 0.03);
    const low = mixHex(DARK_SURFACE_BASE.surfaceContainerLow, primary, 0.035);
    const container = mixHex(DARK_SURFACE_BASE.surfaceContainer, primary, 0.04);
    const high = mixHex(DARK_SURFACE_BASE.surfaceContainerHigh, primary, 0.045);
    const highest = mixHex(DARK_SURFACE_BASE.surfaceContainerHighest, primary, 0.045);

    assert.ok(hexLightness(surface) < hexLightness(low));
    assert.ok(hexLightness(low) < hexLightness(container));
    assert.ok(hexLightness(container) < hexLightness(high));
    assert.ok(hexLightness(high) < hexLightness(highest));
    assert.ok(hexLightness(surface) < 0.1);
  }

  assert.equal(getContainerRippleColor("#EFE9FA", 0.14), "rgba(239, 233, 250, 0.14)");
});

test("4 M3E shape tiles share balanced dark luminance band and Hero stays ripple-free", () => {
  const favoritesDark = "#3A242B";
  const uncategorizedDark = "#352F23";
  const privateDark = "#252C36";
  const allBookmarksViolet = mixHex(DARK_SURFACE_BASE.surfaceContainer, "#C9BDE5", 0.14);

  for (const hex of [allBookmarksViolet, favoritesDark, uncategorizedDark, privateDark]) {
    const l = hexLightness(hex);
    assert.ok(l >= 0.16 && l <= 0.26, `${hex} lightness ${l.toFixed(3)} out of balanced dark band`);
  }

  const shapeSource = readFileSync(
    new URL("../src/features/folders/components/CollectionShapeBadge.tsx", import.meta.url),
    "utf8"
  );
  assert.match(shapeSource, /<ClipPath id=\{clipId\}>/);
  assert.match(shapeSource, /Animated\.createAnimatedComponent\(Circle\)/);

  const heroSource = readFileSync(
    new URL("../src/features/home/components/HomeSmartHero.tsx", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(heroSource, /android_ripple|ExpressivePressable|ScalePressable/);

  const pressableSource = readFileSync(
    new URL("../src/shared/ui/ExpressivePressable.tsx", import.meta.url),
    "utf8"
  );
  assert.match(pressableSource, /foreground:\s*true/);
  assert.match(pressableSource, /borderless:\s*false/);
});
