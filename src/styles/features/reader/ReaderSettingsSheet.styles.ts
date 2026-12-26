import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  sheetScroll: {
    maxHeight: 460,
  },
  content: {
    gap: spacing[4],
    paddingBottom: spacing[1],
  },
  section: {
    gap: spacing[2],
  },
  eyebrow: {
    paddingHorizontal: spacing[1],
  },
  optionRow: {
    flexDirection: "row",
    gap: spacing[2],
  },
  optionChipOuter: {
    flex: 1,
    minHeight: 44,
    overflow: "hidden",
  },
  optionChipInner: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[2],
    borderRadius: shapes.chipSelectedRadius,
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 54,
    paddingLeft: spacing[4],
    paddingRight: spacing[2],
  },
  stepperControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[1],
  },
  sizeValue: {
    minWidth: 46,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  colourSwatchRing: {
    flex: 1,
    height: 52,
    borderRadius: 16,
    borderWidth: 2,
    padding: 3,
  },
  colourSwatch: {
    flex: 1,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  toggleCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
    minHeight: 56,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderRadius: shapes.cardRadius,
  },
  toggle: {
    width: 52,
    height: 32,
    borderRadius: 16,
    padding: 4,
    justifyContent: "center",
  },
  toggleThumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
});
