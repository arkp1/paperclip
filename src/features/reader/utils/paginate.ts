import type { ArticleBlock } from "@/features/reader/services/articleService";

export type ReaderPage = {
  key: string;
  blocks: ArticleBlock[];
};

export type PaginateOptions = {
  /** Height consumed on Page 0 by title + metadata row (excluding trailing gap). */
  headerHeight?: number;
  /** Top padding inside each page viewport. */
  paddingTop?: number;
  /** Bottom padding inside each page viewport. */
  paddingBottom?: number;
  /** Rendered image height in paginated mode. */
  imageHeight?: number;
  /** Vertical gap between image and caption. */
  imageCaptionGap?: number;
  /** Line height for image captions. */
  captionLineHeight?: number;
  /** Font size for image captions. */
  captionFontSize?: number;
  /** Width subtracted for blockquote left border + paddingLeft. */
  quoteInsetWidth?: number;
  /** Extra marginTop rendered above heading blocks. */
  headingMarginTop?: number;
  /** Heading font size delta relative to body fontSize. */
  headingFontDelta?: number;
  /** Use monospace uniform character widths. */
  isMonospace?: boolean;
  /** Small cushion in px to prevent font-metric edge clipping. */
  safetyBuffer?: number;
};

/**
 * Generates a deterministic occurrence-aware key for an article block.
 */
export function stableBlockKey(identity: string, occurrence: number): string {
  let hash = 2166136261;
  for (let index = 0; index < identity.length; index += 1) {
    hash ^= identity.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `block-${(hash >>> 0).toString(36)}-${occurrence}`;
}

function charRelativeWidth(char: string, isMonospace: boolean): number {
  if (isMonospace) {
    return 1.02;
  }
  if (char === " ") {
    return 0.58;
  }
  if (
    char === "i" ||
    char === "l" ||
    char === "j" ||
    char === "t" ||
    char === "I" ||
    char === "." ||
    char === "," ||
    char === ":" ||
    char === ";" ||
    char === "!" ||
    char === "|" ||
    char === "'" ||
    char === "`"
  ) {
    return 0.62;
  }
  if (
    char === "f" ||
    char === "r" ||
    char === "-" ||
    char === "(" ||
    char === ")" ||
    char === "[" ||
    char === "]"
  ) {
    return 0.8;
  }
  if (char === "M" || char === "W" || char === "@" || char === "%" || char === "&") {
    return 1.82;
  }
  if (char === "m" || char === "w") {
    return 1.62;
  }
  if (char >= "A" && char <= "Z") {
    return 1.4;
  }
  return 1.1;
}

function measureWordUnits(word: string, isMonospace: boolean): number {
  let units = 0;
  for (let i = 0; i < word.length; i += 1) {
    units += charRelativeWidth(word[i]!, isMonospace);
  }
  return units;
}

/**
 * Estimates how many rendered lines `text` occupies using greedy word-wrapping.
 */
export function estimateWrappedLineCount(
  text: string,
  unitsPerLine: number,
  isMonospace = false
): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  const safeLine = Math.max(8, unitsPerLine);
  const spaceUnits = charRelativeWidth(" ", isMonospace);
  const words = trimmed.split(/\s+/);
  let lines = 1;
  let lineUsed = 0;

  for (const word of words) {
    const wordUnits = measureWordUnits(word, isMonospace);
    if (lineUsed === 0) {
      if (wordUnits > safeLine) {
        const extraLines = Math.ceil(wordUnits / safeLine) - 1;
        lines += extraLines;
        lineUsed = wordUnits - extraLines * safeLine;
      } else {
        lineUsed = wordUnits;
      }
      continue;
    }

    if (lineUsed + spaceUnits + wordUnits <= safeLine) {
      lineUsed += spaceUnits + wordUnits;
    } else {
      lines += 1;
      if (wordUnits > safeLine) {
        const extraLines = Math.ceil(wordUnits / safeLine) - 1;
        lines += extraLines;
        lineUsed = wordUnits - extraLines * safeLine;
      } else {
        lineUsed = wordUnits;
      }
    }
  }

  return lines;
}

/**
 * Takes the maximum prefix of `text` (on word boundaries whenever possible)
 * that fits within `maxLines` greedy-wrapped lines.
 */
