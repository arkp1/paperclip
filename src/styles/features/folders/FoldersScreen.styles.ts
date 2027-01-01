import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    gap: 12,
  },
  header: {
    gap: 18,
    marginBottom: spacing[1],
  },
  shortcutsGrid: {
    gap: 10,
  },
  shortcutsRow: {
    flexDirection: "row",
    gap: 10,
  },
  titleBar: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[4],
    paddingBottom: spacing[3],
  },
  screenTitle: {
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing[1],
  },
  sectionTitle: {
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  sectionCount: {
    fontVariant: ["tabular-nums"],
  },
  gridRow: {
    gap: 12,
  },
  gridCell: {
    flex: 1,
  },
  gridSpacer: {
    flex: 1,
  },
});
