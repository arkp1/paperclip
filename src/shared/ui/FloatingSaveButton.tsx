import { useEffect } from "react";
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
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { spacing, springs, useTheme } from "@/theme";

export type FloatingActionMode = "save" | "create" | "hidden";

type FloatingSaveButtonProps = {
  mode?: FloatingActionMode;
  onPress: () => void;
};

/**
 * One persistent primary FAB. It morphs continuously between Save (+) and
 * Create folder (folder+) and smoothly scales & fades out on Settings.
 */
export function FloatingSaveButton({
  mode = "save",
  onPress,
}: FloatingSaveButtonProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const iconProgress = useSharedValue(mode === "create" ? 1 : 0);
  const presence = useSharedValue(mode === "hidden" ? 0 : 1);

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
        },
        buttonStyle,
      ]}
    >
      <ScalePressable
        accessibilityRole="button"
        accessibilityLabel={
          mode === "create" ? "Create folder" : "Save a link"
        }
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
      </ScalePressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    right: spacing[4],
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
