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
    minHeight: 72,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[2],
    gap: spacing[1],
  },
  actionGroup: {
    gap: 2,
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
    gap: spacing[2],
    paddingTop: spacing[4],
    paddingHorizontal: spacing[1],
  },
  moveContainer: {
    flexShrink: 1,
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[1],
  },
  deleteHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[1],
    paddingTop: spacing[1],
    paddingBottom: spacing[2],
  },
  deleteBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteCopy: {
    flex: 1,
    gap: 2,
  },
});
