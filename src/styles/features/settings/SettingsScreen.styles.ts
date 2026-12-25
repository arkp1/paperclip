import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing[6],
    paddingTop: spacing[2],
    gap: spacing[8],
  },
  subtitle: {
    paddingHorizontal: spacing[6],
    paddingBottom: spacing[2],
  },
  section: {
    gap: spacing[3],
  },
  group: {
    backgroundColor: "transparent",
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
  },
  themeSection: {
    padding: spacing[4],
    gap: spacing[4],
  },
  themeCopy: {
    gap: 2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
    minHeight: 48,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  infoNotes: {
    gap: spacing[2],
    paddingHorizontal: spacing[1],
  },
  infoNoteRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing[2],
    paddingHorizontal: spacing[1],
  },
  infoNoteIcon: {
    marginTop: 1,
  },
  infoNoteText: {
    flex: 1,
  },
  destructiveButton: {
    minHeight: 48,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[4],
  },
});
