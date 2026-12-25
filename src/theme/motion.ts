import {
  LIST_LAYOUT_DURATION,
  SPRING_MICRO,
  SPRING_SHEET,
  SPRING_SNAPPY,
} from "@/shared/motion/presets";

/**
 * Shared Material 3 Expressive motion tokens. Navigation and selection use
 * tight, near-critically-damped motion; ink does the only longer fade.
 */
export const motion = {
  quick: 100,
  standard: 130,
  dialogIn: 160,
  dialogOut: 125,
  dialogScrimIn: 150,
  dialogScrimOut: 125,
  sheetOut: 130,
  reduceMotionFade: 100,
  menuIn: 160,
  menuOut: 120,
  settingsIn: 200,
  settingsOut: 130,
  immersive: 220,
  ink: 320,
  pressScale: 0.94,
  listLayoutDuration: LIST_LAYOUT_DURATION,
} as const;

export const springs = {
  dialogEnter: SPRING_SNAPPY,
  sheetEnter: SPRING_SHEET,
  sheetSnap: SPRING_SHEET,
  tabPill: SPRING_SNAPPY,
  press: SPRING_MICRO,
  iconPop: SPRING_MICRO,
  swatchPop: SPRING_MICRO,
  fabMorph: SPRING_SNAPPY,
} as const;
