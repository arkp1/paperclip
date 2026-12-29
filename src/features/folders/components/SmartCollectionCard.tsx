import { memo } from "react";
import { StyleSheet, View } from "react-native";

import {
  CollectionShapeSurface,
  type CollectionTileShape,
} from "@/features/folders/components/CollectionShapeBadge";
import { AppText } from "@/shared/ui/AppText";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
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
  width?: number;
  height?: number;
  onPress: () => void;
};

type TilePalette = {
  shape: CollectionTileShape;
  fill: string;
  ink: string;
  badgeFill: string;
  tileBg: string;
  tileBorder: string;
  paddingHorizontal: number;
  paddingTop: number;
  paddingBottom: number;
  tiltDeg: number;
};

/**
 * Equalized palette for the 4 M3E smart-collection bento tiles across Light
 * (`#FFFFFF`), neutral accent-tinted Dark (zero purple cast), and AMOLED
 * (`#000000`).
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
  const isAmoled = isDark && amoled;

  const baseCard = isAmoled
    ? "#141518"
    : isNeutralDark
      ? DARK_SURFACE_BASE.surfaceContainer
      : "#F4F5F7";
  const tileBorder = isAmoled
    ? "rgba(255, 255, 255, 0.09)"
    : isNeutralDark
      ? "rgba(255, 255, 255, 0.05)"
      : "rgba(26, 22, 37, 0.05)";

  switch (tone) {
    case "favorites": {
      const badgeFill = isNeutralDark
        ? "#432831"
        : isAmoled
          ? "#2B1B20"
          : "#F7DCE2";
      const ink = isNeutralDark ? "#F5CDD6" : isDark ? "#F2C6CE" : "#6D2B3A";
      return {
        shape: "cookie9",
        fill: badgeFill,
        badgeFill,
        tileBg: isDark ? baseCard : mixHex("#FFFFFF", "#F7DCE2", 0.36),
        tileBorder,
        ink,
        paddingHorizontal: 10,
        paddingTop: 10,
        paddingBottom: 10,
        tiltDeg: 1.5,
      };
    }
    case "uncategorized": {
      const badgeFill = isNeutralDark
        ? "#3B3325"
        : isAmoled
          ? "#262119"
          : "#F0E5D1";
      const ink = isNeutralDark ? "#EDE0C8" : isDark ? "#E4D7BE" : "#564328";
      return {
        shape: "gem",
        fill: badgeFill,
        badgeFill,
        tileBg: isDark ? baseCard : mixHex("#FFFFFF", "#F0E5D1", 0.42),
        tileBorder,
        ink,
        paddingHorizontal: 10,
        paddingTop: 10,
        paddingBottom: 10,
        tiltDeg: -1.5,
      };
    }
    case "private": {
      const badgeFill = isNeutralDark
        ? "#28303B"
        : isAmoled
          ? "#1C2128"
          : "#E1E7F0";
      const ink = isNeutralDark ? "#D4DDEF" : isDark ? "#CFD7E6" : "#2B3445";
      return {
        shape: "ghostish",
        fill: badgeFill,
        badgeFill,
        tileBg: isDark ? baseCard : mixHex("#FFFFFF", "#E1E7F0", 0.45),
        tileBorder,
        ink,
        paddingHorizontal: 10,
        paddingTop: 10,
        paddingBottom: 10,
        tiltDeg: 0,
      };
    }
    case "accent":
    default: {
      const badgeFill = isNeutralDark
        ? mixHex(DARK_SURFACE_BASE.surfaceContainer, accentPrimary, 0.22)
        : isAmoled
          ? mixHex("#141518", accentPrimary, 0.24)
          : accentContainer;
      return {
        shape: "squircle",
        fill: badgeFill,
        badgeFill,
        tileBg: isDark
          ? isAmoled
            ? mixHex("#121316", accentPrimary, 0.06)
            : mixHex(DARK_SURFACE_BASE.surfaceContainer, accentPrimary, 0.06)
          : mixHex("#FFFFFF", accentContainer, 0.42),
        tileBorder,
        ink: onAccentContainer,
        paddingHorizontal: 10,
        paddingTop: 10,
        paddingBottom: 10,
        tiltDeg: 0,
      };
    }
  }
}

const BADGE_SIZE = 34;

export const SmartCollectionCard = memo(function SmartCollectionCard({
  icon,
  title,
  count,
  statusLabel,
  tone = "accent",
  width,
  height = 80,
  onPress,
}: SmartCollectionCardProps) {
  const { theme, isDark, amoled } = useTheme();
  const palette = getSmartTilePalette(
    tone,
    isDark,
    amoled,
    theme.colors.primary,
    theme.colors.accentContainer,
    theme.colors.onAccentContainer
  );

  const secondaryLabel =
    typeof count === "number"
      ? `${count} ${count === 1 ? "link" : "links"}`
      : statusLabel ?? "";

  return (
    <ExpressivePressable
      accessibilityRole="button"
      accessibilityLabel={`${title}.${secondaryLabel ? ` ${secondaryLabel}.` : ""}`}
      onPress={onPress}
      rippleVariant="bounded"
      onContainerColor={palette.ink}
      style={[
        styles.tile,
        {
          width,
          height,
          backgroundColor: palette.tileBg,
          borderColor: palette.tileBorder,
          paddingHorizontal: palette.paddingHorizontal,
          paddingTop: palette.paddingTop,
          paddingBottom: palette.paddingBottom,
        },
      ]}
    >
      <View
        style={styles.badgeWrap}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <CollectionShapeSurface
          shape={palette.shape}
          width={BADGE_SIZE}
          height={BADGE_SIZE}
          fill={palette.badgeFill}
        />
        <MaterialCommunityIcons
          name={icon}
          size={17}
          color={palette.ink}
          style={tone === "private" ? styles.privateGlyphOffset : undefined}
        />
      </View>

      <View style={styles.copy}>
        <AppText
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          color={theme.colors.onSurface}
          style={styles.title}
        >
          {title}
        </AppText>
        {secondaryLabel ? (
          <AppText
            numberOfLines={1}
            color={theme.colors.onSurfaceVariant}
            style={styles.meta}
          >
            {secondaryLabel}
          </AppText>
        ) : null}
      </View>
    </ExpressivePressable>
  );
});

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 22,
    borderWidth: 1,
    gap: 8,
  },
  badgeWrap: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  privateGlyphOffset: {
    marginTop: -1,
  },
  copy: {
    flex: 1,
    justifyContent: "center",
    gap: 1,
  },
  title: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  meta: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
});
