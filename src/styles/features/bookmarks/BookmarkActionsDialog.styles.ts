import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  flex: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    width: "100%",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing[1],
    overflow: "hidden",
  },
  handleHit: {
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    height: 32,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(128, 120, 138, 0.45)",
  },
  scroller: {
    flexShrink: 1,
  },
  sheetContent: {
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[1],
  },
  linkHeader: {
    paddingHorizontal: spacing[2],
    paddingTop: spacing[1],
    paddingBottom: spacing[3],
    gap: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing[2],
  },
  quickRow: {
    flexDirection: "row",
    gap: spacing[2],
    paddingVertical: spacing[1],
  },
  quickTile: {
    flex: 1,
    minHeight: 74,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[2],
    gap: spacing[1],
  },
  actionGroup: {
    gap: 2,
    marginTop: spacing[2],
  },
  deleteActionRow: {
    marginTop: spacing[3],
    borderRadius: 22,
    paddingHorizontal: spacing[4],
    minHeight: 52,
  },
  segmentedActionRow: {
    paddingHorizontal: spacing[4],
    minHeight: 52,
  },
  errorText: {
    paddingHorizontal: spacing[2],
    paddingTop: spacing[1],
  },
  subHeader: {
    paddingHorizontal: spacing[1],
    paddingBottom: spacing[3],
    gap: spacing[1],
  },
  form: {
    gap: spacing[3],
    paddingHorizontal: spacing[1],
  },
  actions: {
    gap: 10,
    paddingTop: spacing[4],
    paddingHorizontal: spacing[1],
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    paddingTop: spacing[4],
    paddingHorizontal: spacing[1],
  },
  actionCell: {
    flex: 1,
  },
  moveContainer: {
    flexShrink: 1,
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[1],
  },
  deleteHeader: {
    alignItems: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[2],
    paddingTop: spacing[2],
    paddingBottom: spacing[1],
  },
  deleteBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 0,
    elevation: 0,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing[1],
  },
  deleteCopy: {
    alignItems: "center",
    gap: spacing[1],
    maxWidth: 300,
  },
  deleteTitle: {
    fontWeight: "700",
    textAlign: "center",
  },
  deleteDescription: {
    lineHeight: 21,
    textAlign: "center",
  },
});
