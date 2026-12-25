import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: spacing[2],
    paddingBottom: spacing[3],
    paddingLeft: spacing[2],
    paddingRight: spacing[4],
    gap: spacing[1],
  },
  searchArea: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing[6],
    paddingTop: spacing[2],
    gap: spacing[2],
  },
  idleEmpty: {
    alignItems: "center",
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[10],
    gap: spacing[2],
  },
  centeredText: {
    textAlign: "center",
  },
});
