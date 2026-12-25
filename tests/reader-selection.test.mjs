import assert from "node:assert/strict";
import { test } from "node:test";

import {
  adjustWordRange,
  buildSelectionPayload,
  computeHighlightToolbarTop,
  resolveBlockHighlightRanges,
  resolveWordIndexFromPoint,
  tokenizeWords,
} from "../src/features/reader/utils/selection.ts";

test("tokenizeWords preserves exact UTF-16 offsets", () => {
  const text = "Paperclip makes reading calm and focused.";
  const tokens = tokenizeWords(text);
  assert.equal(tokens.length, 6);
  for (const token of tokens) {
    assert.equal(text.slice(token.start, token.end), token.text);
  }
});

test("adjustWordRange extends outward and trims closer boundary", () => {
  assert.deepEqual(adjustWordRange({ startWord: 3, endWord: 3 }, 1, 8), {
    startWord: 1,
    endWord: 3,
  });
  assert.deepEqual(adjustWordRange({ startWord: 1, endWord: 3 }, 6, 8), {
    startWord: 1,
    endWord: 6,
  });
  // Inside [1, 6], index 2 is closer to 1 -> trims start to 2.
  assert.deepEqual(adjustWordRange({ startWord: 1, endWord: 6 }, 2, 8), {
    startWord: 2,
    endWord: 6,
  });
  // Inside [2, 6], index 5 is closer to 6 -> trims end to 5.
  assert.deepEqual(adjustWordRange({ startWord: 2, endWord: 6 }, 5, 8), {
    startWord: 2,
    endWord: 5,
  });
});

test("buildSelectionPayload returns exact partial substring", () => {
  const text = "Keep the exact phrase you want highlighted.";
  const tokens = tokenizeWords(text);
  const payload = buildSelectionPayload(text, tokens, 2, 3);
  assert.deepEqual(payload, {
    startOffset: 9,
    endOffset: 21,
    selectedText: "exact phrase",
  });
});

test("resolveWordIndexFromPoint uses measured text lines when available", () => {
  const text = "First line words here\nSecond line target word";
  const tokens = tokenizeWords(text);
  const lines = [
    { text: "First line words here", x: 0, y: 0, width: 200, height: 24 },
    { text: "Second line target word", x: 0, y: 26, width: 220, height: 24 },
  ];
  const hit = resolveWordIndexFromPoint(text, tokens, 140, 34, lines, {
    width: 300,
    fontSize: 18,
    lineHeight: 24,
    charWidthFactor: 0.54,
  });
  assert.equal(tokens[hit.wordIndex].text, "target");
  assert.equal(hit.lineTop, 26);
  assert.equal(hit.lineBottom, 50);
});

test("computeHighlightToolbarTop places above when room allows and below near top", () => {
  assert.equal(computeHighlightToolbarTop(220, 248, 640, 98, 10, 8), 112);
  assert.equal(computeHighlightToolbarTop(40, 68, 640, 98, 10, 8), 78);
});

test("resolveBlockHighlightRanges supports partial highlights and legacy full-paragraph highlights", () => {
  const text = "Alpha beta gamma delta epsilon";
  const segments = resolveBlockHighlightRanges(text, [
    { id: "partial-2", startOffset: 23, endOffset: 30, selectedText: "epsilon" },
    { id: "partial-1", startOffset: 6, endOffset: 10, selectedText: "beta" },
  ]);
  assert.equal(segments.length, 2);
  assert.equal(text.slice(segments[0].start, segments[0].end), "beta");
  assert.equal(text.slice(segments[1].start, segments[1].end), "epsilon");

  const legacy = resolveBlockHighlightRanges(text, [{ id: "legacy-1" }]);
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].start, 0);
  assert.equal(legacy[0].end, text.length);
});

test("resolveBlockHighlightRanges relocates partial highlight if selectedText shifted", () => {
  const text = "Intro prefix. Keep this exact idea.";
  const segments = resolveBlockHighlightRanges(text, [
    { id: "moved", startOffset: 0, endOffset: 15, selectedText: "this exact idea" },
  ]);
  assert.equal(segments.length, 1);
  assert.equal(text.slice(segments[0].start, segments[0].end), "this exact idea");
});

test("resolveBlockHighlightRanges splits containing highlight around interior partial highlight", () => {
  const text = "Alpha beta gamma";
  const segments = resolveBlockHighlightRanges(text, [
    { id: "outer" },
    { id: "inner", startOffset: 6, endOffset: 10, selectedText: "beta" },
  ]);
  assert.deepEqual(
    segments.map((s) => ({
      id: s.annotation.id,
      text: text.slice(s.start, s.end),
    })),
    [
      { id: "outer", text: "Alpha " },
      { id: "inner", text: "beta" },
      { id: "outer", text: " gamma" },
    ]
  );
});
