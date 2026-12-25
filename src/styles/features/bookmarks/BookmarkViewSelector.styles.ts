import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing[6],
    paddingBottom: spacing[3],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  },
  containerEnd: {
    justifyContent: "flex-end",
  },
  summary: {
    flex: 1,
  },
  group: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    padding: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  indicator: {
    position: "absolute",
    top: 4,
    left: 4,
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  option: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
});
