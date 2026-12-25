import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  grid: {
    width: "100%",
    gap: spacing[3],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
  },
  cell: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  swatch: {
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
