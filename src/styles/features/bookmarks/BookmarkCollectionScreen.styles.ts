import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    gap: 10,
  },
  listContentSegmented: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    gap: shapes.groupGap,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[3],
  },
  emptyFilterCard: {
    borderRadius: shapes.cardRadius,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  column: {
    gap: 10,
  },
  gridRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  gridItem: {
    flex: 1,
    maxWidth: "49%",
  },
});
