import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    paddingLeft: spacing[4],
    paddingRight: spacing[4],
    gap: spacing[2],
  },
  containerWithClear: {
    paddingRight: 4,
  },
  input: {
    flex: 1,
    minHeight: 44,
    paddingVertical: spacing[2],
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 15,
    lineHeight: 20,
  },
  clearButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  clearInner: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
