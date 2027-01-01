import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildTtsChunks,
  cleanSpeechText,
  decodeHtmlEntities,
  estimateSpeechDurationSeconds,
  filterPreferredLocaleVoices,
  formatSleepCountdown,
  formatSpeedLabel,
  formatTimeLeftShort,
  formatTimeMMSS,
  formatVoiceDisplayName,
  fractionToChunkPosition,
  getNextTtsSpeed,
  getPlaybackTimings,
  sortAndFilterVoices,
  splitIntoSentences,
} from "../src/utils/ttsText.ts";
import {
  buildReaderClearTtsHighlightScript,
  buildReaderDocumentHtml,
  buildReaderFollowTtsScript,
  buildReaderSetTtsHighlightScript,
} from "../src/features/reader/utils/readerWebViewHtml.ts";

test("decodeHtmlEntities handles named, decimal, and hex entities", () => {
  assert.equal(
    decodeHtmlEntities("AT&amp;T &mdash; &quot;smart&#39;s&quot; &#x2026; &nbsp;test"),
    'AT&T — "smart\'s" …  test'
  );
});

test("cleanSpeechText strips URLs to domains, removes citations, and skips code blocks", () => {
  const input =
    "Visit https://www.example.com/posts/deep-dive?ref=123 [1][23] for details [edit]. " +
    "Here is code: ```js\nconst x = 1;\nconsole.log(x);\n``` End.";
  const cleaned = cleanSpeechText(input);
  assert.equal(cleaned.includes("https://"), false);
  assert.equal(cleaned.includes("example.com"), true);
  assert.equal(cleaned.includes("[1]"), false);
  assert.equal(cleaned.includes("[23]"), false);
  assert.equal(cleaned.includes("[edit]"), false);
  assert.equal(cleaned.includes("Code block skipped."), true);
  assert.equal(cleaned.includes("const x = 1"), false);
});

test("cleanSpeechText replaces long multiline code blocks with spoken cue", () => {
  const codeBlock = [
    "import { foo } from './foo';",
    "export function run(value) {",
    "  const next = foo(value);",
    "  return next * 2;",
    "}",
  ].join("\n");
  assert.equal(cleanSpeechText(codeBlock), "Code block skipped.");
});

test("splitIntoSentences respects abbreviations and punctuation", () => {
  const sentences = splitIntoSentences(
    'Dr. Smith and Sen. Mark Warner flew to the U.S. at 1:25 a.m. today. "It took 6 hours!" Did he rest? Yes.'
  );
  assert.equal(sentences.length, 4);
  assert.equal(
    sentences[0],
    "Dr. Smith and Sen. Mark Warner flew to the U.S. at 1:25 a.m. today."
  );
  assert.equal(sentences[1], '"It took 6 hours!"');
  assert.equal(sentences[3], "Yes.");
});

test("buildTtsChunks emits single-sentence untruncated chunks without mid-word cutoffs", () => {
  const quote =
    '"The Trump administration owes Congress and the American people an immediate explanation of the intelligence underpinning these strikes, the nature and imminence of any specific threat to the United States, and a legal basis for this military action," said Virginia Sen. Mark Warner, the incoming chairman of the Senate Intelligence Committee.';
  const longPara =
    `"We've seen in Ukraine how lethal and dangerous drone warfare can be, and it's completely intolerable that a hostile regime would develop and position these weapons within immediate striking distance of American soil," he said. ${quote}`;
  const { chunks, totalChars, totalWords } = buildTtsChunks(
    [
      { text: longPara, blockKey: "b-1" },
      { text: "A short closing paragraph with https://news.ycombinator.com/item?id=1.", blockKey: "b-2" },
    ],
    340
  );

  assert.ok(chunks.length >= 3);
  assert.ok(totalChars > 0);
  assert.ok(totalWords > 80);
  // First sentence is 206 chars — MUST NOT be sliced at 96 chars!
  assert.ok(chunks[0].sourceSnippet.includes("intolerable"));
  assert.ok(chunks[0].sourceSnippet.includes("American soil"));
  assert.equal(chunks[0].sourceSnippet.endsWith("he said."), true);
  // Long quote sentence > 340 chars splits cleanly on clause/word boundary, never mid-word.
  for (const chunk of chunks) {
    assert.ok(chunk.text.length <= 340, `Chunk exceeded 340 chars: ${chunk.text.length}`);
    assert.equal(/\bintole$/.test(chunk.sourceSnippet), false);
    assert.equal(chunk.sourceSnippet.length > 0, true);
  }
  assert.equal(chunks[0].sourceBlockKey, "b-1");
  assert.equal(chunks[chunks.length - 1].sourceBlockKey, "b-2");
  assert.ok(chunks[chunks.length - 1].text.includes("news.ycombinator.com"));
  assert.equal(chunks[chunks.length - 1].text.includes("https://"), false);
});

