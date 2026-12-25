import { useMemo } from "react";
import { View } from "react-native";

import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/shared/ui/ColorSwatchGrid.styles";
import { spacing, useTheme } from "@/theme";

export type ColorSwatchOption<T extends string = string> = {
  key: T;
  color: string;
  accessibilityLabel: string;
  /** Optional explicit checkmark color; defaults to luminance-based contrast. */
  checkColor?: string;
};

type ColorSwatchGridProps<T extends string> = {
  options: readonly ColorSwatchOption<T>[];
  selectedKey: T;
  onSelect: (key: T) => void;
  /**
   * Override column count. Defaults to a single even row when count <= 6,
   * and 5 columns per row when count > 6 (e.g. 10 swatches -> 5 + 5).
   */
  columns?: number;
  /** Swatch circle diameter in dp. Defaults to 40 (>= 40dp touch target). */
  swatchSize?: number;
  /** Gap between swatches horizontally and vertically. */
  gap?: number;
  /** Optional ring color for the selected swatch. Defaults to theme onSurface. */
  selectedBorderColor?: string;
  /** Trigger selection haptic feedback on press. Defaults to true. */
  hapticSelection?: boolean;
};

const LIGHT_CHECK_COLOR = "#FFFFFF";
const DARK_CHECK_COLOR = "#1F1B24";

export function resolveSwatchColumns(count: number, columns?: number): number {
  if (typeof columns === "number" && Number.isFinite(columns) && columns > 0) {
    return Math.floor(columns);
  }
  if (count <= 6) {
    return Math.max(1, count);
  }
  return 5;
}

export function getContrastCheckColor(hexColor: string): string {
  const normalized = hexColor.trim().replace("#", "");
  const full =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => `${char}${char}`)
          .join("")
      : normalized;

  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return DARK_CHECK_COLOR;
  }

  const channel = (start: number) => {
    const value = Number.parseInt(full.slice(start, start + 2), 16) / 255;
    return value <= 0.03928
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  };

  const luminance =
    0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);

  return luminance > 0.42 ? DARK_CHECK_COLOR : LIGHT_CHECK_COLOR;
}

/**
 * Shared accessible color swatch picker with checkmark selection indicator
 * and deterministic balanced grid rows.
 */
export function ColorSwatchGrid<T extends string>({
  options,
  selectedKey,
  onSelect,
  columns,
  swatchSize = 40,
  gap,
  selectedBorderColor,
  hapticSelection = true,
}: ColorSwatchGridProps<T>) {
  const { theme } = useTheme();
  const columnCount = resolveSwatchColumns(options.length, columns);
  const resolvedGap = gap ?? (columnCount >= 6 ? spacing[2] : spacing[3]);
  const ringColor = selectedBorderColor ?? theme.colors.onSurface;
  const checkSize = Math.round(swatchSize * 0.48);

  const rows = useMemo(() => {
    const chunks: (ColorSwatchOption<T> | null)[][] = [];
    for (let index = 0; index < options.length; index += columnCount) {
      const slice: (ColorSwatchOption<T> | null)[] = options.slice(
        index,
        index + columnCount
      );
      while (slice.length < columnCount) {
        slice.push(null);
      }
      chunks.push(slice);
    }
    return chunks;
  }, [columnCount, options]);

  return (
    <View style={[styles.grid, { gap: resolvedGap }]}>
      {rows.map((row, rowIndex) => (
        <View
          key={`swatch-row-${rowIndex}`}
          style={[styles.row, { gap: resolvedGap }]}
        >
          {row.map((option, colIndex) => {
            if (!option) {
              return (
                <View
                  key={`swatch-empty-${rowIndex}-${colIndex}`}
                  style={styles.cell}
                />
              );
            }

            const selected = option.key === selectedKey;
            const checkColor =
              option.checkColor ?? getContrastCheckColor(option.color);

            return (
              <View key={option.key} style={styles.cell}>
                <ScalePressable
                  accessibilityRole="radio"
                  accessibilityLabel={option.accessibilityLabel}
                  accessibilityState={{ checked: selected }}
                  hitSlop={4}
                  onPress={() => {
                    if (hapticSelection) {
                      haptics.selection();
                    }
                    onSelect(option.key);
                  }}
                  scaleTo={0.9}
                  style={[
                    styles.swatch,
                    {
                      width: swatchSize,
                      height: swatchSize,
                      borderRadius: swatchSize / 2,
                      backgroundColor: option.color,
                      borderColor: selected ? ringColor : "transparent",
                    },
                  ]}
                >
                  {selected ? (
                    <MaterialCommunityIcons
                      name="check"
                      size={checkSize}
                      color={checkColor}
                    />
                  ) : null}
                </ScalePressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
