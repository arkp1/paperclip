import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[2],
    gap: spacing[6],
  },
  subtitle: {
    paddingHorizontal: spacing[5],
    paddingBottom: spacing[2],
  },
  section: {
    gap: spacing[2],
  },
  eyebrow: {
    paddingHorizontal: spacing[2],
    paddingBottom: 2,
  },
  segmentCard: {
    overflow: "hidden",
  },
  themeSection: {
    padding: spacing[4],
    gap: spacing[4],
  },
  rowHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  themeCopy: {
    flex: 1,
    gap: 2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
    minHeight: 56,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  noteBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  noteText: {
    flex: 1,
    lineHeight: 19,
  },
  destructiveButton: {
    minHeight: 50,
    borderRadius: shapes.pillRadius,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[5],
    marginTop: spacing[1],
  },
});
