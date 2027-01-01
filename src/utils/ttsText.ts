export const TTS_SPEED_PRESETS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export const TTS_SPEED_CYCLE_ORDER = [1, 1.25, 1.5, 1.75, 2, 0.75] as const;

export function getNextTtsSpeed(currentRate: number): TtsSpeedPreset {
  const idx = TTS_SPEED_CYCLE_ORDER.findIndex(
    (preset) => Math.abs(preset - currentRate) < 0.01
  );
  if (idx === -1) {
    return 1;
  }
  return TTS_SPEED_CYCLE_ORDER[(idx + 1) % TTS_SPEED_CYCLE_ORDER.length];
}

export type TtsSpeedPreset = (typeof TTS_SPEED_PRESETS)[number];

export type SleepTimerMode = "off" | "10m" | "15m" | "30m" | "end";

export const SLEEP_TIMER_OPTIONS: { mode: SleepTimerMode; label: string; shortLabel: string; durationMs: number | null }[] = [
  { mode: "off", label: "Off", shortLabel: "Off", durationMs: null },
  { mode: "10m", label: "10 min", shortLabel: "10m", durationMs: 10 * 60 * 1000 },
  { mode: "15m", label: "15 min", shortLabel: "15m", durationMs: 15 * 60 * 1000 },
  { mode: "30m", label: "30 min", shortLabel: "30m", durationMs: 30 * 60 * 1000 },
  { mode: "end", label: "End of article", shortLabel: "End", durationMs: null },
];

/** Base conversational TTS reading rate at 1.0× speed. */
export const BASE_WORDS_PER_MINUTE = 170;

/** Target maximum length for a single run-on sentence chunk (strictly under Android's maxSpeechInputLength). */
export const DEFAULT_TTS_MAX_CHUNK_LENGTH = 340;

export type TtsBlockInput =
  | string
  | {
      text: string;
      blockKey?: string;
    };

export type TtsChunk = {
  index: number;
  text: string;
  paragraphIndex: number;
  sourceBlockKey?: string;
  sourceSnippet: string;
  charOffset: number;
  wordOffset: number;
  wordCount: number;
};

export type TtsChunkBuildResult = {
  chunks: TtsChunk[];
  totalChars: number;
  totalWords: number;
};

export type TtsVoiceCandidate = {
  identifier: string;
  name: string;
  language: string;
  quality?: string;
};

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
  middot: " ",
  bull: " ",
  copy: "©",
  reg: "®",
  trade: "™",
};

export function decodeHtmlEntities(input: string): string {
  if (!input || input.indexOf("&") === -1) {
    return input;
  }
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    })
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    })
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => {
      const mapped = NAMED_HTML_ENTITIES[name.toLowerCase()];
      return mapped !== undefined ? mapped : match;
    });
}

function urlToSpokenDomain(rawUrl: string): string {
  const trimmed = rawUrl.replace(/[.,;:!?)\]]+$/, "");
  const trailing = rawUrl.slice(trimmed.length);
  const match = trimmed.match(/^https?:\/\/(?:www\.)?([^/?#\s]+)/i);
  if (!match || !match[1]) {
    return trailing;
  }
  return `${match[1]}${trailing}`;
}

function looksLikeCodeBlock(text: string): boolean {
  const lines = text.split(/\r?\n/);
  if (lines.length < 3) {
    return false;
  }
  const codeLikeLines = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return false;
    return (
      /^(const|let|var|function|class|import|export|return|def|fn|pub|if|for|while|switch|try|catch|SELECT|INSERT|UPDATE|DELETE)\b/.test(
        trimmed
      ) ||
      /[;{}()=><]{2,}/.test(trimmed) ||
      /^\s{2,}\S/.test(line) ||
      /[;{}]$/.test(trimmed)
    );
  });
  return codeLikeLines.length >= 3 && text.length >= 80;
}

