import { StyleSheet } from "react-native";

import { spacing } from "@/theme";

export const READER_HEADER_HEIGHT = 64;
export const READER_FOOTER_HEIGHT = 48;
export const READER_PAGE_PADDING_TOP = spacing[3];
export const READER_PAGE_PADDING_BOTTOM = spacing[3];
export const READER_PAGE_PADDING_LEFT = spacing[4];
export const READER_PAGE_PADDING_RIGHT = spacing[4] + 10;
export const READER_PAGE_IMAGE_HEIGHT = 150;

export const styles = StyleSheet.create({
  headerSlot: {
    height: READER_HEADER_HEIGHT,
    justifyContent: "center",
    overflow: "visible",
    zIndex: 20,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  floatingTop: {
    position: "absolute",
    zIndex: 30,
  },
  progressTrack: {
    height: 2,
    width: "100%",
    opacity: 0.25,
  },
  progressFill: {
    height: 2,
  },
  annotateBanner: {
    marginHorizontal: spacing[4],
    marginTop: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[2],
  },
  annotateBannerText: {
    fontSize: 12,
    lineHeight: 17,
  },
  selectionPill: {
    position: "absolute",
    top: spacing[2],
    alignSelf: "center",
    zIndex: 25,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[1],
    paddingLeft: spacing[3],
    paddingRight: spacing[1],
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 4,
    shadowColor: "#000000",
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  selectionPillAction: {
    paddingHorizontal: spacing[2],
    paddingVertical: 6,
    borderRadius: 999,
  },
  selectionPillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },
  pageViewport: {
    flex: 1,
    overflow: "hidden",
  },
  page: {
    flex: 1,
    overflow: "hidden",
  },
  pageList: {
    flex: 1,
  },
  content: {
    paddingLeft: READER_PAGE_PADDING_LEFT,
    paddingRight: READER_PAGE_PADDING_RIGHT,
    paddingTop: spacing[4],
    paddingBottom: 148,
    gap: spacing[4],
  },
  paginatedContent: {
    paddingLeft: READER_PAGE_PADDING_LEFT,
    paddingRight: READER_PAGE_PADDING_RIGHT,
    paddingTop: READER_PAGE_PADDING_TOP,
    paddingBottom: READER_PAGE_PADDING_BOTTOM,
    gap: spacing[4],
    overflow: "hidden",
  },
  articleHeader: {
    gap: spacing[2],
  },
  imageBlock: {
    gap: spacing[2],
  },
  image: {
    width: "100%",
    height: 220,
    borderRadius: 14,
    backgroundColor: "rgba(120, 112, 130, 0.12)",
  },
  pageImage: {
    height: READER_PAGE_IMAGE_HEIGHT,
  },
  caption: {
    fontSize: 11,
    lineHeight: 16,
  },
  bookFooter: {
    flexShrink: 0,
    justifyContent: "flex-start",
    zIndex: 10,
  },
  bookFooterInner: {
    height: READER_FOOTER_HEIGHT,
    paddingLeft: READER_PAGE_PADDING_LEFT,
    paddingRight: READER_PAGE_PADDING_RIGHT,
    justifyContent: "center",
    gap: spacing[2],
  },
  footerProgressTrack: {
    height: 2,
    width: "100%",
    borderRadius: 1,
    overflow: "hidden",
  },
  footerProgressTrackBg: {
    ...StyleSheet.absoluteFill,
    opacity: 0.22,
  },
  footerProgressFill: {
    height: 2,
    borderRadius: 1,
    opacity: 0.48,
  },
  pageIndicator: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    textAlign: "center",
    opacity: 0.78,
  },
  searchHit: {
    backgroundColor: "#FFE082",
    color: "#241B00",
  },
  link: {
    textDecorationLine: "underline",
  },
  annotationNote: {
    fontSize: 12,
    lineHeight: 18,
    fontStyle: "italic",
    borderLeftWidth: 2,
    paddingLeft: spacing[3],
    marginTop: spacing[2],
    marginBottom: spacing[2],
  },
  title: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  meta: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: spacing[2],
  },
  heading: {
    fontSize: 23,
    lineHeight: 30,
    fontWeight: "700",
    marginTop: spacing[3],
  },
  paragraph: {
    fontSize: 18,
    lineHeight: 30,
  },
  quote: {
    fontSize: 18,
    lineHeight: 30,
    fontStyle: "italic",
    paddingLeft: spacing[4],
    borderLeftWidth: 2,
    borderLeftColor: "#A49DA7",
  },
});
