import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  grid: {
    width: "100%",
    gap: spacing[2],
    paddingHorizontal: 3,
    paddingVertical: 3,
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
  ring: {
    borderWidth: 2,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  swatch: {
    alignItems: "center",
    justifyContent: "center",
  },
});