function stripHtmlForSpeech(input: string): string {
  if (!input || input.indexOf("<") === -1) {
    return input;
  }
  if (!/<\/?(?:[a-z][a-z0-9]*)\b[^>]*>/i.test(input)) {
    return input;
  }
  return input
    .replace(/<(script|style)(?=\s|>)[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<hr\s*\/?>/gi, ". ")
    // Insert a clean sentence/space boundary after block tags so headings and
    // adjacent paragraphs/quotes/list items are never glued together.
    .replace(
      /([^\s.!?…:;—–-])\s*<\/(?:h[1-6]|p|blockquote|li|figcaption|pre|div|tr)\s*>/gi,
      "$1. "
    )
    .replace(
      /<\/(?:h[1-6]|p|blockquote|li|ul|ol|figcaption|pre|figure|div|tr)\s*>/gi,
      " "
    )
    .replace(
      /<(?:h[1-6]|p|blockquote|li|ul|ol|figcaption|pre|figure|div|tr)(?=\s|>|\/)[^>]*>/gi,
      " "
    )
    .replace(/<[^>]+>/g, "");
}

/**
 * Cleans article text for natural TTS speech:
 * - Strips any raw HTML tags while inserting clean breaks across block tags
 * - Replaces fenced/long code blocks with "Code block skipped."
 * - Converts raw http(s) URLs to their clean domain
 * - Strips citation/footnote brackets like [1], [23], [edit]
 * - Decodes stray HTML entities
 * - Collapses redundant symbols and whitespace
 */
export function cleanSpeechText(
  raw: string,
  options?: { isHtml?: boolean }
): string {
  if (!raw) {
    return "";
  }

  // Strip HTML tags only when the caller explicitly passes HTML input so
  // decoded plain text containing literal angle brackets (e.g. `List<T>`)
  // is preserved verbatim for speech.
  let text = options?.isHtml
    ? decodeHtmlEntities(stripHtmlForSpeech(raw))
    : decodeHtmlEntities(raw);

  // Replace fenced code blocks (``` ... ``` or ~~~ ... ~~~).
  text = text.replace(/```[\s\S]*?```/g, " Code block skipped. ");
  text = text.replace(/~~~[\s\S]*?~~~/g, " Code block skipped. ");

  // Replace long standalone code blocks.
  if (looksLikeCodeBlock(text)) {
    return "Code block skipped.";
  }

  // Replace raw HTTP(S) URLs with spoken clean domain.
  text = text.replace(/https?:\/\/[^\s<>]+/gi, (match) => urlToSpokenDomain(match));

  // Strip Wikipedia/article footnote and editorial brackets.
  text = text.replace(
    /\[\s*(?:\d+(?:\s*[-–,]\s*\d+)*|edit|citation needed|note\s*\d+|clarification needed|verify|update|[a-z])\s*\]/gi,
    ""
  );

  // Strip inline markdown code backticks while preserving short token text.
  text = text.replace(/`([^`\n]{1,60})`/g, "$1");

  // Strip repeated decorative separators and stray pipes/hashes.
  text = text.replace(/[-_=*~]{3,}/g, " ");
  text = text.replace(/\|+/g, ", ");
  text = text.replace(/^[#>]+\s*/gm, "");

  // Normalize spacing around punctuation after bracket/symbol removals.
  text = text.replace(/\s+([.,;:!?])/g, "$1");
  text = text.replace(/\s+/g, " ").trim();

  // Deduplicate adjacent skipped cues.
  text = text.replace(/(?:Code block skipped\.\s*){2,}/g, "Code block skipped. ");

  return text;
}

const ABBREVIATIONS = new Set([
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "sen",
  "rep",
  "gov",
  "gen",
  "lt",
  "col",
  "sgt",
  "adm",
  "sr",
  "jr",
  "st",
  "vs",
  "inc",
  "ltd",
  "corp",
  "co",
  "etc",
  "e.g",
  "i.e",
  "fig",
  "no",
  "vol",
  "u.s",
  "u.k",
  "a.m",
  "p.m",
]);

function endsWithAbbreviation(segment: string): boolean {
  const match = segment.trim().match(/([A-Za-z.]+)\.$/);
  if (!match || !match[1]) {
    return false;
  }
  const token = match[1].toLowerCase();
  if (ABBREVIATIONS.has(token)) {
    return true;
  }
  // Single capital initial like "J."
  return /^[a-z]$/.test(token);
}

/** Splits cleaned text into individual sentences preserving punctuation. */
export function splitIntoSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return [];
  }

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (ch !== "." && ch !== "!" && ch !== "?" && ch !== "…") {
      continue;
    }

    // Consume trailing punctuation or closing quote/paren.
    let end = i + 1;
    while (
      end < normalized.length &&
      /[.!?…"”’')\]"]/.test(normalized[end] ?? "")
    ) {
      end += 1;
    }

    const atEnd = end >= normalized.length;
    const nextChar = normalized[end] ?? "";
    const followedBySpace = /\s/.test(nextChar);

    if (!atEnd && !followedBySpace) {
      continue;
    }

    const candidate = normalized.slice(start, end).trim();
    if (!candidate) {
      start = end;
      continue;
    }

    if (ch === "." && !atEnd && endsWithAbbreviation(candidate)) {
      continue;
    }

    sentences.push(candidate);
    start = end;
    while (start < normalized.length && /\s/.test(normalized[start] ?? "")) {
      start += 1;
    }
    i = Math.max(i, start - 1);
  }

  const tail = normalized.slice(start).trim();
  if (tail) {
    sentences.push(tail);
  }

  return sentences;
}

function safeUnicodeCut(text: string, maxLength: number): number {
  if (text.length <= maxLength) {
    return text.length;
  }
  let cut = Math.max(1, maxLength);
  const code = text.charCodeAt(cut - 1);
  // Avoid splitting a UTF-16 surrogate pair (high surrogate 0xD800-0xDBFF).
  if (code >= 0xd800 && code <= 0xdbff) {
    cut = cut > 1 ? cut - 1 : Math.min(text.length, 2);
  }
  return cut;
}

function splitLongText(text: string, maxLength: number): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > maxLength) {
    // Prefer clause boundary (; , — -) near the upper half of the budget, then word boundary.
    const minCut = Math.floor(maxLength * 0.4);
    const slice = rest.slice(0, maxLength);
    let cut = -1;
    for (const sep of ["; ", ", ", " — ", " - "]) {
      const idx = slice.lastIndexOf(sep);
      if (idx >= minCut && idx + sep.length > cut) {
        cut = idx + sep.length;
      }
    }
    if (cut < minCut) {
      cut = slice.lastIndexOf(" ");
    }
    if (cut <= 0) {
      // Unspaced text (e.g. CJK or oversized token): prefer CJK punctuation in
      // [minCut, maxLength), otherwise enforce maxLength at a Unicode-safe boundary.
      for (const sep of ["。", "！", "？", "；", "，", "、", "："]) {
        const idx = slice.lastIndexOf(sep);
        if (idx >= minCut && idx + sep.length > cut) {
          cut = idx + sep.length;
        }
      }
    }
    if (cut <= 0) {
      cut = safeUnicodeCut(rest, maxLength);
    }
    const piece = rest.slice(0, cut).trim();
    if (piece) {
      parts.push(piece);
    }
    rest = rest.slice(cut).trim();
  }
  if (rest) {
    parts.push(rest);
  }
  return parts;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

/**
 * Returns the complete, untruncated matchable source snippet for the chunk so
 * Reader DOM highlighting spans the full sentence without mid-word cutoffs.
 */
function buildSourceSnippet(rawText: string, chunkText: string): string {
  const cleanRaw = decodeHtmlEntities(rawText).replace(/\s+/g, " ").trim();
  if (!cleanRaw || chunkText === "Code block skipped.") {
    return "";
  }
  const normalizedChunk = chunkText.replace(/\s+/g, " ").trim();
  const anchorWords = normalizedChunk.split(" ").slice(0, 5).join(" ");
  if (anchorWords) {
    const startIdx = cleanRaw.toLowerCase().indexOf(anchorWords.toLowerCase());
    if (startIdx >= 0) {
      const chunkWords = normalizedChunk.split(" ");
      if (chunkWords.length >= 4) {
        const tailAnchor = chunkWords.slice(-4).join(" ").toLowerCase();
        const searchEnd = Math.min(
          cleanRaw.length,
          startIdx + Math.ceil(normalizedChunk.length * 1.45) + 40
        );
        const tailIdx = cleanRaw
          .toLowerCase()
          .indexOf(tailAnchor, startIdx + anchorWords.length - 1);
        if (tailIdx >= 0 && tailIdx + tailAnchor.length <= searchEnd) {
          let endIdx = tailIdx + tailAnchor.length;
          while (endIdx < cleanRaw.length && /[.!?…"”’')\]"]/.test(cleanRaw[endIdx] ?? "")) {
            endIdx += 1;
          }
          return cleanRaw.slice(startIdx, endIdx).trim();
        }
      }
      return cleanRaw
        .slice(startIdx, startIdx + normalizedChunk.length)
        .trim();
    }
  }
  return normalizedChunk;
}

/**
 * Splits article paragraphs/blocks into single-sentence speech-ready chunks
 * preserving paragraph boundaries and untruncated text for exact DOM matching.
 * Run-on sentences longer than `maxLength` (default 340 chars) split strictly
 * on clause or word boundaries — never mid-word.
 */
export function buildTtsChunks(
  inputs: TtsBlockInput[],
  maxLength = DEFAULT_TTS_MAX_CHUNK_LENGTH
): TtsChunkBuildResult {
  const limit = Math.max(120, Math.min(420, Math.floor(maxLength)));
  const chunks: TtsChunk[] = [];
  let charOffset = 0;
  let wordOffset = 0;

  const pushChunk = (
    text: string,
    paragraphIndex: number,
    rawText: string,
    sourceBlockKey?: string
  ) => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    const wordCount = countWords(trimmed);
    chunks.push({
      index: chunks.length,
      text: trimmed,
      paragraphIndex,
      sourceBlockKey,
      sourceSnippet: buildSourceSnippet(rawText, trimmed),
      charOffset,
      wordOffset,
      wordCount,
    });
    charOffset += trimmed.length;
    wordOffset += wordCount;
  };

  for (let pIndex = 0; pIndex < inputs.length; pIndex += 1) {
    const entry = inputs[pIndex];
    const rawText = typeof entry === "string" ? entry : entry.text;
    const sourceBlockKey = typeof entry === "string" ? undefined : entry.blockKey;
    const cleaned = cleanSpeechText(rawText);
    if (!cleaned) {
      continue;
    }

    const sentences = splitIntoSentences(cleaned);
    for (const sentence of sentences) {
      if (sentence.length > limit) {
        const pieces = splitLongText(sentence, limit);
        for (const piece of pieces) {
          pushChunk(piece, pIndex, rawText, sourceBlockKey);
        }
      } else {
        pushChunk(sentence, pIndex, rawText, sourceBlockKey);
      }
    }
  }

  return {
    chunks,
    totalChars: Math.max(1, charOffset),
    totalWords: wordOffset,
  };
}

export function clampTtsRate(rate: number): number {
  if (!Number.isFinite(rate)) {
    return 1;
  }
  const nearest = TTS_SPEED_PRESETS.reduce((best, preset) =>
    Math.abs(preset - rate) < Math.abs(best - rate) ? preset : best
  );
  return nearest;
}

export function formatSpeedLabel(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded.toFixed(1) : rounded}×`;
}

