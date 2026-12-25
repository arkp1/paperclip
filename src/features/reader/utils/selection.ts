export type WordToken = {
  index: number;
  start: number;
  end: number;
  text: string;
};

export type TextLayoutLineMetric = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type HighlightRangeInput = {
  id: string;
  startOffset?: number;
  endOffset?: number;
  selectedText?: string;
};

export type ResolvedHighlightSegment<T extends HighlightRangeInput> = {
  start: number;
  end: number;
  annotation: T;
};

/**
 * Splits a paragraph into whitespace-delimited word tokens while preserving
 * exact UTF-16 character offsets into the original text.
 */
export function tokenizeWords(text: string): WordToken[] {
  const tokens: WordToken[] = [];
  const pattern = /\S+/g;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pattern.exec(text))) {
    tokens.push({
      index,
      start: match.index,
      end: match.index + match[0].length,
      text: match[0],
    });
    index += 1;
  }

  return tokens;
}

/**
 * Finds the token closest to a UTF-16 character offset.
 */
export function findWordIndexForOffset(
  tokens: WordToken[],
  offset: number
): number {
  if (tokens.length === 0) {
    return 0;
  }
  const clamped = Math.max(0, offset);
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (clamped >= token.start && clamped <= token.end) {
      return i;
    }
    if (clamped < token.start) {
      if (i === 0) {
        return 0;
      }
      const prev = tokens[i - 1];
      return clamped - prev.end <= token.start - clamped ? i - 1 : i;
    }
  }
  return tokens.length - 1;
}

/**
 * Maps a long-press coordinate relative to a paragraph Text node to the word
 * under the user's finger, preferring measured `onTextLayout` line metrics.
 */
export function resolveWordIndexFromPoint(
  text: string,
  tokens: WordToken[],
  locationX: number,
  locationY: number,
  lines: TextLayoutLineMetric[] | undefined,
  fallback: {
    width: number;
    fontSize: number;
    lineHeight: number;
    charWidthFactor: number;
  }
): {
  wordIndex: number;
  lineTop: number;
  lineBottom: number;
} {
  if (tokens.length === 0) {
    return { wordIndex: 0, lineTop: 0, lineBottom: fallback.lineHeight };
  }

  if (lines && lines.length > 0) {
    let bestLineIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    let cursor = 0;
    const lineStarts: number[] = [];

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineText = line.text;
      const trimmedLine = lineText.trimStart();
      const leadingSpaces = lineText.length - trimmedLine.length;
      const searchSlice = trimmedLine.trimEnd();
      let foundAt = searchSlice.length > 0 ? text.indexOf(searchSlice, cursor) : cursor;
      if (foundAt < 0) {
        foundAt = cursor;
      }
      const lineStart = Math.max(0, foundAt - leadingSpaces);
      lineStarts.push(lineStart);
      cursor = Math.max(cursor, foundAt + searchSlice.length);

      const lineTop = line.y;
      const lineBottom = line.y + Math.max(line.height, fallback.lineHeight);
      if (locationY >= lineTop && locationY <= lineBottom) {
        bestLineIndex = i;
        bestDistance = 0;
        break;
      }
      const dist =
        locationY < lineTop ? lineTop - locationY : locationY - lineBottom;
      if (dist < bestDistance) {
        bestDistance = dist;
        bestLineIndex = i;
      }
    }

    const activeLine = lines[bestLineIndex];
    const lineStart = lineStarts[bestLineIndex] ?? 0;
    const lineLen = Math.max(0, activeLine.text.length);
    const lineWidth = Math.max(1, activeLine.width);
    const ratio = Math.max(0, Math.min(1, (locationX - activeLine.x) / lineWidth));
    const estimatedOffset = Math.min(
      text.length,
      lineStart + Math.round(ratio * lineLen)
    );
    const lineTop = activeLine.y;
    const lineBottom =
      activeLine.y + Math.max(activeLine.height, fallback.lineHeight);

    return {
      wordIndex: findWordIndexForOffset(tokens, estimatedOffset),
      lineTop,
      lineBottom,
    };
  }

  // Fallback estimate when onTextLayout metrics are not yet cached.
  const safeLineHeight = Math.max(16, fallback.lineHeight);
  const safeWidth = Math.max(120, fallback.width);
  const avgCharWidth = Math.max(6, fallback.fontSize * fallback.charWidthFactor);
  const charsPerLine = Math.max(12, Math.floor(safeWidth / avgCharWidth));
  const estimatedLine = Math.max(0, Math.floor(locationY / safeLineHeight));
  const colRatio = Math.max(0, Math.min(1, locationX / safeWidth));
  const estimatedOffset = Math.min(
    text.length,
    Math.round(estimatedLine * charsPerLine + colRatio * charsPerLine)
  );
  return {
    wordIndex: findWordIndexForOffset(tokens, estimatedOffset),
    lineTop: estimatedLine * safeLineHeight,
    lineBottom: (estimatedLine + 1) * safeLineHeight,
  };
}

/**
 * Adjusts a `[startWord, endWord]` inclusive selection range when the user taps
 * a word inside the active paragraph.
 */
