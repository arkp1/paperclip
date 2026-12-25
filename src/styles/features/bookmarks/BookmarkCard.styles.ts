import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const styles = StyleSheet.create({
  gridCard: {
    flex: 1,
    width: "100%",
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
    shadowColor: "#1A1625",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  cardsCard: {
    width: "100%",
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
    shadowColor: "#1A1625",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  listCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    padding: spacing[3],
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    shadowColor: "#1A1625",
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  pressed: {
    opacity: 0.86,
  },
  gridContent: {
    flex: 1,
    padding: spacing[3],
    gap: spacing[1],
  },
  cardsContent: {
    padding: spacing[4],
    gap: spacing[1],
  },
  listContent: {
    flex: 1,
    justifyContent: "center",
    gap: spacing[1],
  },
  listMetaStack: {
    gap: spacing[1],
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaRowWithAction: {
    paddingRight: 32,
  },
  matchContext: {
    marginTop: 1,
    opacity: 0.85,
  },
  titleBlock: {
    minHeight: 40,
  },
  gridTitle: {
    fontSize: 14,
    lineHeight: 19,
  },
  cardFooter: {
    marginTop: "auto",
    gap: spacing[1],
  },
  moreButton: {
    position: "absolute",
    bottom: spacing[1],
    right: spacing[1],
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 3,
  },
  listMoreButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  progressBar: {
    marginTop: spacing[1],
  },
  progressBarWithAction: {
    marginRight: 32,
  },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