function takeWrappedLines(
  text: string,
  unitsPerLine: number,
  maxLines: number,
  isMonospace: boolean
): { text: string; rest: string; linesUsed: number } {
  const trimmed = text.trim();
  if (!trimmed || maxLines <= 0) {
    return { text: "", rest: trimmed, linesUsed: 0 };
  }

  const safeLine = Math.max(8, unitsPerLine);
  const spaceUnits = charRelativeWidth(" ", isMonospace);
  const tokenPattern = /\S+/g;
  let match: RegExpExecArray | null;
  let lines = 1;
  let lineUsed = 0;
  let lastEndIndex = 0;
  let linesUsed = 1;

  while ((match = tokenPattern.exec(trimmed))) {
    const word = match[0];
    const wordStart = match.index;
    const wordEnd = wordStart + word.length;
    const wordUnits = measureWordUnits(word, isMonospace);

    if (lineUsed === 0) {
      if (wordUnits > safeLine) {
        const wordLines = Math.ceil(wordUnits / safeLine);
        if (lines + wordLines - 1 > maxLines) {
          if (lastEndIndex === 0) {
            // Hard-break an extraordinarily long single token (e.g., long URL).
            let takenUnits = 0;
            let breakIdx = 0;
            for (let i = 0; i < word.length; i += 1) {
              const w = charRelativeWidth(word[i]!, isMonospace);
              if (takenUnits + w > safeLine * maxLines && i > 0) {
                break;
              }
              takenUnits += w;
              breakIdx = i + 1;
            }
            const splitAt = wordStart + Math.max(1, breakIdx);
            return {
              text: trimmed.slice(0, splitAt).trim(),
              rest: trimmed.slice(splitAt).trim(),
              linesUsed: maxLines,
            };
          }
          break;
        }
        lines += wordLines - 1;
        lineUsed = wordUnits - (wordLines - 1) * safeLine;
      } else {
        lineUsed = wordUnits;
      }
      lastEndIndex = wordEnd;
      linesUsed = lines;
      continue;
    }

    if (lineUsed + spaceUnits + wordUnits <= safeLine) {
      lineUsed += spaceUnits + wordUnits;
      lastEndIndex = wordEnd;
      linesUsed = lines;
    } else {
      const nextLine = lines + 1;
      if (nextLine > maxLines) {
        break;
      }
      lines = nextLine;
      if (wordUnits > safeLine) {
        const wordLines = Math.ceil(wordUnits / safeLine);
        if (lines + wordLines - 1 > maxLines) {
          break;
        }
        lines += wordLines - 1;
        lineUsed = wordUnits - (wordLines - 1) * safeLine;
      } else {
        lineUsed = wordUnits;
      }
      lastEndIndex = wordEnd;
      linesUsed = lines;
    }
  }

  if (lastEndIndex === 0) {
    return { text: "", rest: trimmed, linesUsed: 0 };
  }

  return {
    text: trimmed.slice(0, lastEndIndex).trim(),
    rest: trimmed.slice(lastEndIndex).trim(),
    linesUsed,
  };
}

/**
 * Estimates Page 0 header height (title + metadata row) before layout completes.
 */
export function estimateHeaderHeight(
  title: string,
  width: number,
  bodyFontSize: number,
  charWidthFactor: number,
  isMonospace = false
): number {
  const titleFontSize = bodyFontSize + 12;
  const titleLineHeight = Math.round(titleFontSize * 1.2);
  const titleUnitsPerLine = Math.max(
    10,
    width / (titleFontSize * charWidthFactor * 1.04)
  );
  const titleLines = Math.max(
    1,
    estimateWrappedLineCount(title, titleUnitsPerLine, isMonospace)
  );
  // Title height + flex gap (paragraphSpacing added by caller) + meta row (lineHeight 18 + marginBottom 8).
  return titleLines * titleLineHeight + 26;
}

/**
 * Splits article blocks into viewport-fitted horizontal pages matching the
 * exact Flexbox box model (padding, gap, header, image+caption, heading, quote).
 */
