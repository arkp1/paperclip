import { Text, type StyleProp, type TextStyle } from "react-native";

import { AppText } from "@/shared/ui/AppText";
import { useTheme, type TypographyVariant } from "@/theme";

function withAlpha(color: string, alpha: number): string {
  const normalized = color.trim().replace("#", "");
  const full =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => `${char}${char}`)
          .join("")
      : normalized;

  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return color;
  }

  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

type HighlightedTextProps = {
  text: string;
  query: string;
  variant?: TypographyVariant;
  color?: string;
  numberOfLines?: number;
  ellipsizeMode?: "head" | "middle" | "tail" | "clip";
  style?: StyleProp<TextStyle>;
  highlightColor?: string;
  highlightTextColor?: string;
};

/**
 * Keeps the query visible in result cards using a soft active-accent tint
 * that stays legible across light, dark, and AMOLED themes.
 */
export function HighlightedText({
  text,
  query,
  variant = "bodyMedium",
  color,
  numberOfLines,
  ellipsizeMode,
  style,
  highlightColor,
  highlightTextColor,
}: HighlightedTextProps) {
  const { theme } = useTheme();
  const resolvedHighlightColor =
    highlightColor ?? withAlpha(theme.colors.primary, 0.25);
  const resolvedHighlightTextColor =
    highlightTextColor ?? theme.colors.onSurface;
  const needle = query.trim();
  if (!needle) {
    return (
      <AppText
        variant={variant}
        color={color}
        numberOfLines={numberOfLines}
        ellipsizeMode={ellipsizeMode}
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
      ellipsizeMode={ellipsizeMode}
      style={style}
    >
      {parts.map((part, index) =>
        part.match ? (
          <Text
            // The index is stable for this render; the text and query are the
            // only inputs that can change it.
            key={`${part.value}-${index}`}
            style={{
              backgroundColor: resolvedHighlightColor,
              color: resolvedHighlightTextColor,
              fontWeight: "700",
              borderRadius: 4,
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