test("speed-adjusted timing math and chunk progress mapping are accurate", () => {
  const { chunks, totalChars, totalWords } = buildTtsChunks([
    "One two three four five six seven eight nine ten.",
    "Eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
  ]);
  const sec1x = estimateSpeechDurationSeconds(totalWords, 1);
  const sec2x = estimateSpeechDurationSeconds(totalWords, 2);
  assert.ok(Math.abs(sec1x / 2 - sec2x) < 0.01);

  const mid = getPlaybackTimings(chunks, totalChars, totalWords, 0, Math.floor(chunks[0].text.length / 2), 1.25);
  assert.ok(mid.progress > 0.1 && mid.progress < 0.9);
  assert.ok(mid.elapsedSec > 0 && mid.remainingSec > 0);
  assert.ok(Math.abs(mid.elapsedSec + mid.remainingSec - mid.totalSec) < 0.05);

  const mapped = fractionToChunkPosition(chunks, totalChars, 0.75);
  assert.ok(mapped.chunkIndex >= 0 && mapped.chunkIndex < chunks.length);

  assert.equal(formatTimeMMSS(42), "0:42");
  assert.equal(formatTimeMMSS(125), "2:05");
  assert.equal(formatTimeLeftShort(45), "<1m left");
  assert.equal(formatTimeLeftShort(125), "3m left");
  assert.equal(formatSpeedLabel(1), "1.0×");
  assert.equal(formatSpeedLabel(1.25), "1.25×");
  assert.equal(getNextTtsSpeed(1), 1.25);
  assert.equal(getNextTtsSpeed(1.25), 1.5);
  assert.equal(getNextTtsSpeed(1.5), 1.75);
  assert.equal(getNextTtsSpeed(1.75), 2);
  assert.equal(getNextTtsSpeed(2), 0.75);
  assert.equal(getNextTtsSpeed(0.75), 1);
  assert.equal(formatSleepCountdown(null, "off"), null);
  assert.equal(formatSleepCountdown(null, "end"), "End of article");
  assert.equal(formatSleepCountdown(90_000, "10m"), "1:30");
});

test("sortAndFilterVoices surfaces preferred locale and Enhanced voices first", () => {
  const sorted = sortAndFilterVoices(
    [
      { identifier: "fr-fr-std", name: "fr-fr-x-fra-local", language: "fr-FR", quality: "Default" },
      { identifier: "en-gb-enh", name: "en-gb-x-gba-local", language: "en-GB", quality: "Enhanced" },
      { identifier: "en-us-std", name: "en-us-x-sfg-local", language: "en-US", quality: "Default" },
      { identifier: "en-us-enh", name: "en-us-x-tpf-local", language: "en-US", quality: "Enhanced" },
      { identifier: "en-us-enh", name: "duplicate", language: "en-US", quality: "Enhanced" },
    ],
    "en-US"
  );
  assert.equal(sorted.length, 4);
  assert.equal(sorted[0].identifier, "en-us-enh");
  assert.equal(sorted[1].identifier, "en-us-std");
  assert.equal(sorted[2].identifier, "en-gb-enh");
  assert.equal(sorted[3].identifier, "fr-fr-std");
  assert.equal(formatVoiceDisplayName(sorted[0]), "TPF · en-US");

  const preferred = filterPreferredLocaleVoices(sorted, "en-US");
  assert.equal(preferred.length, 3);
  assert.equal(preferred.some((v) => v.identifier === "fr-fr-std"), false);
});

test("cleanSpeechText inserts clean breaks across block tags and strips inline HTML only when isHtml is true", () => {
  const htmlInput =
    "<h2>The Nightingale</h2><p>It was an <strong><em>unforgettable</em></strong> night</p><blockquote>We kept rolling</blockquote><ul><li>Scene one</li><li>Scene two</li></ul>";
  const cleaned = cleanSpeechText(htmlInput, { isHtml: true });
  assert.equal(cleaned.includes("<"), false);
  assert.equal(cleaned.includes(">"), false);
  assert.equal(
    cleaned,
    "The Nightingale. It was an unforgettable night. We kept rolling. Scene one. Scene two."
  );

  // Plain-text inputs must preserve literal angle brackets and generics.
  assert.equal(cleanSpeechText("Score was 5 < 10 and 20 > 15."), "Score was 5 < 10 and 20 > 15.");
  assert.equal(cleanSpeechText("Use List<T> here"), "Use List<T> here");
});

test("Reader WebView HTML includes isolated TTS highlight bridge and dynamic bottom padding", () => {
  const html = buildReaderDocumentHtml({
    title: "TTS Test",
    domain: "example.com",
    wordCount: 100,
    blocks: [
      { type: "paragraph", text: "Hello spoken world.", blockKey: "b-0", legacyKey: "p:hello" },
    ],
    style: {
      background: "black",
      font: "sans",
      fontSize: 16,
      lineHeightMultiplier: 1.5,
      paragraphSpacing: 16,
      width: "standard",
      align: "left",
      paginate: false,
      viewportWidth: 390,
      viewportHeight: 720,
      ttsAccentBg: "rgba(181, 206, 188, 0.24)",
      ttsBottomPadding: 76,
    },
    highlights: [],
  });

  assert.ok(html.includes("--tts-pad-bottom: 76px;"));
  assert.ok(html.includes("--tts-bg: rgba(181, 206, 188, 0.24);"));
  assert.ok(html.includes("mark.pc-tts"));
  assert.ok(html.includes("window.__paperclipSetTtsHighlight"));
  assert.ok(html.includes("window.__paperclipClearTtsHighlight"));
  assert.ok(html.includes("window.__paperclipFollowTts"));
  assert.ok(html.includes("ttsFollowState"));

  assert.ok(buildReaderSetTtsHighlightScript({ blockKey: "b-0", snippet: "Hello spoken" }).endsWith("true;"));
  assert.ok(buildReaderClearTtsHighlightScript().endsWith("true;"));
  assert.ok(buildReaderFollowTtsScript().endsWith("true;"));
});