export function paginate(
  blocks: ArticleBlock[],
  fontSize: number,
  width: number,
  height: number,
  lineHeightMultiplier: number,
  paragraphSpacing: number,
  charWidthFactor: number,
  options?: PaginateOptions
): ReaderPage[] {
  const hasExplicitLayout = options !== undefined;
  const lineHeight = Math.round(fontSize * lineHeightMultiplier);
  const headingFontDelta = options?.headingFontDelta ?? 4;
  const headingFontSize = fontSize + headingFontDelta;
  const headingLineHeight = Math.round(headingFontSize * lineHeightMultiplier);
  const headingMarginTop = options?.headingMarginTop ?? 18;
  const paddingTop = options?.paddingTop ?? (hasExplicitLayout ? 12 : 0);
  const paddingBottom = options?.paddingBottom ?? (hasExplicitLayout ? 12 : 0);
  const imageHeight = options?.imageHeight ?? 150;
  const imageCaptionGap = options?.imageCaptionGap ?? 8;
  const captionLineHeight = options?.captionLineHeight ?? 16;
  const captionFontSize = options?.captionFontSize ?? 11;
  const quoteInsetWidth = options?.quoteInsetWidth ?? 18;
  const isMonospace = options?.isMonospace ?? false;
  const safetyBuffer = options?.safetyBuffer ?? (hasExplicitLayout ? 10 : 0);
  const headerHeight = options?.headerHeight ?? 0;

  // When called without explicit options (legacy unit tests), reserve a modest
  // chrome allowance matching the viewport contract.
  const usableHeight = hasExplicitLayout
    ? Math.max(lineHeight, height - paddingTop - paddingBottom - safetyBuffer)
    : Math.max(220, height - 160);

  const safeTextWidth = Math.max(120, width);
  const unitsPerLine = Math.max(
    14,
    safeTextWidth / (fontSize * charWidthFactor)
  );
  const headingUnitsPerLine = Math.max(
    10,
    safeTextWidth / (headingFontSize * charWidthFactor * 1.03)
  );
  const quoteUnitsPerLine = Math.max(
    12,
    Math.max(100, safeTextWidth - quoteInsetWidth) / (fontSize * charWidthFactor)
  );
  const captionUnitsPerLine = Math.max(
    18,
    safeTextWidth / (captionFontSize * charWidthFactor)
  );

  const pages: ReaderPage[] = [];
  let current: ArticleBlock[] = [];
  // Page 0 starts with headerHeight reserved (if provided).
  let usedHeight = headerHeight;
  let hasPriorChild = headerHeight > 0;

  const pushPage = () => {
    if (current.length > 0) {
      pages.push({ key: `page-${pages.length}`, blocks: current });
      current = [];
      usedHeight = 0;
      hasPriorChild = false;
    }
  };

  for (const originalBlock of blocks) {
    if (originalBlock.type === "image") {
      const hasCaption = Boolean(
        originalBlock.alt && originalBlock.alt !== "Article image"
      );
      const captionLines = hasCaption
        ? Math.max(
            1,
            estimateWrappedLineCount(
              originalBlock.alt,
              captionUnitsPerLine,
              isMonospace
            )
          )
        : 0;
      const imageBlockHeight =
        imageHeight +
        (hasCaption ? imageCaptionGap + captionLines * captionLineHeight : 0);
      const gap = hasPriorChild ? paragraphSpacing : 0;

      if (
        current.length > 0 &&
        usedHeight + gap + imageBlockHeight > usableHeight
      ) {
        pushPage();
      }
      const finalGap = hasPriorChild ? paragraphSpacing : 0;
      current.push(originalBlock);
      usedHeight += finalGap + imageBlockHeight;
      hasPriorChild = true;
      continue;
    }

    if (originalBlock.type === "heading") {
      const lines = Math.max(
        1,
        estimateWrappedLineCount(
          originalBlock.text,
          headingUnitsPerLine,
          isMonospace
        )
      );
      const headingHeight = headingMarginTop + lines * headingLineHeight;
      const gap = hasPriorChild ? paragraphSpacing : 0;
      const minimumFollowingText = paragraphSpacing + lineHeight * 2;
      if (
        current.length > 0 &&
        usedHeight + gap + headingHeight + minimumFollowingText > usableHeight
      ) {
        pushPage();
      }
      const finalGap = hasPriorChild ? paragraphSpacing : 0;
      current.push(originalBlock);
      usedHeight += finalGap + headingHeight;
      hasPriorChild = true;
      continue;
    }

    if (originalBlock.type === "hr") {
      const gap = hasPriorChild ? paragraphSpacing : 0;
      const hrHeight = 24;
      if (current.length > 0 && usedHeight + gap + hrHeight > usableHeight) {
        pushPage();
      }
      const finalGap = hasPriorChild ? paragraphSpacing : 0;
      current.push(originalBlock);
      usedHeight += finalGap + hrHeight;
      hasPriorChild = true;
      continue;
    }

    if (originalBlock.type === "list" || originalBlock.type === "code") {
      const lines = Math.max(
        1,
        estimateWrappedLineCount(originalBlock.text, unitsPerLine, isMonospace || originalBlock.type === "code")
      );
      const blockHeight = lines * lineHeight + (originalBlock.type === "code" ? 24 : 0);
      const gap = hasPriorChild ? paragraphSpacing : 0;
      if (current.length > 0 && usedHeight + gap + blockHeight > usableHeight) {
        pushPage();
      }
      const finalGap = hasPriorChild ? paragraphSpacing : 0;
      current.push(originalBlock);
      usedHeight += finalGap + blockHeight;
      hasPriorChild = true;
      continue;
    }

    const activeUnitsPerLine =
      originalBlock.type === "quote" ? quoteUnitsPerLine : unitsPerLine;
    const baseOffset = originalBlock.sourceOffset ?? 0;
    let searchFrom = 0;
    let remainingText = originalBlock.text;

    while (remainingText.length > 0) {
      const gap = hasPriorChild ? paragraphSpacing : 0;
      const availableHeight = usableHeight - usedHeight - gap;
      const linesThatFit = Math.floor(availableHeight / lineHeight);

      if (linesThatFit < 1) {
        if (current.length > 0) {
          pushPage();
          continue;
        }
        // Page is empty (e.g. giant header on tiny screen) — force at least 1 line
        // so pagination always terminates.
        const forced = takeWrappedLines(
          remainingText,
          activeUnitsPerLine,
          1,
          isMonospace
        );
        if (!forced.text) {
          break;
        }
        const forcedAt = originalBlock.text.indexOf(forced.text, searchFrom);
        const forcedOffset = baseOffset + (forcedAt >= 0 ? forcedAt : searchFrom);
        searchFrom =
          forcedAt >= 0 ? forcedAt + forced.text.length : searchFrom + forced.text.length;
        current.push({
          ...originalBlock,
          text: forced.text,
          sourceOffset: forcedOffset,
        });
        usedHeight += gap + forced.linesUsed * lineHeight;
        hasPriorChild = true;
        remainingText = forced.rest;
        if (remainingText.length > 0) {
          pushPage();
        }
        continue;
      }

      // Avoid placing a lone 1-line stub at the bottom of a populated page when
      // more text remains after it.
      const totalRemainingLines = estimateWrappedLineCount(
        remainingText,
        activeUnitsPerLine,
        isMonospace
      );
      if (
        current.length > 0 &&
        linesThatFit < 2 &&
        totalRemainingLines > linesThatFit
      ) {
        pushPage();
        continue;
      }

      const chunk = takeWrappedLines(
        remainingText,
        activeUnitsPerLine,
        linesThatFit,
        isMonospace
      );
      if (!chunk.text) {
        break;
      }

      const chunkAt = originalBlock.text.indexOf(chunk.text, searchFrom);
      const chunkOffset = baseOffset + (chunkAt >= 0 ? chunkAt : searchFrom);
      searchFrom =
        chunkAt >= 0 ? chunkAt + chunk.text.length : searchFrom + chunk.text.length;
      current.push({
        ...originalBlock,
        text: chunk.text,
        sourceOffset: chunkOffset,
      });
      usedHeight += gap + chunk.linesUsed * lineHeight;
      hasPriorChild = true;
      remainingText = chunk.rest;
      if (remainingText.length > 0) {
        pushPage();
      }
    }
  }

  pushPage();
  return pages.length > 0
    ? pages.map((page, index) => ({ ...page, key: `page-${index}` }))
    : [{ key: "page-0", blocks: [] }];
}

export type ReaderTextBlock = Extract<ArticleBlock, { text: string }>;

export function splitLongTextBlock(
  block: ReaderTextBlock,
  maxLength: number
): ReaderTextBlock[] {
  if (block.text.length <= maxLength) {
    return [block];
  }

  const parts: ReaderTextBlock[] = [];
  let remaining = block.text;
  while (remaining.length > maxLength) {
    let cut = remaining.lastIndexOf(" ", maxLength);
    if (cut < Math.floor(maxLength * 0.55)) {
      cut = maxLength;
    }
    parts.push({ ...block, text: remaining.slice(0, cut).trim() });
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) {
    parts.push({ ...block, text: remaining });
  }
  return parts;
}
