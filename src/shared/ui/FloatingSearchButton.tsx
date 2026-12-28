import { memo } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getBarBottomOffset } from "@/shared/ui/FloatingBottomNavigation";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { spacing, useTheme } from "@/theme";

type FloatingSearchButtonProps = {
  onPress: () => void;
};

/**
 * Temporary experiment: a floating search action mirroring the save button on
 * the opposite side of the navigation capsule.
 */
function FloatingSearchButtonComponent({ onPress }: FloatingSearchButtonProps) {
  const { theme, isDark, amoled } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ExpressivePressable
      accessibilityRole="button"
      accessibilityLabel="Search your saved links"
      onPress={() => {
        haptics.light();
        onPress();
      }}
      rippleVariant="circular"
      style={[
        styles.button,
        {
          bottom: getBarBottomOffset(insets.bottom) + 4,
          backgroundColor: theme.colors.surfaceContainerHigh,
          borderWidth: isDark ? 0.5 : 0,
          borderColor: amoled
            ? "rgba(255, 255, 255, 0.12)"
            : "rgba(255, 255, 255, 0.08)",
          shadowOpacity: isDark ? 0 : 0.12,
          elevation: isDark ? (amoled ? 0 : 2) : 6,
        },
      ]}
    >
      <MaterialCommunityIcons
        name="magnify"
        size={24}
        color={theme.colors.onSurface}
      />
    </ExpressivePressable>
  );
}

export const FloatingSearchButton = memo(FloatingSearchButtonComponent);

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    left: spacing[4],
    zIndex: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    shadowColor: "#1A1625",
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    alignItems: "center",
    justifyContent: "center",
  },
});
