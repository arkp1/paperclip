import { StyleSheet, type ViewStyle } from "react-native";

import { createTheme } from "@/theme/themes";
import type { AccentKey } from "@/theme/accents";
import type { ColorScheme } from "@/theme/colors";
import { hexToRgba, mixHex } from "@/theme/colorMath";
import type { ActiveReaderTheme } from "@/features/reader/audio/ReaderAudioProvider";

export type ResolvedPlayerPalette = {
  colors: ColorScheme;
  isDark: boolean;
  amoled: boolean;
  surfaceStyle: ViewStyle;
  sheetSurfaceColor: string;
  hairlineColor: string;
  trackColor: string;
};

/**
 * Resolves the player card and Voice Picker palette from the active Reader
 * theme (when inside Reader) or falls back cleanly to the global app theme.
 */
export function resolvePlayerPalette(
  activeReaderTheme: ActiveReaderTheme | null,
  appColors: ColorScheme,
  appIsDark: boolean,
  appAmoled: boolean,
  accent: AccentKey
): ResolvedPlayerPalette {
  if (activeReaderTheme === "sepia") {
    const sepiaLight = createTheme("light", accent, false).colors;
    const warmSurface = "#F2E9D5";
    const warmContainer = "#E7DBC2";
    const warmContainerHigh = "#DDD0B5";
    const warmInk = "#3B3023";
    const warmMuted = "#6E5E4A";
    const warmPrimary = mixHex(sepiaLight.primary, "#5C4328", 0.25);
    const warmPrimaryContainer = mixHex(warmContainer, warmPrimary, 0.22);
    const warmBorder = "rgba(59, 48, 35, 0.14)";
    const colors: ColorScheme = {
      ...sepiaLight,
      background: "#F4ECD8",
      surface: warmSurface,
      surfaceContainerLowest: warmSurface,
      surfaceContainerLow: "#EDE2CA",
      surfaceContainer: warmContainer,
      surfaceContainerHigh: warmContainerHigh,
      surfaceContainerHighest: "#D5C6A8",
      onSurface: warmInk,
      onSurfaceVariant: warmMuted,
      outline: "#8C7B65",
      outlineVariant: "#CFC0A4",
      primary: warmPrimary,
      onPrimary: "#FAF5E8",
      primaryContainer: warmPrimaryContainer,
      onPrimaryContainer: warmInk,
      accentContainer: warmPrimaryContainer,
      onAccentContainer: warmInk,
    };
    return {
      colors,
      isDark: false,
      amoled: false,
      surfaceStyle: {
        backgroundColor: warmSurface,
        borderWidth: 1,
        borderColor: warmBorder,
        shadowColor: "#2C2217",
        shadowOpacity: 0.12,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 5 },
        elevation: 8,
      },
      sheetSurfaceColor: warmSurface,
      hairlineColor: warmBorder,
      trackColor: "rgba(59, 48, 35, 0.16)",
    };
  }

  let colors = appColors;
  let isDark = appIsDark;
  let amoled = appAmoled;

  if (activeReaderTheme === "amoled") {
    colors = createTheme("dark", accent, true).colors;
    isDark = true;
    amoled = true;
  } else if (activeReaderTheme === "dark") {
    colors = createTheme("dark", accent, false).colors;
    isDark = true;
    amoled = false;
  } else if (activeReaderTheme === "light") {
    colors = createTheme("light", accent, false).colors;
    isDark = false;
    amoled = false;
  }

  const hairlineColor = isDark
    ? amoled
      ? "rgba(255, 255, 255, 0.09)"
      : "rgba(255, 255, 255, 0.06)"
    : hexToRgba(colors.outlineVariant, 0.55);

  return {
    colors,
    isDark,
    amoled,
    surfaceStyle: getMiniPlayerSurfaceStyle(colors, isDark, amoled),
    sheetSurfaceColor: getPlayerSheetSurfaceColor(colors, isDark, amoled),
    hairlineColor,
    trackColor: isDark
      ? "rgba(255, 255, 255, 0.16)"
      : hexToRgba(colors.outlineVariant, 0.55),
  };
}

export const MINI_PLAYER_HEIGHT = 56;
export const MINI_PLAYER_RADIUS = 28;
export const MINI_PLAYER_HORIZONTAL_MARGIN = 14;
export const EXPANDED_PLAYER_HORIZONTAL_MARGIN = 12;
export const EXPANDED_CARD_PADDING = 14;
export const EXPANDED_CARD_INNER_RADIUS = MINI_PLAYER_RADIUS - EXPANDED_CARD_PADDING; // 28 - 14 = 14
export const EXPANDED_CARD_HEIGHT_FALLBACK = 370;

