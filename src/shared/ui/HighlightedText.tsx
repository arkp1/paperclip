import { Text, type StyleProp, type TextStyle } from "react-native";

import { AppText } from "@/shared/ui/AppText";
import type { TypographyVariant } from "@/theme";

export const SEARCH_HIGHLIGHT_COLOR = "#F6D66B";
export const SEARCH_HIGHLIGHT_TEXT_COLOR = "#2A2413";

type HighlightedTextProps = {
  text: string;
  query: string;
  variant?: TypographyVariant;
  color?: string;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  highlightColor?: string;
  highlightTextColor?: string;
};

/**
 * Keeps the query visible in result cards. The yellow marker is deliberately
 * theme-independent so it reads the same in light, dark, and AMOLED modes.
 */
export function HighlightedText({
  text,
  query,
  variant = "bodyMedium",
  color,
  numberOfLines,
  style,
  highlightColor = SEARCH_HIGHLIGHT_COLOR,
  highlightTextColor = SEARCH_HIGHLIGHT_TEXT_COLOR,
}: HighlightedTextProps) {
  const needle = query.trim();
  if (!needle) {
    return (
      <AppText
        variant={variant}
        color={color}
        numberOfLines={numberOfLines}
        style={style}
      >
        {text}
      </AppText>
    );
  }

  // Matching the original string keeps slice offsets correct even when a case
  // fold changes length (for example "İ" lowercases to two code points).
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matcher = new RegExp(escaped, "gi");
  const parts: { value: string; match: boolean }[] = [];
  let cursor = 0;

  for (const match of text.matchAll(matcher)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      parts.push({ value: text.slice(cursor, index), match: false });
    }
    parts.push({ value: match[0], match: true });
    cursor = index + match[0].length;
  }
  if (cursor < text.length) {
    parts.push({ value: text.slice(cursor), match: false });
  }

  return (
    <AppText
      variant={variant}
      color={color}
      numberOfLines={numberOfLines}
      style={style}
    >
      {parts.map((part, index) =>
        part.match ? (
          <Text
            // The index is stable for this render; the text and query are the
            // only inputs that can change it.
            key={`${part.value}-${index}`}
            style={{
              backgroundColor: highlightColor,
              color: highlightTextColor,
            }}
          >
            {part.value}
          </Text>
        ) : (
          part.value
        )
      )}
    </AppText>
  );
}
