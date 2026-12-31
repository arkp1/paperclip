import { memo, useEffect } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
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
} from "@/styles/shared/ui/FloatingBottomNavigation.styles";
import { shapes, springs, useTheme } from "@/theme";

export type FloatingActionMode = "save" | "create" | "hidden";

type FloatingSaveButtonProps = {
  mode?: FloatingActionMode;
  onPress: () => void;
};

const FAB_PRESS_SPRING = {
  damping: 22,
  stiffness: 280,
  mass: 0.7,
} as const;

const PRESS_EASING = Easing.bezier(0.2, 0, 0, 1);

/**
 * Persistent M3 Expressive 56dp primary FAB (squircle `18px` radius morphing
 * subtly on press with `scale: 0.96`). Transitions cleanly between Save (+)
 * and Create folder (folder+) and fades/scales out on Settings.
 */
function FloatingSaveButtonComponent({
  mode = "save",
  onPress,
}: FloatingSaveButtonProps) {
  const { theme, isDark, amoled } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const iconProgress = useSharedValue(mode === "create" ? 1 : 0);
  const presence = useSharedValue(mode === "hidden" ? 0 : 1);
  const cornerRadius = useSharedValue<number>(shapes.fabRadius);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    const targetIcon = mode === "create" ? 1 : 0;
    const targetPresence = mode === "hidden" ? 0 : 1;
    if (reduceMotion) {
      iconProgress.value = targetIcon;
      presence.value = withTiming(targetPresence, {
        duration: 100,
        easing: Easing.out(Easing.cubic),
      });
      return;
    }
    iconProgress.value = withSpring(targetIcon, springs.fabMorph);
    presence.value = withTiming(targetPresence, {
      duration: 200,
      easing: PRESS_EASING,
    });
  }, [iconProgress, mode, presence, reduceMotion]);

  const buttonStyle = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, presence.value));
    const scale = reduceMotion ? 1 : (0.86 + p * 0.14) * pressScale.value;
    return {
      opacity: p,
      borderRadius: cornerRadius.value,
      transform: [{ scale }],
    };
  });
  const plusStyle = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, iconProgress.value));
    return {
      opacity: 1 - p,
      transform: [
        { rotate: `${iconProgress.value * 45}deg` },
        { scale: 0.68 + (1 - p) * 0.32 },
      ],
    };
  });
  const folderStyle = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, iconProgress.value));
    return {
      opacity: p,
      transform: [
        { rotate: `${(1 - iconProgress.value) * -45}deg` },
        { scale: 0.68 + p * 0.32 },
      ],
    };
  });

  const hidden = mode === "hidden";
  const isAmoled = isDark && amoled;
  return (
    <Animated.View
      pointerEvents={hidden ? "none" : "auto"}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      style={[
        styles.button,
        {
          bottom: getBarBottomOffset(insets.bottom),
          backgroundColor: theme.colors.primary,
          borderWidth: isAmoled ? 0.5 : 0,
          borderColor: "rgba(255, 255, 255, 0.1)",
          shadowColor: "#000000",
          shadowOpacity: isDark ? 0 : 0.14,
          elevation: isDark ? (isAmoled ? 0 : 2) : 4,
        },
        buttonStyle,
      ]}
    >
      <ExpressivePressable
        accessibilityRole="button"
        accessibilityLabel={
          mode === "create" ? "Create folder" : "Save a link"
        }
        onPressIn={() => {
          if (!reduceMotion) {
            cornerRadius.value = withSpring(14, FAB_PRESS_SPRING);
            pressScale.value = withTiming(0.96, {
              duration: 100,
              easing: PRESS_EASING,
            });
          }
        }}
        onPressOut={() => {
          if (reduceMotion) {
            cornerRadius.value = shapes.fabRadius;
            pressScale.value = 1;
            return;
          }
          cornerRadius.value = withSpring(shapes.fabRadius, FAB_PRESS_SPRING);
          pressScale.value = withTiming(1, {
            duration: 140,
            easing: PRESS_EASING,
          });
        }}
        onPress={() => {
          if (hidden) {
            return;
          }
          haptics.light();
          onPress();
        }}
        onContainerColor={theme.colors.onPrimary}
        style={styles.touch}
      >
        <Animated.View style={[styles.icon, plusStyle]}>
          <MaterialCommunityIcons
            name="plus"
            size={26}
            color={theme.colors.onPrimary}
          />
        </Animated.View>
        <Animated.View style={[styles.icon, folderStyle]}>
          <MaterialCommunityIcons
            name="folder-plus-outline"
            size={24}
            color={theme.colors.onPrimary}
          />
        </Animated.View>
      </ExpressivePressable>
    </Animated.View>
  );
}

export const FloatingSaveButton = memo(FloatingSaveButtonComponent);

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    right: DOCK_SIDE_MARGIN,
    zIndex: 20,
    width: CAPSULE_HEIGHT,
    height: CAPSULE_HEIGHT,
    borderRadius: shapes.fabRadius,
    overflow: "hidden",
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  touch: {
    flex: 1,
    borderRadius: shapes.fabRadius,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
