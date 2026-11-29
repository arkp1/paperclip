import { BlurView, BlurTargetView } from "expo-blur";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ComponentRef, ReactNode, RefObject } from "react";

import { useTheme } from "@/theme";

export const FROSTED_HEADER_HEIGHT = 64;

export function FrostedHeader({
  children,
  blurTarget,
}: {
  children: ReactNode;
  blurTarget?: RefObject<ComponentRef<typeof BlurTargetView> | null>;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const dark = theme.scheme === "dark";

  return (
    <View
      pointerEvents="box-none"
      style={[styles.root, { height: insets.top + FROSTED_HEADER_HEIGHT }]}
    >
      <BlurView
        pointerEvents="none"
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        tint={dark ? "dark" : "light"}
        intensity={80}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: dark
              ? "rgba(37, 35, 49, 0.38)"
              : "rgba(247, 244, 238, 0.34)",
          },
        ]}
      />
      <View style={{ paddingTop: insets.top, flex: 1 }}>{children}</View>
      <View
        pointerEvents="none"
        style={[styles.edge, { backgroundColor: theme.colors.outlineVariant }]}
      />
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
  edge: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    opacity: 0.55,
  },
});
