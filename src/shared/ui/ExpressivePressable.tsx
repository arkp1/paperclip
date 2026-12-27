import { useMemo, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  type PressableAndroidRippleConfig,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { getContainerRippleColor, useTheme } from "@/theme";

export type RippleVariant = "bounded" | "circular" | "borderless" | "none";

export type ExpressivePressableProps = Omit<
  PressableProps,
  "style" | "android_ripple"
> & {
  style?: StyleProp<ViewStyle>;
  /**
   * Explicit ripple ink color (e.g. `rgba(...)`). When omitted, uses
   * `onContainerColor` (at 14% opacity) if provided, otherwise the active
   * theme surface ripple token (`rgba(0,0,0,0.08)` light /
   * `rgba(255,255,255,0.12)` dark & AMOLED).
   */
  rippleColor?: string;
  /** Content hex color of an accent / primary / destructive container. */
  onContainerColor?: string;
  /**
   * Controls native Android ripple configuration and corner clipping:
   * - `"bounded"` (default): `foreground: true, borderless: false`, clipped via
   *   `overflow: "hidden"` to the view's exact corner radii (including
   *   asymmetric segmented-list radii).
   * - `"circular"`: same as `"bounded"` with `borderRadius: 999`.
   * - `"borderless"`: `borderless: true` with tight circular `rippleRadius`
   *   (defaults to `20`), ideal for compact icon buttons (`⋮`, clear, close).
   * - `"none"`: disables Android ripple completely.
   */
  rippleVariant?: RippleVariant;
  /** Explicit radius (dp) for `"borderless"` circular icon ripples. */
  rippleRadius?: number;
  children: ReactNode;
};

/**
 * Builds the canonical Material 3 Android ripple config used across Paperclip.
 * Bounded ripples always use `foreground: true` so the radial wave renders
 * above opaque tonal surfaces and thumbnails instead of hiding underneath.
 */
export function buildRippleConfig(
  color: string,
  variant: RippleVariant = "bounded",
  radius?: number
): PressableAndroidRippleConfig | undefined {
  if (variant === "none") {
    return undefined;
  }
  if (variant === "borderless") {
    return {
      color,
      borderless: true,
      radius: radius ?? 20,
    };
  }
  return {
    color,
    foreground: true,
    borderless: false,
  };
}

/**
 * Resolves a ripple color string from either an explicit color (`rgba(...)`
 * or hex) or the active theme's surface ripple token.
 */
export function resolveRippleColor(
  themeRipple: string,
  rippleColor?: string,
  onContainerColor?: string
): string {
  if (rippleColor) {
    if (rippleColor.startsWith("rgba(") || rippleColor.startsWith("hsla(")) {
      return rippleColor;
    }
    return getContainerRippleColor(rippleColor, 0.14);
  }
  if (onContainerColor) {
    return getContainerRippleColor(onContainerColor, 0.14);
  }
  return themeRipple;
}

/**
 * Single reusable native Material ripple surface. Uses React Native's native
 * `Pressable` directly (no competing JS `Gesture.Tap()`) so Android preserves
 * exact `ACTION_DOWN (x, y)` touch-origin ripples with zero opacity dimming.
 */
export function ExpressivePressable({
  style,
  rippleColor,
  onContainerColor,
  rippleVariant = "bounded",
  rippleRadius,
  disabled,
  children,
  ...rest
}: ExpressivePressableProps) {
  const { theme } = useTheme();
  const androidRipple = useMemo(() => {
    if (disabled) {
      return undefined;
    }
    const resolvedColor = resolveRippleColor(
      theme.colors.ripple,
      rippleColor,
      onContainerColor
    );
    return buildRippleConfig(resolvedColor, rippleVariant, rippleRadius);
  }, [
    disabled,
    onContainerColor,
    rippleColor,
    rippleRadius,
    rippleVariant,
    theme.colors.ripple,
  ]);

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      android_ripple={androidRipple}
      style={[
        style,
        rippleVariant === "bounded" ? styles.boundedClip : null,
        rippleVariant === "circular" ? styles.circularClip : null,
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boundedClip: {
    overflow: "hidden",
  },
  circularClip: {
    borderRadius: 999,
    overflow: "hidden",
  },
});
