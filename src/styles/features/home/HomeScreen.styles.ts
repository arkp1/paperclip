import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing[3],
    paddingTop: spacing[4],
    gap: spacing[6],
  },
  header: {
    gap: spacing[2],
  },
  wordmark: {
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  wordmarkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  wordmarkLogoWrap: {
    width: 20,
    height: 20,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    transform: [{ translateY: 1 }],
  },
  wordmarkLogo: {
    width: 40,
    height: 40,
  },
  sectionTitle: {
    fontWeight: "600",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    marginTop: spacing[2],
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing[2],
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  viewAll: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[1],
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  gridItem: {
    width: "48%",
  },
  recentFoldersStrip: {
    paddingHorizontal: spacing[3],
    gap: 12,
    paddingBottom: 2,
  },
  recentFolderCard: {
    width: 156,
    minHeight: 112,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    justifyContent: "space-between",
    gap: spacing[3],
  },
  recentFolderCopy: {
    gap: 1,
  },
  recentFolderTitle: {
    fontWeight: "600",
  },
  list: {
    gap: spacing[3],
  },
  searchField: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    borderRadius: 999,
    borderWidth: 1,
  },
  overviewSection: {
    gap: spacing[3],
  },
  overviewCard: {
    width: "100%",
    height: 240,
    borderRadius: 24,
    borderWidth: 1,
    overflow: "hidden",
    shadowColor: "#1A1625",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
  },
  overviewImage: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  overviewShade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "60%",
    backgroundImage:
      "linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.45) 55%, rgba(0, 0, 0, 0.88) 100%)",
  },
  overviewTitle: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[4],
  },
  overviewTitleText: {
    textShadowColor: "rgba(0, 0, 0, 0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  overviewDots: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: 2,
  },
  overviewDot: {
    height: 6,
    borderRadius: 3,
  },
  overviewDotHit: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
});
