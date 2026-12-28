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
import { getBarBottomOffset } from "@/shared/ui/FloatingBottomNavigation";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { spacing, shapes, springs, useTheme } from "@/theme";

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

/**
 * One persistent M3 Expressive primary FAB (squircle `18px` radius morphing
 * subtly on press). It transitions continuously between Save (+) and Create
 * folder (folder+) and smoothly scales & fades out on Settings.
 */
function FloatingSaveButtonComponent({
  mode = "save",
  onPress,
}: FloatingSaveButtonProps) {
  const { theme, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const iconProgress = useSharedValue(mode === "create" ? 1 : 0);
  const presence = useSharedValue(mode === "hidden" ? 0 : 1);
  const cornerRadius = useSharedValue<number>(shapes.fabRadius);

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
    presence.value = withSpring(targetPresence, springs.fabMorph);
  }, [iconProgress, mode, presence, reduceMotion]);

  const buttonStyle = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, presence.value));
    return {
      opacity: p,
      borderRadius: cornerRadius.value,
      transform: [{ scale: reduceMotion ? 1 : Math.max(0, presence.value) }],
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
          shadowOpacity: isDark ? 0.3 : 0.2,
          elevation: isDark ? 3 : 6,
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
          }
        }}
        onPressOut={() => {
          if (!reduceMotion) {
            cornerRadius.value = withSpring(shapes.fabRadius, FAB_PRESS_SPRING);
          }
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
    right: spacing[4],
    zIndex: 20,
    width: 48,
    height: 48,
    borderRadius: shapes.fabRadius,
    overflow: "hidden",
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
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
