import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderWidth: 1,
    paddingLeft: spacing[4],
    paddingRight: spacing[4],
    gap: spacing[2],
  },
  containerWithClear: {
    paddingRight: spacing[2],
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
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
