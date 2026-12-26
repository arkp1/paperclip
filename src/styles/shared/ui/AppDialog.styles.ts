import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing[6],
  },
  backdropBottom: {
    flex: 1,
    justifyContent: "flex-end",
    paddingHorizontal: 0,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    paddingHorizontal: spacing[6],
    paddingTop: spacing[6],
    paddingBottom: spacing[5],
    gap: spacing[4],
    elevation: 18,
    shadowOffset: { width: 0, height: 14 },
    shadowRadius: 28,
  },
  sheetCard: {
    width: "100%",
    maxWidth: "100%",
    alignSelf: "stretch",
    paddingHorizontal: spacing[5],
    paddingTop: spacing[2],
    gap: spacing[4],
    elevation: 20,
    shadowOffset: { width: 0, height: -4 },
    shadowRadius: 24,
  },
  handleRow: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: spacing[1],
    paddingBottom: spacing[1],
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  header: {
    alignItems: "center",
    gap: spacing[2],
  },
  iconHalo: {
    width: 56,
    height: 56,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing[1],
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  contextBadgeWrap: {
    alignItems: "center",
    paddingTop: spacing[1],
  },
  contextBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: "100%",
  },
  title: {
    fontWeight: "700",
    textAlign: "center",
  },
  description: {
    lineHeight: 21,
    textAlign: "center",
    maxWidth: 300,
    alignSelf: "center",
  },
  body: {
    gap: spacing[3],
  },
  actions: {
    gap: 10,
    paddingTop: spacing[1],
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    paddingTop: spacing[1],
  },
  actionCell: {
    flex: 1,
  },
});
