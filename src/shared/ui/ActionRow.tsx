import { View, type StyleProp, type ViewStyle } from "react-native";

import { AppText } from "@/shared/ui/AppText";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { styles } from "@/styles/shared/ui/ActionRow.styles";
import { useTheme } from "@/theme";

type ActionRowProps = {
  icon: IconName;
  label: string;
  supporting?: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  selected?: boolean;
  trailing?: "check" | "chevron";
  role?: "button" | "menuitem";
  style?: StyleProp<ViewStyle>;
};

/**
 * Shared popup row. A chevron is opt-in: only actions that open another screen
 * or sheet should display one.
 */
export function ActionRow({
  icon,
  label,
  supporting,
  onPress,
  destructive = false,
  disabled = false,
  selected = false,
  trailing,
  role = "button",
  style,
}: ActionRowProps) {
  const { theme, isDark } = useTheme();
  const contentColor = destructive
    ? theme.colors.error
    : theme.colors.onSurface;
  const iconColor = disabled
    ? theme.colors.popupMuted
    : destructive
      ? theme.colors.error
      : selected
        ? theme.colors.primary
        : theme.colors.popupMuted;
  const resolvedTrailing = selected ? "check" : trailing;

  return (
    <ExpressivePressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      rippleColor={
        destructive
          ? isDark
            ? "rgba(255, 82, 82, 0.14)"
            : "rgba(198, 40, 40, 0.10)"
          : undefined
      }
      onContainerColor={
        !destructive && selected
          ? theme.colors.onPrimaryContainer
          : undefined
      }
      style={[
        styles.row,
        selected
          ? { backgroundColor: theme.colors.primaryContainer }
          : null,
        disabled ? styles.disabled : null,
        style,
      ]}
    >
      <MaterialCommunityIcons name={icon} size={22} color={iconColor} />
      <View style={styles.copy}>
        <AppText
          variant="bodyLarge"
          color={disabled ? theme.colors.popupMuted : contentColor}
        >
          {label}
        </AppText>
        {supporting ? (
          <AppText variant="bodySmall" color={theme.colors.popupMuted}>
            {supporting}
          </AppText>
        ) : null}
      </View>
      {resolvedTrailing === "check" ? (
        <MaterialCommunityIcons
          name="check"
          size={20}
          color={theme.colors.primary}
        />
      ) : resolvedTrailing === "chevron" ? (
        <MaterialCommunityIcons
          name="chevron-right"
          size={20}
          color={theme.colors.popupMuted}
        />
      ) : null}
    </ExpressivePressable>
  );
}
