import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: spacing[2],
    paddingBottom: spacing[2],
    paddingLeft: spacing[2],
    paddingRight: spacing[4],
    gap: spacing[1],
  },
  backTarget: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  searchArea: {
    flex: 1,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingTop: spacing[1],
    paddingBottom: spacing[2],
  },
  listContent: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    gap: shapes.groupGap,
  },
  resultsCount: {
    paddingHorizontal: spacing[1],
    paddingBottom: spacing[2],
    fontVariant: ["tabular-nums"],
  },
  stateCard: {
    borderRadius: shapes.cardRadius,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[6],
    alignItems: "center",
    gap: spacing[2],
    marginTop: spacing[2],
  },
  stateIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing[1],
  },
  emptyFilterCard: {
    borderRadius: shapes.cardRadius,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    marginTop: spacing[2],
  },
  centeredText: {
    textAlign: "center",
  },
});
