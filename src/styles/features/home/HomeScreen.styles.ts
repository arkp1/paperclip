import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[4],
    gap: spacing[5],
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
    minHeight: 36,
  },
  wordmarkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  wordmarkLogoWrap: {
    width: 22,
    height: 22,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    transform: [{ translateY: 1 }],
  },
  wordmarkLogo: {
    width: 42,
    height: 42,
  },
  wordmark: {
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: shapes.pillRadius,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontVariant: ["tabular-nums"],
  },
  heroSection: {
    gap: spacing[2],
  },
  heroDots: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: 2,
  },
  sectionBlock: {
    gap: spacing[3],
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  viewAll: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingVertical: 5,
    paddingLeft: 10,
    paddingRight: 6,
    borderRadius: shapes.pillRadius,
    overflow: "hidden",
  },
  recentFoldersStrip: {
    paddingHorizontal: spacing[4],
    gap: 10,
    paddingBottom: 2,
  },
  recentFolderCard: {
    width: 144,
    minHeight: 106,
    borderRadius: shapes.cardRadius,
    overflow: "hidden",
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    justifyContent: "space-between",
    gap: spacing[2],
  },
  recentFolderCopy: {
    gap: 2,
  },
  recentFolderTitle: {
    fontWeight: "600",
  },
  recentFolderCount: {
    fontVariant: ["tabular-nums"],
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  emptyFilterCard: {
    borderRadius: shapes.cardRadius,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
});
