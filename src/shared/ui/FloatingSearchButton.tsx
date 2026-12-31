import { memo, useCallback, useMemo } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { getBarBottomOffset } from "@/shared/ui/FloatingBottomNavigation";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import {
  CAPSULE_HEIGHT,
  DOCK_SIDE_MARGIN,
  getDockIslandSurfaceStyle,
} from "@/styles/shared/ui/FloatingBottomNavigation.styles";
import { useTheme } from "@/theme";

const PRESS_EASING = Easing.bezier(0.2, 0, 0, 1);

type FloatingSearchButtonProps = {
  onPress: () => void;
};

/**
 * M3 Expressive 56dp floating search circle aligned on the exact baseline
 * of the navigation pill and contextual right FAB.
 */
function FloatingSearchButtonComponent({ onPress }: FloatingSearchButtonProps) {
  const { theme, isDark, amoled } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const pressScale = useSharedValue(1);

  const surfaceStyle = useMemo(
    () => getDockIslandSurfaceStyle(theme.colors, isDark, amoled),
    [amoled, isDark, theme.colors]
  );

  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : pressScale.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (!reduceMotion) {
      pressScale.value = withTiming(0.96, { duration: 100, easing: PRESS_EASING });
    }
  }, [pressScale, reduceMotion]);

  const handlePressOut = useCallback(() => {
    if (reduceMotion) {
      pressScale.value = 1;
      return;
    }
    pressScale.value = withTiming(1, { duration: 140, easing: PRESS_EASING });
  }, [pressScale, reduceMotion]);

  return (
    <Animated.View
      style={[
        styles.outer,
        { bottom: getBarBottomOffset(insets.bottom) },
        surfaceStyle,
        scaleStyle,
      ]}
    >
      <ExpressivePressable
        accessibilityRole="button"
        accessibilityLabel="Search your saved links"
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={() => {
          haptics.light();
          onPress();
        }}
        rippleVariant="circular"
        style={styles.touch}
      >
        <MaterialCommunityIcons
          name="magnify"
          size={22}
          color={theme.colors.onSurface}
        />
      </ExpressivePressable>
    </Animated.View>
  );
}

export const FloatingSearchButton = memo(FloatingSearchButtonComponent);

const styles = StyleSheet.create({
  outer: {
    position: "absolute",
    left: DOCK_SIDE_MARGIN,
    zIndex: 20,
    width: CAPSULE_HEIGHT,
    height: CAPSULE_HEIGHT,
    borderRadius: CAPSULE_HEIGHT / 2,
  },
  touch: {
    flex: 1,
    borderRadius: CAPSULE_HEIGHT / 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
