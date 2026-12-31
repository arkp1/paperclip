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
  },
  sectionTitle: {
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  seeAllPill: {
    height: 48,
    borderRadius: 24,
    paddingHorizontal: spacing[5],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[2],
    overflow: "hidden",
  },
  seeAllPillText: {
    fontWeight: "600",
  },
  recentFoldersStrip: {
    paddingHorizontal: spacing[4],
    gap: 10,
    paddingBottom: 2,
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
