import type { ViewStyle } from "react-native";

import type { Theme } from "@/theme";

export const SHEET_HEADER_HEIGHT = 36;
export const SHEET_HANDLE_WIDTH = 36;
export const SHEET_HANDLE_HEIGHT = 4;
export const SHEET_HANDLE_RADIUS = 2;

export function getSheetHandleColor(isDark: boolean): string {
  return isDark ? "rgba(255, 255, 255, 0.24)" : "rgba(40, 36, 49, 0.22)";
}

export function getSheetBorderStyle(
  isDark: boolean,
  amoled: boolean
): Pick<ViewStyle, "borderColor" | "borderTopWidth"> {
  const isAmoled = amoled && isDark;
  return {
    borderColor: isAmoled ? "rgba(255, 255, 255, 0.1)" : "transparent",
    borderTopWidth: isAmoled ? 1 : 0,
  };
}

export function getSheetRadiusStyle(
  theme: Theme
): Pick<
  ViewStyle,
  | "borderTopLeftRadius"
  | "borderTopRightRadius"
  | "borderBottomLeftRadius"
  | "borderBottomRightRadius"
> {
  return {
    borderTopLeftRadius: theme.shapes.sheet,
    borderTopRightRadius: theme.shapes.sheet,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  };
}

export function getSheetSurfaceColor(
  theme: Theme,
  isDark: boolean,
  preferPureLight = false
): string {
  if (!isDark && preferPureLight) {
    return theme.colors.surface;
  }
  return theme.colors.surfaceContainerHigh;
}
