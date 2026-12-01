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

type FloatingSaveButtonProps = {
  activeIndex: number;
  progress: SharedValue<number>;
  hidden: boolean;
  onPress: () => void;
};

/**
 * One persistent primary FAB. Its morph and visibility are interpolated from
 * the tab pager position, so it moves with the finger rather than a timer.
 */
export function FloatingSaveButton({
  activeIndex,
  progress,
  hidden,
  onPress,
}: FloatingSaveButtonProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const buttonStyle = useAnimatedStyle(() => {
    const presence = mainTabPresence("action", progress.value);
    return {
      opacity: presence,
      transform: reduceMotion
        ? []
        : [
            { translateX: (1 - presence) * -48 },
            { scale: 0.86 + presence * 0.14 },
          ],
    };
  });
  const plusStyle = useAnimatedStyle(() => {
    const morph = Math.max(0, Math.min(1, progress.value));
    return {
      opacity: 1 - morph,
      transform: [
        { rotate: `${morph * 80}deg` },
        { scale: 0.78 + (1 - morph) * 0.22 },
      ],
    };
  });
  const folderStyle = useAnimatedStyle(() => {
    const morph = Math.max(0, Math.min(1, progress.value));
    return {
      opacity: morph,
      transform: [
        { rotate: `${(1 - morph) * -55}deg` },
        { scale: 0.78 + morph * 0.22 },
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
        buttonStyle,
      ]}
    >
      <ScalePressable
        accessibilityRole="button"
        accessibilityLabel={
          activeIndex === 1 ? "Create folder" : "Save a link"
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
