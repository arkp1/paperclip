import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing[6],
    paddingBottom: spacing[8],
    gap: spacing[4],
  },
  preview: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 24,
    overflow: "hidden",
  },
  fallbackBanner: {
    width: "100%",
    height: 116,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  titleBlock: {
    gap: spacing[1],
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing[2],
  },
  title: {
    flex: 1,
  },
  longTitle: {
    fontSize: 18,
    lineHeight: 25,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  titleToggle: {
    alignSelf: "flex-start",
    paddingVertical: 2,
  },
  titleToggleText: {
    fontWeight: "500",
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[1],
  },
  section: {
    gap: spacing[2],
  },
  noteCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing[4],
  },
  actions: {
    flexDirection: "row",
    gap: spacing[3],
  },
  actionItem: {
    flex: 1,
    minWidth: 0,
  },
  metaGroup: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing[4],
    gap: spacing[3],
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  },
  metaValue: {
    flexShrink: 1,
    textAlign: "right",
  },
});
