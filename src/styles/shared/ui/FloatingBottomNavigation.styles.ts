import { StyleSheet, type ViewStyle } from "react-native";

import type { ColorScheme } from "@/theme/colors";
import { hexToRgba, mixHex } from "@/theme/colorMath";

export const CAPSULE_HEIGHT = 56;
export const CAPSULE_PADDING = 6;
export const INDICATOR_HEIGHT = 44;
export const INDICATOR_RADIUS = 22;
export const DOCK_SIDE_MARGIN = 12;
export const DOCK_MIN_BOTTOM_INSET = 12;
export const DOCK_BOTTOM_GAP = 8;

export function getDockIslandSurfaceStyle(
  colors: ColorScheme,
  isDark: boolean,
  amoled: boolean
): ViewStyle {
  if (!isDark) {
    return {
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: hexToRgba(colors.outlineVariant, 0.45),
      shadowColor: "#000000",
      shadowOpacity: 0.08,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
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
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 2,
  };
}

export const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    paddingLeft: 76,
    paddingRight: 76,
  },
  capsule: {
    flexDirection: "row",
    alignItems: "center",
    height: CAPSULE_HEIGHT,
    // Account for the 1dp island border so inner pills sit at an exact 6dp inset
    // on top, bottom, left, and right from the outer 56dp/28dp capsule edge.
    paddingHorizontal: CAPSULE_PADDING - 1,
    paddingVertical: CAPSULE_PADDING - 1,
    borderRadius: CAPSULE_HEIGHT / 2,
  },
  item: {
    width: "100%",
    height: INDICATOR_HEIGHT,
    borderRadius: INDICATOR_RADIUS,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
    overflow: "hidden",
  },
  itemLabelText: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "600",
    letterSpacing: 0.1,
    flexShrink: 0,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  selectionPill: {
    position: "absolute",
    left: 0,
    // 1dp border + 5dp top = exact 6dp top & bottom symmetry inside 56dp capsule.
    top: CAPSULE_PADDING - 1,
    height: INDICATOR_HEIGHT,
    borderRadius: INDICATOR_RADIUS,
  },
});
