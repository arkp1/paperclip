import { StyleSheet } from "react-native";

import { shapes, spacing } from "@/theme";

export const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
    gap: spacing[3],
  },
  vaultBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderRadius: shapes.cardRadius,
    marginBottom: spacing[1],
  },
  vaultBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  vaultBannerText: {
    flex: 1,
    lineHeight: 18,
  },
  stateCard: {
    borderRadius: shapes.cardRadius,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[5],
    marginTop: spacing[2],
  },
});
