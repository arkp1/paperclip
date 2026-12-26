import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import {
  CollectionShapeSurface,
  type CollectionTileShape,
} from "@/features/folders/components/CollectionShapeBadge";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { useTheme } from "@/theme";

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

function getTilePalette(
  tone: SmartCollectionTone,
  isDark: boolean,
  accentContainer: string,
  onAccentContainer: string
): TilePalette {
  switch (tone) {
    case "favorites":
      return {
        shape: "cookie9",
        fill: isDark ? "#24181B" : "#F5DDE2",
        ink: isDark ? "#F2C6CE" : "#6A2C39",
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 18,
        tiltDeg: 1.5,
      };
    case "uncategorized":
      return {
        shape: "gem",
        fill: isDark ? "#211E18" : "#EEE5D4",
        ink: isDark ? "#E4D7BE" : "#524229",
        paddingHorizontal: 16,
        paddingTop: 18,
        paddingBottom: 18,
        tiltDeg: -1.5,
      };
    case "private":
      return {
        shape: "ghostish",
        fill: isDark ? "#191D23" : "#E2E7F0",
        ink: isDark ? "#CFD7E6" : "#2C3546",
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 26,
        tiltDeg: 0,
      };
    case "accent":
    default:
      return {
        shape: "squircle",
        fill: accentContainer,
        ink: onAccentContainer,
        paddingHorizontal: 18,
        paddingTop: 16,
        paddingBottom: 16,
        tiltDeg: 0,
      };
  }
}

export function SmartCollectionCard({
  icon,
  title,
  count,
  statusLabel,
  tone = "accent",
  width,
  height,
  onPress,
}: SmartCollectionCardProps) {
  const { theme, isDark } = useTheme();
  const reduceMotion = useReducedMotion();
  const palette = getTilePalette(
    tone,
    isDark,
    theme.colors.accentContainer,
    theme.colors.onAccentContainer
  );

  const scale = useSharedValue(1);
  const rotate = useSharedValue(0);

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

  return (
    <Animated.View style={[{ width, height }, animatedStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}.${secondaryLabel ? ` ${secondaryLabel}.` : ""}`}
        onPress={onPress}
        onPressIn={() => {
          if (reduceMotion) {
            return;
          }
          scale.value = withSpring(0.955, TILE_SPRING);
          if (palette.tiltDeg !== 0) {
            rotate.value = withSpring(palette.tiltDeg, TILE_SPRING);
          }
        }}
        onPressOut={() => {
          if (reduceMotion) {
            return;
          }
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
          cutoutColor={theme.colors.background}
        />

        <View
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
}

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
