import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";

import { mainTabPresence } from "@/features/navigation/mainTabVisibility";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { getBarBottomOffset } from "@/shared/ui/FloatingBottomNavigation";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { spacing, useTheme } from "@/theme";

type FloatingSearchButtonProps = {
  progress: SharedValue<number>;
  hidden: boolean;
  onPress: () => void;
};

/**
 * Temporary experiment: a floating search action mirroring the save button on
 * the opposite side of the navigation capsule. Visibility uses the same
 * per-tab control map as the primary action button.
 */
export function FloatingSearchButton({
  progress,
  hidden,
  onPress,
}: FloatingSearchButtonProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const style = useAnimatedStyle(() => {
    const presence = mainTabPresence("search", progress.value);
    return {
      opacity: presence,
      transform: reduceMotion
        ? []
        : [
            { translateX: (1 - presence) * 48 },
            { scale: 0.86 + presence * 0.14 },
          ],
    };
  });

  return (
    <Animated.View
      pointerEvents={hidden ? "none" : "auto"}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      style={[
        styles.button,
        {
          bottom: getBarBottomOffset(insets.bottom) + 4,
          backgroundColor: theme.colors.primary,
          shadowColor: theme.colors.onSurface,
        },
        style,
      ]}
    >
      <ScalePressable
        accessibilityRole="button"
        accessibilityLabel="Search your saved links"
        onPress={() => {
          if (hidden) {
            return;
          }
          haptics.light();
          onPress();
        }}
        scaleTo={0.94}
        inkColor={theme.colors.onPrimary}
        style={styles.touch}
      >
        <MaterialCommunityIcons
          name="magnify"
          size={24}
          color={theme.colors.onPrimary}
        />
      </ScalePressable>
    </Animated.View>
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
    elevation: 6,
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  touch: {
    flex: 1,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
});
