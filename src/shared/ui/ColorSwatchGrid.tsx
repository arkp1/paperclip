import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/shared/ui/ColorSwatchGrid.styles";
import { spacing, useTheme } from "@/theme";

const SWATCH_TIMING = { duration: 115, easing: Easing.out(Easing.cubic) };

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
  const { theme, isDark } = useTheme();
  const reduceMotion = useReducedMotion();
  const [gridWidth, setGridWidth] = useState(0);
  const columnCount = resolveSwatchColumns(options.length, columns);
  const resolvedGap = gap ?? (columnCount >= 6 ? spacing[2] : spacing[3]);
  const ringColor = selectedBorderColor ?? theme.colors.onSurface;
  const innerBorderColor = isDark
    ? "rgba(255, 255, 255, 0.16)"
    : "rgba(0, 0, 0, 0.08)";
  // Scale swatch diameter down smoothly on narrow dialog viewports so selected
  // rings (outer = size + 8, scaled 1.05x) never overlap adjacent swatches.
  const effectiveSwatchSize = useMemo(() => {
    if (gridWidth <= 0) {
      return swatchSize;
    }
    const innerWidth = Math.max(0, gridWidth - 6);
    const totalGap = resolvedGap * Math.max(0, columnCount - 1);
    const maxOuterPerCell = (innerWidth - totalGap) / (columnCount * 1.05);
    const maxSwatchSize = Math.floor(maxOuterPerCell - 8);
    return Math.max(24, Math.min(swatchSize, maxSwatchSize));
  }, [columnCount, gridWidth, resolvedGap, swatchSize]);
  const checkSize = Math.round(effectiveSwatchSize * 0.48);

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
    <View
      style={[styles.grid, { gap: resolvedGap }]}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        if (Math.abs(nextWidth - gridWidth) > 0.5) {
          setGridWidth(nextWidth);
        }
      }}
    >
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
              <SwatchItem
                key={option.key}
                option={option}
                selected={selected}
                swatchSize={effectiveSwatchSize}
                checkSize={checkSize}
                checkColor={checkColor}
                ringColor={ringColor}
                innerBorderColor={innerBorderColor}
                hapticSelection={hapticSelection}
                reduceMotion={reduceMotion}
                onSelect={onSelect}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

type SwatchItemProps<T extends string> = {
  option: ColorSwatchOption<T>;
  selected: boolean;
  swatchSize: number;
  checkSize: number;
  checkColor: string;
  ringColor: string;
  innerBorderColor: string;
  hapticSelection: boolean;
  reduceMotion: boolean;
  onSelect: (key: T) => void;
};

function SwatchItem<T extends string>({
  option,
  selected,
  swatchSize,
  checkSize,
  checkColor,
  ringColor,
  innerBorderColor,
  hapticSelection,
  reduceMotion,
  onSelect,
}: SwatchItemProps<T>) {
  const scale = useSharedValue(selected ? (reduceMotion ? 1 : 1.05) : 1);
  const checkProgress = useSharedValue(selected ? 1 : 0);
  const prevSelectedRef = useRef(selected);

  useEffect(() => {
    const wasSelected = prevSelectedRef.current;
    prevSelectedRef.current = selected;

    if (wasSelected === selected) {
      return;
    }

    cancelAnimation(scale);
    cancelAnimation(checkProgress);

    if (reduceMotion) {
      scale.value = 1;
      checkProgress.value = selected ? 1 : 0;
      return;
    }

    scale.value = withTiming(selected ? 1.05 : 1, SWATCH_TIMING);
    checkProgress.value = withTiming(selected ? 1 : 0, SWATCH_TIMING);
  }, [checkProgress, reduceMotion, scale, selected]);

  const swatchAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const checkAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(checkProgress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(
          checkProgress.value,
          [0, 1],
          [0.82, 1],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const outerSize = swatchSize + 8;

  return (
    <View style={styles.cell}>
      <Animated.View style={swatchAnimStyle}>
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
          scaleTo={0.93}
          pressFeedback="scale"
          style={[
            styles.ring,
            {
              width: outerSize,
              height: outerSize,
              borderRadius: outerSize / 2,
              borderColor: selected ? ringColor : "transparent",
            },
          ]}
        >
          <View
            style={[
              styles.swatch,
              {
                width: swatchSize,
                height: swatchSize,
                borderRadius: swatchSize / 2,
                backgroundColor: option.color,
                borderWidth: 1,
                borderColor: innerBorderColor,
              },
            ]}
          >
            <Animated.View pointerEvents="none" style={checkAnimStyle}>
              <MaterialCommunityIcons
                name="check"
                size={checkSize}
                color={checkColor}
              />
            </Animated.View>
          </View>
        </ScalePressable>
      </Animated.View>
    </View>
  );
}
