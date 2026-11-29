import { BlurView, BlurTargetView } from "expo-blur";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ComponentRef, ReactNode, RefObject } from "react";
import { useEffect } from "react";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { useTheme } from "@/theme";

export const FROSTED_HEADER_HEIGHT = 64;

export function FrostedHeader({
  children,
  blurTarget,
  scrolled = true,
}: {
  children: ReactNode;
  blurTarget?: RefObject<ComponentRef<typeof BlurTargetView> | null>;
  scrolled?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { theme } = useTheme();
  const presence = useSharedValue(scrolled ? 1 : 0);

  useEffect(() => {
    const target = scrolled ? 1 : 0;
    presence.value = reduceMotion
      ? target
      : withTiming(target, {
          duration: scrolled ? 180 : 140,
          easing: Easing.bezier(0.2, 0, 0, 1),
        });
  }, [presence, reduceMotion, scrolled]);

  const surfaceStyle = useAnimatedStyle(() => ({
    opacity: presence.value,
  }));

  return (
    <View
      pointerEvents="box-none"
      style={[styles.root, { height: insets.top + FROSTED_HEADER_HEIGHT }]}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, surfaceStyle]}
      >
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          tint={theme.scheme === "dark" ? "dark" : "extraLight"}
          intensity={75}
          blurReductionFactor={3}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: theme.colors.background,
              opacity: 0.42,
            },
          ]}
        />
      </Animated.View>
      <View style={{ paddingTop: insets.top, flex: 1 }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    overflow: "hidden",
  },
});
