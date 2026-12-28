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
  countUnreadBookmarks,
  estimateReadTimeMinutes,
  filterHomeBookmarks,
  localDateKey,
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

test("buildSmartHeroDeck picks up to 2 Rediscover cards preferring image + extracted text and stays deterministic per date", () => {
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
  assert.equal(run1.cards.length, 2);
  assert.ok(run1.cards.every((card) => card.kind === "rediscover"));
  assert.ok(
    run1.cards.every(
      (card) => card.bookmark.previewImagePath && (card.bookmark.wordCount ?? 0) > 0
    )
  );
});

test("buildSmartHeroDeck includes Highlight Slip and deduplicates default All inbox", () => {
  const bookmarks = [
    makeBookmark({
      id: "continue",
      readingProgress: 0.5,
      readingUpdatedAt: 5_000,
      wordCount: 660,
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
  assert.ok(allFiltered.length > 0);
  assert.ok(
    allFiltered.every((b) => !heroBookmarkIds.has(b.id)),
    "Default All inbox must never repeat any bookmark featured in Smart Hero Deck"
  );
  // Newest unread (unread1) was skipped for Rediscover so it stays in Recently saved.
  assert.ok(allFiltered.some((b) => b.id === "unread1"));
  assert.ok(allFiltered.some((b) => b.id === "inbox-only"));

  const unreadFiltered = filterHomeBookmarks(bookmarks, "unread", heroBookmarkIds);
  assert.ok(unreadFiltered.some((b) => b.id === "unread1"));
  assert.ok(unreadFiltered.some((b) => b.id === "unread2"));

  const quickFiltered = filterHomeBookmarks(bookmarks, "quick", heroBookmarkIds);
  assert.deepEqual(
    quickFiltered.map((b) => b.id).sort(),
    ["continue", "highlighted", "inbox-only", "unread1", "unread2"].sort()
  );
  assert.equal(estimateReadTimeMinutes(1500), 7);
  assert.equal(countUnreadBookmarks(bookmarks), 4);
  assert.match(localDateKey(new Date(2026, 11, 26).getTime()), /^2026-12-26$/);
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
