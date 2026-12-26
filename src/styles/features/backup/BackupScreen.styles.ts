import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
    gap: spacing[5],
  },
  heroCard: {
    padding: spacing[5],
    gap: spacing[3],
  },
  heroHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  heroBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  heroCopy: {
    flex: 1,
    gap: 2,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
  },
  infoBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginTop: 1,
  },
  infoText: {
    flex: 1,
    lineHeight: 19,
  },
  actions: {
    gap: spacing[3],
  },
  statusCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
    borderRadius: shapes.cardRadius,
  },
  statusText: {
    flex: 1,
    fontVariant: ["tabular-nums"],
  },
});
