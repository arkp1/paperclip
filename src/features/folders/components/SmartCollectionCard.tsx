import { StyleSheet, View } from "react-native";

import { AppText } from "@/shared/ui/AppText";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { styles } from "@/styles/features/folders/SmartCollectionCard.styles";
import { useTheme } from "@/theme";

export type SmartCollectionTone =
  | "accent"
  | "favorites"
  | "uncategorized"
  | "private";

type SmartCollectionCardProps = {
  icon: IconName;
  title: string;
  subtitle: string;
  /** Optional bold display count shown top-right (tabular numerals). */
  count?: number;
  /** Optional compact status pill shown top-right (e.g. "Locked" / "Unlocked"). */
  statusLabel?: string;
  tone?: SmartCollectionTone;
  onPress: () => void;
};

type BadgePalette = {
  background: string;
  foreground: string;
  border: string;
  cardBorder: string;
};

function getBadgePalette(
  tone: SmartCollectionTone,
  isDark: boolean,
  amoled: boolean,
  primaryContainer: string,
  onPrimaryContainer: string
): BadgePalette {
  switch (tone) {
    case "favorites":
      if (amoled && isDark) {
        return {
          background: "#26191E",
          foreground: "#F0B8C3",
          border: "rgba(240, 184, 195, 0.2)",
          cardBorder: "rgba(240, 184, 195, 0.14)",
        };
      }
      if (isDark) {
        return {
          background: "#432E36",
          foreground: "#EBB7C1",
          border: "rgba(235, 183, 193, 0.2)",
          cardBorder: "rgba(235, 183, 193, 0.14)",
        };
      }
      return {
        background: "#F6E2E5",
        foreground: "#9A4A57",
        border: "rgba(154, 74, 87, 0.16)",
        cardBorder: "rgba(154, 74, 87, 0.11)",
      };
    case "uncategorized":
      if (amoled && isDark) {
        return {
          background: "#1C1C1F",
          foreground: "#C4C1C8",
          border: "rgba(255, 255, 255, 0.12)",
          cardBorder: "rgba(255, 255, 255, 0.1)",
        };
      }
      if (isDark) {
        return {
          background: "#333238",
          foreground: "#C4C1C8",
          border: "rgba(255, 255, 255, 0.12)",
          cardBorder: "rgba(255, 255, 255, 0.1)",
        };
      }
      return {
        background: "#E8E6E3",
        foreground: "#5A5652",
        border: "rgba(90, 86, 82, 0.15)",
        cardBorder: "rgba(90, 86, 82, 0.1)",
      };
    case "private":
      if (amoled && isDark) {
        return {
          background: "#171C2B",
          foreground: "#B8C8F0",
          border: "rgba(184, 200, 240, 0.2)",
          cardBorder: "rgba(184, 200, 240, 0.14)",
        };
      }
      if (isDark) {
        return {
          background: "#2B334D",
          foreground: "#B8C8F0",
          border: "rgba(184, 200, 240, 0.2)",
          cardBorder: "rgba(184, 200, 240, 0.14)",
        };
      }
      return {
        background: "#DEE4F4",
        foreground: "#3E4E7A",
        border: "rgba(62, 78, 122, 0.16)",
        cardBorder: "rgba(62, 78, 122, 0.11)",
      };
    case "accent":
    default:
      return {
        background: primaryContainer,
        foreground: onPrimaryContainer,
        border: isDark
          ? "rgba(185, 168, 226, 0.2)"
          : "rgba(104, 83, 184, 0.16)",
        cardBorder: isDark
          ? "rgba(185, 168, 226, 0.14)"
          : "rgba(104, 83, 184, 0.12)",
      };
  }
}

export function SmartCollectionCard({
  icon,
  title,
  subtitle,
  count,
  statusLabel,
  tone = "accent",
  onPress,
}: SmartCollectionCardProps) {
  const { theme, isDark, amoled } = useTheme();
  const badge = getBadgePalette(
    tone,
    isDark,
    amoled,
    theme.colors.primaryContainer,
    theme.colors.onPrimaryContainer
  );

  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}.${typeof count === "number" ? ` ${count}.` : ""}`}
      onPress={onPress}
      scaleTo={0.975}
      style={[
        styles.card,
        localStyles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: badge.cardBorder,
        },
      ]}
    >
      <View style={localStyles.topRow}>
        <View
          style={[
            styles.iconTile,
            {
              backgroundColor: badge.background,
              borderWidth: 1,
              borderColor: badge.border,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={icon}
            size={19}
            color={badge.foreground}
          />
        </View>

        {typeof count === "number" ? (
          <AppText
            variant="titleMedium"
            color={theme.colors.onSurfaceVariant}
            style={localStyles.countText}
          >
            {count}
          </AppText>
        ) : statusLabel ? (
          <View
            style={[
              localStyles.statusPill,
              {
                backgroundColor: badge.background,
                borderColor: badge.border,
              },
            ]}
          >
            <AppText
              variant="labelSmall"
              color={badge.foreground}
              numberOfLines={1}
            >
              {statusLabel}
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.copy}>
        <AppText
          variant="titleSmall"
          numberOfLines={1}
          style={{ fontWeight: "600" }}
        >
          {title}
        </AppText>
        <AppText
          variant="bodySmall"
          color={theme.colors.onSurfaceVariant}
          numberOfLines={1}
        >
          {subtitle}
        </AppText>
      </View>
    </ScalePressable>
  );
}

const localStyles = StyleSheet.create({
  card: {
    minHeight: 102,
    justifyContent: "space-between",
  },
  topRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  countText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
});

