import assert from "node:assert/strict";
import { test } from "node:test";

import {
  paginate,
  splitLongTextBlock,
  stableBlockKey,
} from "../src/features/reader/utils/paginate.ts";
import {
  cleanExtractedText,
  stripHiddenElements,
} from "../src/features/reader/utils/cleanArticleHtml.ts";

test("empty article produces one empty page", () => {
  const pages = paginate([], 16, 360, 700, 1.6, 12, 0.52);
  assert.equal(pages.length, 1);
  assert.deepEqual(pages[0], { key: "page-0", blocks: [] });
});

test("long blocks split without losing text", () => {
  const block = {
    type: "paragraph",
    text: "one two three four five six seven eight nine ten",
  };
  const parts = splitLongTextBlock(block, 15);
  assert.ok(parts.length > 1);
  assert.equal(parts.map((part) => part.text).join(" "), block.text);
});

test("pagination splits content into multiple pages", () => {
  const blocks = Array.from({ length: 12 }, (_, index) => ({
    type: "paragraph",
    text: `Paragraph ${index} ${"word ".repeat(80)}`,
  }));
  const pages = paginate(blocks, 16, 360, 700, 1.6, 12, 0.52);
  assert.ok(pages.length > 1);
  assert.equal(pages[0].key, "page-0");
  assert.ok(pages.every((page) => page.blocks.length > 0));
});

test("images share a page with short text when space allows", () => {
  const blocks = [
    { type: "image", src: "https://example.com/a.jpg", alt: "A" },
    { type: "paragraph", text: "A short caption-sized sentence." },
  ];
  const pages = paginate(blocks, 16, 360, 700, 1.6, 12, 0.52);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].blocks.length, 2);
});

test("a following paragraph fills the remainder of an image/heading page", () => {
  const blocks = [
    { type: "image", src: "https://example.com/a.jpg", alt: "A" },
    { type: "heading", text: "Xreal One Pro AR glasses" },
    {
      type: "paragraph",
      text: "Who says you cannot travel with a big screen? ".repeat(8),
    },
  ];
  const pages = paginate(blocks, 16, 360, 800, 1.6, 12, 0.52);
  const paragraph = pages[0].blocks.find((block) => block.type === "paragraph");
  assert.ok(paragraph);
  assert.equal(blocks[2].text.startsWith(paragraph.text), true);
});



test("stable block keys are deterministic and occurrence-aware", () => {
  assert.equal(stableBlockKey("article", 0), stableBlockKey("article", 0));
  assert.notEqual(stableBlockKey("article", 0), stableBlockKey("article", 1));
  assert.notEqual(stableBlockKey("article", 0), stableBlockKey("other", 0));
});

test("Page 0 reserves explicit header height without losing text", () => {
  const blocks = [
    { type: "image", src: "https://example.com/hero.jpg", alt: "Hero photo caption" },
    {
      type: "paragraph",
      text: "The quick brown fox jumps over the lazy dog. ".repeat(40).trim(),
    },
  ];
  const pages = paginate(blocks, 18, 332, 620, 1.72, 16, 0.54, {
    headerHeight: 140,
    paddingTop: 12,
    paddingBottom: 12,
    imageHeight: 150,
    imageCaptionGap: 8,
    captionLineHeight: 16,
    captionFontSize: 11,
    quoteInsetWidth: 18,
    headingMarginTop: 18,
    safetyBuffer: 10,
  });
  assert.ok(pages.length >= 2);
  const joined = pages
    .flatMap((page) => page.blocks)
    .filter((block) => block.type === "paragraph")
    .map((block) => block.text)
    .join(" ");
  assert.equal(joined, blocks[1].text);
});

test("stripHiddenElements removes BBC external / visually-hidden / aria-hidden / hidden / inline hidden nodes", () => {
  const raw = [
    '<p>The minister wrote on <a href="https://x.com/example">X<span class="ssrcss-abc123-VisuallyHidden">, external</span></a>',
    '<span class="visually-hidden">, external link</span>',
    '<span class="sr-only">opens in new tab</span>',
    '<span class="u-hidden-visually">hidden hint</span>',
    '<span class="offscreen">skip me</span>',
    '<span aria-hidden="true"> • </span>',
    '<em hidden>secret note</em>',
    '<b style="color:red; display: none;">invisible</b>',
    '<span style="visibility:hidden">also invisible</span>',
    ' , that policy changes start tomorrow .</p>',
  ].join(" ");

  const stripped = stripHiddenElements(raw);
  const plainText = cleanExtractedText(stripped.replace(/<[^>]*>/g, " "));
  assert.equal(
    plainText,
    "The minister wrote on X, that policy changes start tomorrow."
  );
});

test("stripHiddenElements preserves legitimate figures and images", () => {
  const raw =
    '<div style="display:none"><figure><img src="https://example.com/a.jpg" alt="Photo" /><figcaption>Caption</figcaption></figure></div>' +
    '<figure aria-hidden="true"><img src="https://example.com/b.jpg" alt="Hero" /></figure>' +
    '<p>Story text <span class="visually-hidden">, external</span> continues.</p>';

  const stripped = stripHiddenElements(raw);
  assert.ok(stripped.includes("https://example.com/a.jpg"));
  assert.ok(stripped.includes("https://example.com/b.jpg"));
  assert.equal(stripped.includes(", external"), false);
  assert.equal(
    cleanExtractedText(stripped.replace(/<[^>]*>/g, " ")),
    "Caption Story text continues."
  );
});
