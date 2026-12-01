import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing[6],
  },
  backdropBottom: {
    justifyContent: "flex-end",
  },
  bottomCard: {
    paddingTop: spacing[2],
  },
  handleHit: {
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    height: 32,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  card: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    padding: spacing[6],
    gap: spacing[4],
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: {
    gap: spacing[2],
  },
  body: {
    gap: spacing[3],
  },
  actions: {
    gap: spacing[2],
  },
});
