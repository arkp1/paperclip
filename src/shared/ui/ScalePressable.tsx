import {
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { ReactNode } from "react";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import {
  ExpressivePressable,
  type RippleVariant,
} from "@/shared/ui/ExpressivePressable";
import { springs } from "@/theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type ScalePressableProps = Omit<PressableProps, "style" | "android_ripple"> & {
  style?: StyleProp<ViewStyle>;
  /**
   * Controls press feedback:
   * - `"radial"` (default): native Android touch-origin Material ripple via
   *   `<ExpressivePressable>` (`foreground: true`, exact corner clipping, zero
   *   scale shrink, zero opacity dim).
   * - `"scale"`: subtle spring scale only (used for circular swatch pickers).
   * - `"none"`: completely steady press surface.
   */
  pressFeedback?: "radial" | "scale" | "none";
  scaleTo?: number;
  inkColor?: string;
  onContainerColor?: string;
  rippleVariant?: RippleVariant;
  rippleRadius?: number;
  children: ReactNode;
};

/**
 * Compatibility wrapper around `<ExpressivePressable>`. Default `"radial"`
 * feedback now delegates straight to native Android `android_ripple` so every
 * existing interactive surface gets touch-accurate clipped Material ink with
 * zero JS circle or competing scale/opacity fade.
 */
export function ScalePressable({
  style,
  pressFeedback = "radial",
  scaleTo = 0.96,
  inkColor,
  onContainerColor,
  rippleVariant = "bounded",
  rippleRadius,
  children,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: ScalePressableProps) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  if (pressFeedback !== "scale") {
    return (
      <ExpressivePressable
        {...rest}
        disabled={disabled}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        rippleColor={inkColor}
        onContainerColor={onContainerColor}
        rippleVariant={pressFeedback === "none" ? "none" : rippleVariant}
        rippleRadius={rippleRadius}
        style={style}
      >
        {children}
      </ExpressivePressable>
    );
  }

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        if (!disabled && !reduceMotion) {
          scale.value = withSpring(scaleTo, springs.press);
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        if (!reduceMotion) {
          scale.value = withSpring(1, springs.press);
        } else {
          scale.value = 1;
        }
        onPressOut?.(event);
      }}
      style={[style, scaleStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}