export function estimateSpeechDurationSeconds(
  wordCount: number,
  rate = 1
): number {
  if (wordCount <= 0) {
    return 0;
  }
  const safeRate = Math.max(0.5, Math.min(3, rate || 1));
  return (wordCount / (BASE_WORDS_PER_MINUTE * safeRate)) * 60;
}

/**
 * Computes smooth 0..1 progress, elapsed seconds, remaining seconds, and total
 * duration adjusted for the active playback speed.
 */
export function getPlaybackTimings(
  chunks: TtsChunk[],
  totalChars: number,
  totalWords: number,
  currentChunkIndex: number,
  charInChunk: number,
  rate: number
): {
  progress: number;
  elapsedSec: number;
  remainingSec: number;
  totalSec: number;
} {
  const totalSec = estimateSpeechDurationSeconds(totalWords, rate);
  if (chunks.length === 0 || totalChars <= 0) {
    return { progress: 0, elapsedSec: 0, remainingSec: totalSec, totalSec };
  }

  const safeIndex = Math.max(0, Math.min(chunks.length - 1, currentChunkIndex));
  const chunk = chunks[safeIndex];
  const clampedChar = Math.max(0, Math.min(chunk.text.length, charInChunk));
  const currentChar = chunk.charOffset + clampedChar;
  const progress = Math.max(0, Math.min(1, currentChar / Math.max(1, totalChars)));

  const chunkFraction =
    chunk.text.length > 0 ? clampedChar / chunk.text.length : 0;
  const wordsSpoken = chunk.wordOffset + chunk.wordCount * chunkFraction;
  const elapsedSec = Math.min(totalSec, estimateSpeechDurationSeconds(wordsSpoken, rate));
  const remainingSec = Math.max(0, totalSec - elapsedSec);

  return { progress, elapsedSec, remainingSec, totalSec };
}

