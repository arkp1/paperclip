import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import {
  CollectionShapeSurface,
  type CollectionTileShape,
} from "@/features/folders/components/CollectionShapeBadge";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { DARK_SURFACE_BASE, mixHex, useTheme } from "@/theme";

export type SmartCollectionTone =
  | "accent"
  | "favorites"
  | "uncategorized"
  | "private";

type SmartCollectionCardProps = {
  icon: IconName;
  title: string;
  /** Optional count shown as secondary line (`38 links`, tabular numerals). */
  count?: number;
  /** Optional privacy-safe status line (e.g. `Locked` / `Unlocked`). */
  statusLabel?: string;
  tone?: SmartCollectionTone;
  width: number;
  height: number;
  onPress: () => void;
};

type TilePalette = {
  shape: CollectionTileShape;
  fill: string;
  ink: string;
  paddingHorizontal: number;
  paddingTop: number;
  paddingBottom: number;
  tiltDeg: number;
};

const TILE_SPRING = {
  damping: 18,
  stiffness: 320,
  mass: 0.7,
} as const;

const INK_EXPAND_MS = 280;
const INK_FADE_MS = 220;
const INK_MAX_RADIUS = 125;

/**
 * Equalized palette for the 4 M3E shape tiles across Light, non-AMOLED Dark
 * (~22–26% balanced lightness band), and AMOLED modes.
 */
export function getSmartTilePalette(
  tone: SmartCollectionTone,
  isDark: boolean,
  amoled: boolean,
  accentPrimary: string,
  accentContainer: string,
  onAccentContainer: string
): TilePalette {
  const isNeutralDark = isDark && !amoled;

  switch (tone) {
    case "favorites":
      return {
        shape: "cookie9",
        fill: isNeutralDark ? "#3A242B" : isDark ? "#24181B" : "#F5DDE2",
        ink: isNeutralDark ? "#F5CDD6" : isDark ? "#F2C6CE" : "#6A2C39",
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 18,
        tiltDeg: 1.5,
      };
    case "uncategorized":
      return {
        shape: "gem",
        fill: isNeutralDark ? "#352F23" : isDark ? "#211E18" : "#EEE5D4",
        ink: isNeutralDark ? "#EDE0C8" : isDark ? "#E4D7BE" : "#524229",
        paddingHorizontal: 16,
        paddingTop: 18,
        paddingBottom: 18,
        tiltDeg: -1.5,
      };
    case "private":
      return {
        shape: "ghostish",
        fill: isNeutralDark ? "#252C36" : isDark ? "#191D23" : "#E2E7F0",
        ink: isNeutralDark ? "#D4DDEF" : isDark ? "#CFD7E6" : "#2C3546",
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 26,
        tiltDeg: 0,
      };
    case "accent":
    default:
      return {
        shape: "squircle",
        fill: isNeutralDark
          ? mixHex(DARK_SURFACE_BASE.surfaceContainer, accentPrimary, 0.14)
          : accentContainer,
        ink: onAccentContainer,
        paddingHorizontal: 18,
        paddingTop: 16,
        paddingBottom: 16,
        tiltDeg: 0,
      };
  }
}

export const SmartCollectionCard = memo(function SmartCollectionCard({
  icon,
  title,
  count,
  statusLabel,
  tone = "accent",
  width,
  height,
  onPress,
}: SmartCollectionCardProps) {
  const { theme, isDark, amoled } = useTheme();
  const reduceMotion = useReducedMotion();
  const palette = getSmartTilePalette(
    tone,
    isDark,
    amoled,
    theme.colors.primary,
    theme.colors.accentContainer,
    theme.colors.onAccentContainer
  );

  const scale = useSharedValue(1);
  const rotate = useSharedValue(0);
  const inkX = useSharedValue(50);
  const inkY = useSharedValue(50);
  const inkRadius = useSharedValue(0);
  const inkOpacity = useSharedValue(0);

  const inkPeakOpacity = isDark ? 0.16 : 0.08;
  const inkFill = isDark ? "#FFFFFF" : "#000000";

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: scale.value },
      { rotate: `${rotate.value}deg` },
    ],
  }));

  const secondaryLabel =
    typeof count === "number"
      ? `${count} ${count === 1 ? "link" : "links"}`
      : statusLabel ?? "";

  const startInk = (locationX: number, locationY: number) => {
    if (reduceMotion) {
      return;
    }
    const size = Math.min(width, height);
    if (size <= 0) {
      return;
    }
    const offsetX = (width - size) / 2;
    const offsetY = (height - size) / 2;
    const vbX = Math.max(0, Math.min(100, ((locationX - offsetX) / size) * 100));
    const vbY = Math.max(0, Math.min(100, ((locationY - offsetY) / size) * 100));

    cancelAnimation(inkRadius);
    cancelAnimation(inkOpacity);
    inkX.value = vbX;
    inkY.value = vbY;
    inkRadius.value = 0;
    inkOpacity.value = inkPeakOpacity;
    inkRadius.value = withTiming(INK_MAX_RADIUS, {
      duration: INK_EXPAND_MS,
      easing: Easing.out(Easing.cubic),
    });
  };

  const endInk = () => {
    if (reduceMotion) {
      return;
    }
    cancelAnimation(inkOpacity);
    inkOpacity.value = withTiming(0, {
      duration: INK_FADE_MS,
      easing: Easing.out(Easing.cubic),
    });
  };

  return (
    <Animated.View style={[{ width, height }, animatedStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}.${secondaryLabel ? ` ${secondaryLabel}.` : ""}`}
        onPress={onPress}
        onPressIn={(event) => {
          if (reduceMotion) {
            return;
          }
          startInk(event.nativeEvent.locationX, event.nativeEvent.locationY);
          scale.value = withSpring(0.97, TILE_SPRING);
          if (palette.tiltDeg !== 0) {
            rotate.value = withSpring(palette.tiltDeg, TILE_SPRING);
          }
        }}
        onPressOut={() => {
          if (reduceMotion) {
            return;
          }
          endInk();
          scale.value = withSpring(1, TILE_SPRING);
          if (palette.tiltDeg !== 0) {
            rotate.value = withSpring(0, TILE_SPRING);
          }
        }}
        style={{ width, height }}
      >
        <CollectionShapeSurface
          shape={palette.shape}
          width={width}
          height={height}
          fill={palette.fill}
          inkColor={inkFill}
          inkX={inkX}
          inkY={inkY}
          inkRadius={inkRadius}
          inkOpacity={inkOpacity}
        />

        <View
          pointerEvents="none"
          style={[
            styles.content,
            {
              paddingHorizontal: palette.paddingHorizontal,
              paddingTop: palette.paddingTop,
              paddingBottom: palette.paddingBottom,
            },
          ]}
        >
          <MaterialCommunityIcons name={icon} size={24} color={palette.ink} />

          <AppText
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            color={palette.ink}
            style={styles.title}
          >
            {title}
          </AppText>

          {secondaryLabel ? (
            <AppText
              numberOfLines={1}
              color={palette.ink}
              style={styles.meta}
            >
              {secondaryLabel}
            </AppText>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  title: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "600",
    textAlign: "center",
  },
  meta: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    opacity: 0.78,
    textAlign: "center",
  },
});