export function adjustWordRange(
  current: { startWord: number; endWord: number },
  tappedWord: number,
  tokenCount: number
): { startWord: number; endWord: number } {
  if (tokenCount <= 0) {
    return { startWord: 0, endWord: 0 };
  }
  const clamped = Math.max(0, Math.min(tokenCount - 1, tappedWord));
  const start = Math.max(0, Math.min(tokenCount - 1, current.startWord));
  const end = Math.max(start, Math.min(tokenCount - 1, current.endWord));

  if (clamped < start) {
    return { startWord: clamped, endWord: end };
  }
  if (clamped > end) {
    return { startWord: start, endWord: clamped };
  }
  if (start === end) {
    return { startWord: start, endWord: end };
  }
  // Tapping inside a multi-word range trims the closer boundary to that word.
  if (clamped === start || clamped === end) {
    return { startWord: start, endWord: end };
  }
  return clamped - start <= end - clamped
    ? { startWord: clamped, endWord: end }
    : { startWord: start, endWord: clamped };
}

/**
 * Converts an inclusive word range back into exact UTF-16 character offsets.
 */
export function buildSelectionPayload(
  text: string,
  tokens: WordToken[],
  startWord: number,
  endWord: number
): { startOffset: number; endOffset: number; selectedText: string } {
  if (tokens.length === 0) {
    return { startOffset: 0, endOffset: text.length, selectedText: text };
  }
  const safeStart = Math.max(0, Math.min(tokens.length - 1, startWord));
  const safeEnd = Math.max(safeStart, Math.min(tokens.length - 1, endWord));
  const startOffset = tokens[safeStart].start;
  const endOffset = tokens[safeEnd].end;
  return {
    startOffset,
    endOffset,
    selectedText: text.slice(startOffset, endOffset),
  };
}

/**
 * Resolves vertical top position for the floating highlight toolbar inside the
 * reader viewport: cleanly above the selected text when space permits, or
 * neatly below when near the top edge.
 */
export function computeHighlightToolbarTop(
  selectionTop: number,
  selectionBottom: number,
  viewportHeight: number,
  toolbarHeight = 98,
  gap = 10,
  edgeMargin = 8
): number {
  const maxTop = Math.max(edgeMargin, viewportHeight - toolbarHeight - edgeMargin);
  const aboveTop = selectionTop - toolbarHeight - gap;
  if (aboveTop >= edgeMargin) {
    return Math.min(aboveTop, maxTop);
  }
  const belowTop = selectionBottom + gap;
  if (belowTop <= maxTop) {
    return Math.max(edgeMargin, belowTop);
  }
  return maxTop;
}

/**
 * Resolves saved annotations (both partial-range and legacy full-paragraph)
 * into sorted, non-overlapping UTF-16 segments inside `blockText`.
 */
export function resolveBlockHighlightRanges<T extends HighlightRangeInput>(
  blockText: string,
  annotations: T[]
): ResolvedHighlightSegment<T>[] {
  if (blockText.length === 0 || annotations.length === 0) {
    return [];
  }

  const resolved: ResolvedHighlightSegment<T>[] = [];
  for (const annotation of annotations) {
    let start = 0;
    let end = blockText.length;

    if (
      typeof annotation.startOffset === "number" &&
      typeof annotation.endOffset === "number" &&
      Number.isFinite(annotation.startOffset) &&
      Number.isFinite(annotation.endOffset) &&
      annotation.endOffset > annotation.startOffset
    ) {
      const clampedStart = Math.max(
        0,
        Math.min(blockText.length, Math.floor(annotation.startOffset))
      );
      const clampedEnd = Math.max(
        clampedStart,
        Math.min(blockText.length, Math.floor(annotation.endOffset))
      );
      const slice = blockText.slice(clampedStart, clampedEnd);
      if (
        annotation.selectedText &&
        slice !== annotation.selectedText &&
        blockText.includes(annotation.selectedText)
      ) {
        const relocated = blockText.indexOf(annotation.selectedText);
        start = relocated;
        end = relocated + annotation.selectedText.length;
      } else {
        start = clampedStart;
        end = clampedEnd;
      }
    }

    if (end > start) {
      resolved.push({ start, end, annotation });
    }
  }

  // Paint wider/containing ranges first, then carve out narrower/partial spans
  // so interior highlights remain visible and tappable without losing the outer
  // highlight on either side.
  resolved.sort(
    (a, b) =>
      b.end - b.start - (a.end - a.start) ||
      a.start - b.start ||
      a.end - b.end
  );

  let nonOverlapping: ResolvedHighlightSegment<T>[] = [];
  for (const incoming of resolved) {
    const next: ResolvedHighlightSegment<T>[] = [];
    for (const existing of nonOverlapping) {
      if (existing.end <= incoming.start || existing.start >= incoming.end) {
        next.push(existing);
        continue;
      }
      if (existing.start < incoming.start) {
        next.push({
          start: existing.start,
          end: incoming.start,
          annotation: existing.annotation,
        });
      }
      if (existing.end > incoming.end) {
        next.push({
          start: incoming.end,
          end: existing.end,
          annotation: existing.annotation,
        });
      }
    }
    next.push(incoming);
    nonOverlapping = next;
  }

  nonOverlapping.sort((a, b) => a.start - b.start || a.end - b.end);
  return nonOverlapping;
}