export function getMiniPlayerSurfaceStyle(
  colors: ColorScheme,
  isDark: boolean,
  amoled: boolean
): ViewStyle {
  if (!isDark) {
    return {
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: hexToRgba(colors.outlineVariant, 0.55),
      shadowColor: "#000000",
      shadowOpacity: 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 5 },
      elevation: 8,
    };
  }
  if (amoled) {
    return {
      backgroundColor: mixHex("#141615", colors.primary, 0.03),
      borderWidth: 1,
      borderColor: "rgba(255, 255, 255, 0.09)",
      shadowColor: "#000000",
      shadowOpacity: 0,
      shadowRadius: 0,
      shadowOffset: { width: 0, height: 0 },
      elevation: 0,
    };
  }
  return {
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    shadowColor: "#000000",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  };
}

export function getPlayerSheetSurfaceColor(
  colors: ColorScheme,
  isDark: boolean,
  amoled: boolean
): string {
  if (!isDark) {
    return colors.surfaceContainerLowest;
  }
  if (amoled) {
    return mixHex("#111312", colors.primary, 0.03);
  }
  return colors.surfaceContainerHigh;
}

export const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
    elevation: 50,
  },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#000000",
  },
  card: {
    position: "absolute",
    left: MINI_PLAYER_HORIZONTAL_MARGIN,
    right: MINI_PLAYER_HORIZONTAL_MARGIN,
    borderRadius: MINI_PLAYER_RADIUS,
    overflow: "hidden",
    opacity: 1,
  },

  // Shared circular thumbnail (36x36 collapsed -> scales to 52x52 via GPU transform).
  sharedThumb: {
    position: "absolute",
    left: 10,
    top: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 4,
  },
  sharedThumbImage: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  sharedMonogram: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 15,
    lineHeight: 18,
    fontWeight: "700",
  },

  // Shared title gliding from collapsed row into expanded header slot.
  sharedTitleAnchor: {
    position: "absolute",
    left: 56,
    top: 11,
    right: 92,
    zIndex: 4,
  },
  miniTitle: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 13.5,
    lineHeight: 17,
    fontWeight: "600",
  },

  // Collapsed-only layer (fades out over expand 0 -> 0.28).
  miniLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: MINI_PLAYER_HEIGHT,
    zIndex: 3,
  },
  miniTapZone: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 84,
    bottom: 0,
    justifyContent: "flex-end",
    paddingLeft: 56,
    paddingBottom: 11,
  },
  miniMeta: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 11.5,
    lineHeight: 14,
    fontVariant: ["tabular-nums"],
  },
  miniActions: {
    position: "absolute",
    top: 9,
    right: 4,
    flexDirection: "row",
    alignItems: "center",
  },
  miniIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  progressTrackBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 2.5,
  },
  progressFillBottom: {
    height: 2.5,
  },

  // Expanded controls live in an unconstrained intrinsic-height absolute box
  // measured via onLayout so bottom rows are never clipped and morphing never thrashes Yoga.
  expandedLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: EXPANDED_CARD_PADDING,
    paddingTop: 10,
    paddingBottom: EXPANDED_CARD_PADDING,
    zIndex: 2,
  },
  handleRow: {
    height: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  handleTouch: {
    flex: 1,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 32,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  collapseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  expandedHeader: {
    minHeight: 60,
    paddingLeft: 72,
    paddingRight: 6,
    paddingTop: 2,
    justifyContent: "center",
    gap: 2,
  },
  eyebrow: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "700",
    letterSpacing: 1.4,
  },
  sheetTitle: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 16.5,
    lineHeight: 21,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  sheetDomain: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 12,
    lineHeight: 15,
  },
  scrubberSection: {
    marginTop: 12,
    paddingHorizontal: 6,
    gap: 2,
  },
  seekArea: {
    height: 32,
    justifyContent: "center",
  },
  seekSvgWrap: {
    height: 16,
    width: "100%",
    justifyContent: "center",
  },
  seekThumb: {
    position: "absolute",
    top: 8,
    width: 16,
    height: 16,
    marginLeft: -8,
    borderRadius: 8,
    borderWidth: 2,
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  timeText: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 11.5,
    lineHeight: 15,
    fontVariant: ["tabular-nums"],
  },
  chunkText: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 11,
    lineHeight: 14,
    fontVariant: ["tabular-nums"],
  },
  errorBanner: {
    marginTop: 6,
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: "center",
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 26,
    marginTop: 10,
    marginBottom: 14,
  },
  skipButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  playMorphOuter: {
    width: 68,
    height: 68,
    overflow: "hidden",
  },
  playMorphPressable: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  utilityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  utilityPill: {
    flex: 1,
    height: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 10,
    overflow: "hidden",
  },
  utilityPillText: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
    flexShrink: 1,
  },
  inlineStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
  },
  stripChip: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    overflow: "hidden",
  },
  stripChipText: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
});
