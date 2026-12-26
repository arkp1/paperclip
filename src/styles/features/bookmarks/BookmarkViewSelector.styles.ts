import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[2],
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
    fontVariant: ["tabular-nums"],
  },
  group: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    padding: 3,
    borderRadius: shapes.pillRadius,
    gap: 2,
  },
  indicator: {
    position: "absolute",
    top: 3,
    left: 3,
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  option: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
});
