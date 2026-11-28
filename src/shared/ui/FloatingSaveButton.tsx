import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { getBarBottomOffset } from "@/shared/ui/FloatingBottomNavigation";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { spacing, useTheme } from "@/theme";

export type FloatingActionMode = "save" | "create" | "hidden";

type FloatingSaveButtonProps = {
  mode?: FloatingActionMode;
  onPress: () => void;
};

const MODE_MS = 220;
const EXIT_MS = 180;

/**
 * One persistent primary FAB. It changes purpose on Folders and retreats into
 * the navigation capsule on Settings instead of being mounted per screen.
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
      presence.value = targetPresence;
      return;
    }
    iconProgress.value = withTiming(targetIcon, {
      duration: MODE_MS,
      easing: Easing.bezier(0.2, 0, 0, 1),
    });
    presence.value = withTiming(targetPresence, {
      duration: targetPresence ? MODE_MS : EXIT_MS,
      easing: Easing.bezier(0.2, 0, 0, 1),
    });
  }, [iconProgress, mode, presence, reduceMotion]);

  const buttonStyle = useAnimatedStyle(() => ({
    opacity: presence.value,
    transform: [
      { translateX: (1 - presence.value) * -26 },
      { translateY: (1 - presence.value) * 16 },
      { scale: 0.86 + presence.value * 0.14 },
    ],
  }));
  const plusStyle = useAnimatedStyle(() => ({
    opacity: 1 - iconProgress.value,
    transform: [
      { rotate: `${iconProgress.value * 80}deg` },
      { scale: 0.78 + (1 - iconProgress.value) * 0.22 },
    ],
  }));
  const folderStyle = useAnimatedStyle(() => ({
    opacity: iconProgress.value,
    transform: [
      { rotate: `${(1 - iconProgress.value) * -55}deg` },
      { scale: 0.78 + iconProgress.value * 0.22 },
    ],
  }));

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
