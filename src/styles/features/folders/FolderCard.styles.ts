import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  card: {
    width: "100%",
    minHeight: 120,
    borderRadius: shapes.cardRadius,
    overflow: "hidden",
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    justifyContent: "space-between",
    gap: spacing[3],
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  moreButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -4,
    marginRight: -6,
  },
  copy: {
    gap: 2,
  },
  name: {
    fontWeight: "600",
  },
  count: {
    fontVariant: ["tabular-nums"],
  },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[1],
  },
});
