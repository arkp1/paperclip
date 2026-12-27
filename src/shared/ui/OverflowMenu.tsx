import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { SPRING_SNAPPY } from "@/shared/motion/presets";
import { styles } from "@/styles/shared/ui/OverflowMenu.styles";
import { motion, spacing, useTheme } from "@/theme";

type OverflowMenuProps = {
  visible: boolean;
  anchor: MenuAnchor;
  onClose: () => void;
  children: ReactNode;
};

const MENU_WIDTH = 236;

/**
 * Anchored three-dot overflow menu. It opens from the measured trigger point
 * so the top-right transform origin follows the actual button position.
 */
export function OverflowMenu({
  visible,
  anchor,
  onClose,
  children,
}: OverflowMenuProps) {
  const { theme, isDark, amoled } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [rendered, setRendered] = useState(visible);
  const visibleRef = useRef(visible);
  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      if (visible) {
        setRendered(true);
        progress.value = withTiming(1, { duration: motion.reduceMotionFade });
      } else {
        progress.value = withTiming(
          0,
          { duration: motion.reduceMotionFade },
          (finished) => {
            if (finished && !visibleRef.current) {
              runOnJS(setRendered)(false);
            }
          }
        );
      }
      return;
    }

    if (visible) {
      setRendered(true);
      progress.value = 0;
      progress.value = withSpring(1, SPRING_SNAPPY);
      return;
    }

    progress.value = withTiming(
      0,
      {
        duration: motion.menuOut,
        easing: Easing.bezier(0.4, 0, 1, 1),
      },
      (finished) => {
        if (finished && !visibleRef.current) {
          runOnJS(setRendered)(false);
        }
      }
    );
  }, [progress, reduceMotion, visible]);

  useEffect(() => {
    if (!rendered) {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose, rendered]);

  const surfaceStyle = useAnimatedStyle(() => {
    const value = Math.min(1, progress.value);
    return {
      opacity: value,
      transform: [
        { translateY: (1 - value) * 6 },
        { scale: 0.92 + value * 0.08 },
      ],
    };
  });

  if (!rendered) {
    return null;
  }

  const menuWidth = Math.min(MENU_WIDTH, width - 24);
  const anchorX = anchor.x > 0 ? anchor.x : width - 12;
  const right = Math.min(
    Math.max(12, width - anchorX),
    Math.max(12, width - menuWidth - 12)
  );
  const bottomLimit = height - insets.bottom - 88;
  const estimatedHeight = Math.min(
    360,
    Children.count(children) * 52 + spacing[2]
  );
  const belowTop = anchor.y + 8;
  const top =
    belowTop + estimatedHeight <= bottomLimit
      ? belowTop
      : Math.max(insets.top + 8, anchor.y - estimatedHeight - 8);
  const maxHeight = Math.min(360, Math.max(120, bottomLimit - top));

  return (
    <View style={styles.root}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel="Dismiss menu"
      />
      <Animated.View
        accessibilityViewIsModal
        needsOffscreenAlphaCompositing
        renderToHardwareTextureAndroid
        style={[
          styles.menu,
          {
            top,
            right,
            width: menuWidth,
            maxHeight,
            borderRadius: 20,
            backgroundColor: theme.colors.surfaceContainerHigh,
            borderColor:
              amoled && isDark
                ? "rgba(255, 255, 255, 0.1)"
                : "transparent",
            borderWidth: amoled && isDark ? 1 : 0,
            elevation: amoled ? 8 : 14,
          },
          surfaceStyle,
        ]}
      >
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}