/** Maps a scrubber fraction (0..1) to the corresponding chunk index and char offset. */
export function fractionToChunkPosition(
  chunks: TtsChunk[],
  totalChars: number,
  fraction: number
): { chunkIndex: number; charOffsetInChunk: number } {
  if (chunks.length === 0) {
    return { chunkIndex: 0, charOffsetInChunk: 0 };
  }
  const clamped = Math.max(0, Math.min(1, fraction));
  if (clamped >= 1) {
    const last = chunks[chunks.length - 1];
    return { chunkIndex: last.index, charOffsetInChunk: 0 };
  }
  const targetChar = Math.round(clamped * Math.max(1, totalChars - 1));
  for (let i = chunks.length - 1; i >= 0; i -= 1) {
    const chunk = chunks[i];
    if (chunk.charOffset <= targetChar) {
      return {
        chunkIndex: i,
        charOffsetInChunk: Math.max(
          0,
          Math.min(chunk.text.length - 1, targetChar - chunk.charOffset)
        ),
      };
    }
  }
  return { chunkIndex: 0, charOffsetInChunk: 0 };
}

export function formatTimeMMSS(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatTimeLeftShort(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe <= 0) {
    return "Done";
  }
  if (safe < 60) {
    return "<1m left";
  }
  const totalMins = Math.ceil(safe / 60);
  if (totalMins < 60) {
    return `${totalMins}m left`;
  }
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs}h ${mins}m left` : `${hrs}h left`;
}

export function formatSleepCountdown(
  remainingMs: number | null,
  mode: SleepTimerMode
): string | null {
  if (mode === "off") {
    return null;
  }
  if (mode === "end") {
    return "End of article";
  }
  if (remainingMs === null || remainingMs <= 0) {
    return "0:00";
  }
  return formatTimeMMSS(Math.ceil(remainingMs / 1000));
}

export function isEnhancedVoice(voice: Pick<TtsVoiceCandidate, "quality">): boolean {
  return String(voice.quality ?? "").toLowerCase() === "enhanced";
}

function getBaseLang(language: string): string {
  return (language || "").toLowerCase().split(/[-_]/)[0] ?? "";
}

/**
 * Returns true when a voice matches either the device locale's base language
 * or English (`en-*`). Used to keep the Voice Picker snappy by default.
 */
export function isPreferredLocaleVoice(
  voice: Pick<TtsVoiceCandidate, "language">,
  preferredLocale = "en-US"
): boolean {
  const voiceBase = getBaseLang(voice.language);
  const prefBase = getBaseLang(preferredLocale);
  return (Boolean(prefBase) && voiceBase === prefBase) || voiceBase === "en";
}

/**
 * Filters a sorted voice list down to the preferred locale + English voices.
 */
export function filterPreferredLocaleVoices<T extends TtsVoiceCandidate>(
  voices: T[],
  preferredLocale = "en-US"
): T[] {
  const filtered = voices.filter((voice) =>
    isPreferredLocaleVoice(voice, preferredLocale)
  );
  return filtered.length > 0 ? filtered : voices;
}

/**
 * Filters and sorts installed TTS voices so the preferred/English locale and
 * Enhanced quality voices surface at the top.
 */
export function sortAndFilterVoices<T extends TtsVoiceCandidate>(
  voices: T[],
  preferredLocale = "en-US"
): T[] {
  const seen = new Set<string>();
  const clean = voices.filter((voice) => {
    if (!voice || !voice.identifier || seen.has(voice.identifier)) {
      return false;
    }
    seen.add(voice.identifier);
    return true;
  });

  const prefLower = preferredLocale.toLowerCase();
  const prefBase = getBaseLang(preferredLocale);

  const scoreLocale = (lang: string) => {
    const l = (lang || "").toLowerCase();
    if (l === prefLower) return 0;
    if (prefBase && getBaseLang(l) === prefBase) return 1;
    if (getBaseLang(l) === "en") return 2;
    return 3;
  };

  return clean.sort((a, b) => {
    const locDiff = scoreLocale(a.language) - scoreLocale(b.language);
    if (locDiff !== 0) return locDiff;

    const enhDiff = Number(isEnhancedVoice(b)) - Number(isEnhancedVoice(a));
    if (enhDiff !== 0) return enhDiff;

    const aLocal = /local/i.test(a.identifier) ? 0 : 1;
    const bLocal = /local/i.test(b.identifier) ? 0 : 1;
    if (aLocal !== bLocal) return aLocal - bLocal;

    const langCmp = (a.language || "").localeCompare(b.language || "");
    if (langCmp !== 0) return langCmp;
    return (a.name || a.identifier).localeCompare(b.name || b.identifier);
  });
}

/** Produces a readable display label for Android/iOS voice identifiers. */
export function formatVoiceDisplayName(voice: TtsVoiceCandidate): string {
  const rawName = (voice.name || voice.identifier || "").trim();
  if (!rawName) {
    return "Default voice";
  }
  const locale = (voice.language || "").replace("_", "-");
  // Android Google TTS voice names look like "en-us-x-tpf-local" or "en-gb-x-gba-network".
  const androidMatch = rawName.match(/^([a-z]{2,3}-[a-z]{2,4})-(?:x-)?([a-z0-9]+)(?:-(local|network))?$/i);
  if (androidMatch) {
    const variant = androidMatch[2].toUpperCase();
    const isNet = androidMatch[3]?.toLowerCase() === "network";
    return `${variant}${isNet ? " (Cloud)" : ""} · ${locale || androidMatch[1]}`;
  }
  if (/^([a-z]{2,3}-[a-z]{2,4})-language$/i.test(rawName)) {
    return `System · ${locale}`;
  }
  return rawName;
}
