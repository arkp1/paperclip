import { View } from "react-native";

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
  tone?: SmartCollectionTone;
  onPress: () => void;
};

type BadgePalette = {
  background: string;
  foreground: string;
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
        return { background: "#26191E", foreground: "#F0B8C3" };
      }
      if (isDark) {
        return { background: "#432E36", foreground: "#EBB7C1" };
      }
      return { background: "#F6E2E5", foreground: "#9A4A57" };
    case "uncategorized":
      if (amoled && isDark) {
        return { background: "#1C1C1F", foreground: "#C4C1C8" };
      }
      if (isDark) {
        return { background: "#333238", foreground: "#C4C1C8" };
      }
      return { background: "#E8E6E3", foreground: "#5A5652" };
    case "private":
      if (amoled && isDark) {
        return { background: "#171C2B", foreground: "#B8C8F0" };
      }
      if (isDark) {
        return { background: "#2B334D", foreground: "#B8C8F0" };
      }
      return { background: "#DEE4F4", foreground: "#3E4E7A" };
    case "accent":
    default:
      return {
        background: primaryContainer,
        foreground: onPrimaryContainer,
      };
  }
}

export function SmartCollectionCard({
  icon,
  title,
  subtitle,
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
  const borderColor =
    amoled && isDark ? "rgba(255, 255, 255, 0.11)" : theme.colors.outlineVariant;

  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}.`}
      onPress={onPress}
      scaleTo={0.985}
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor,
        },
      ]}
    >
      <View style={[styles.iconTile, { backgroundColor: badge.background }]}>
        <MaterialCommunityIcons
          name={icon}
          size={20}
          color={badge.foreground}
        />
      </View>

      <View style={styles.copy}>
        <AppText variant="titleSmall" numberOfLines={1}>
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

