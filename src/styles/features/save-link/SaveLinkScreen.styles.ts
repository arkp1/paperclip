import { StyleSheet, type ImageStyle } from "react-native";

import { spacing } from "@/theme";

export const previewImageStyle = {
  position: "absolute",
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} satisfies ImageStyle;

export const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    gap: spacing[1],
  },
  title: {
    flex: 1,
    paddingRight: spacing[4],
  },
  content: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[1],
    paddingBottom: spacing[5],
    gap: spacing[4],
  },
  intro: {
    gap: spacing[1],
  },
  sheetTitle: {
    fontWeight: "700",
  },
  urlFieldWrapper: {
    paddingTop: 8,
    gap: spacing[1],
  },
  urlField: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    minHeight: 54,
    paddingLeft: spacing[4],
    paddingRight: spacing[1],
  },
  urlFloatingLabel: {
    position: "absolute",
    top: -9,
    left: 16,
    paddingHorizontal: 6,
  },
  urlInput: {
    flex: 1,
    minHeight: 48,
    paddingVertical: spacing[2],
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 15,
    lineHeight: 20,
  },
  urlIconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  urlError: {
    paddingHorizontal: spacing[4],
  },
  previewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    padding: spacing[2],
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  previewThumb: {
    width: 60,
    height: 60,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  previewCopy: {
    flex: 1,
    gap: 2,
    paddingRight: spacing[1],
  },
  folderSection: {
    gap: spacing[2],
  },
  folderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    padding: spacing[3],
    borderRadius: 20,
    borderWidth: 1,
  },
  folderTile: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  folderName: {
    flex: 1,
  },
  footer: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[3],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
