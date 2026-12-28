import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  gridCard: {
    flex: 1,
    width: "100%",
    borderRadius: shapes.cardRadius,
    overflow: "hidden",
  },
  cardsCard: {
    width: "100%",
    borderRadius: shapes.cardRadius,
    overflow: "hidden",
  },
  listCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingVertical: spacing[3],
    paddingLeft: spacing[3],
    paddingRight: spacing[2],
    borderRadius: shapes.cardRadius,
    overflow: "hidden",
  },
  gridContent: {
    flex: 1,
    padding: spacing[3],
    gap: spacing[1],
  },
  cardsContent: {
    padding: spacing[4],
    gap: 5,
  },
  listContent: {
    flex: 1,
    justifyContent: "center",
    gap: 3,
  },
  listMetaStack: {
    gap: 3,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  metaRowWithAction: {
    paddingRight: 32,
  },
  metaIcon: {
    flexShrink: 0,
    marginRight: 4,
  },
  metaDomain: {
    flexShrink: 1,
    minWidth: 0,
    fontVariant: ["tabular-nums"],
  },
  metaTrailing: {
    flexShrink: 0,
    fontVariant: ["tabular-nums"],
  },
  matchContext: {
    marginTop: 1,
    opacity: 0.85,
  },
  titleBlock: {
    fontWeight: "600",
    lineHeight: 20,
  },
  gridTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "600",
  },
  listTitle: {
    fontWeight: "600",
    lineHeight: 19,
  },
  cardFooter: {
    marginTop: "auto",
    gap: 6,
  },
  cardsFooter: {
    marginTop: 2,
    gap: 6,
  },
  moreButton: {
    position: "absolute",
    bottom: spacing[2],
    right: spacing[2],
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 3,
  },
  listMoreButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  progressBar: {
    marginTop: 4,
  },
  progressBarWithAction: {
    marginRight: 34,
  },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  monogramText: {
    fontWeight: "700",
    fontSize: 22,
    lineHeight: 26,
  },
  photoBacking: {
    backgroundColor: "#161616",
  },
});
