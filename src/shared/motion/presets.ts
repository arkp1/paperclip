import { Easing } from "react-native-reanimated";

/**
 * Centralized near-critically-damped motion presets.
 * Do NOT mix duration/dampingRatio with mass/stiffness/damping in the same
 * withSpring config.
 */
export const SPRING_MICRO = {
  mass: 0.5,
  stiffness: 650,
  damping: 38,
  overshootClamping: true,
} as const;

export const SPRING_SNAPPY = {
  mass: 0.6,
  stiffness: 520,
  damping: 36,
  overshootClamping: false,
} as const;

export const SPRING_SHEET = {
  mass: 0.65,
  stiffness: 440,
  damping: 35,
  overshootClamping: true,
} as const;

export const EXIT_TIMING = {
  duration: 125,
  easing: Easing.out(Easing.cubic),
} as const;

export const MICRO_TIMING = {
  duration: 110,
  easing: Easing.out(Easing.cubic),
} as const;

export const LIST_LAYOUT_DURATION = 170;
