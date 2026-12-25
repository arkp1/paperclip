import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getBarBottomOffset } from "@/shared/ui/FloatingBottomNavigation";
import { ScalePressable } from "@/shared/ui/ScalePressable";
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
export function FloatingSearchButton({ onPress }: FloatingSearchButtonProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityLabel="Search your saved links"
      onPress={() => {
        haptics.light();
        onPress();
      }}
      scaleTo={0.94}
      inkColor={theme.colors.onSurfaceVariant}
      style={[
        styles.button,
        {
          bottom: getBarBottomOffset(insets.bottom) + 4,
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.outlineVariant,
        },
      ]}
    >
      <MaterialCommunityIcons
        name="magnify"
        size={24}
        color={theme.colors.onSurfaceVariant}
      />
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    left: spacing[4],
    zIndex: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    shadowColor: "#1A1625",
    elevation: 6,
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    alignItems: "center",
    justifyContent: "center",
  },
});
