import { Image } from "expo-image";
import { memo, useRef } from "react";
import { View, type ImageStyle, type StyleProp } from "react-native";

import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import type { Bookmark, BookmarkView } from "@/features/bookmarks/types";
import { estimateReadMinutes } from "@/features/bookmarks/utils/bookmarkFilters";
import { AppText } from "@/shared/ui/AppText";
import { HighlightedText } from "@/shared/ui/HighlightedText";
import { ReadingProgressBar } from "@/shared/ui/ReadingProgressBar";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { formatRelativeTime } from "@/shared/utils/formatRelativeTime";
import { styles } from "@/styles/features/bookmarks/BookmarkCard.styles";
import { useTheme, type SegmentedItemRadius } from "@/theme";

type BookmarkCardProps = {
  bookmark: Bookmark | BookmarkView;
  variant?: "grid" | "list" | "cards";
  onPress: (bookmark: Bookmark | BookmarkView) => void;
  onLongPress?: (bookmark: Bookmark | BookmarkView) => void;
  onMorePress?: (bookmark: Bookmark | BookmarkView) => void;
  highlightQuery?: string;
  /** Optional M3 Expressive segmented corner radii for stacked list rows. */
  segmentedRadius?: SegmentedItemRadius;
};

function BookmarkCardComponent({
  bookmark,
  variant = "grid",
  onPress,
  onLongPress,
  onMorePress,
  highlightQuery,
  segmentedRadius,
}: BookmarkCardProps) {
  const { theme } = useTheme();
  const domain = getDisplayDomain(bookmark);
  const folderName = "folderName" in bookmark ? bookmark.folderName : null;
  const savedAt = formatRelativeTime(bookmark.createdAt);
  const readMinutes = estimateReadMinutes(bookmark.wordCount);
  const readLabel = readMinutes != null ? `${readMinutes}m` : null;
  const rawTitle = bookmark.title.trim();
  const isDuplicateDomainTitle = isTitleMissingOrDomain(
    rawTitle,
    domain,
    bookmark.originalUrl
  );
  const displayTitle = isDuplicateDomainTitle ? domain : rawTitle;
  const isList = variant === "list";
  const isGrid = variant === "grid";
  const isCards = variant === "cards";
  const hasActions = Boolean(onLongPress || onMorePress);
  const metaText = isGrid
    ? [isDuplicateDomainTitle ? savedAt : domain, readLabel]
        .filter(Boolean)
        .join(" · ")
    : isDuplicateDomainTitle
      ? [folderName, savedAt, readLabel].filter(Boolean).join(" · ")
      : [domain, savedAt, readLabel].filter(Boolean).join(" · ");
  const matchContext = getMatchContext(
    bookmark,
    displayTitle,
    domain,
    folderName,
    highlightQuery ?? ""
  );
  const readingProgress = bookmark.readingProgress ?? null;
  const lastLongPressAt = useRef(0);

  const handlePress = () => {
    if (Date.now() - lastLongPressAt.current < 800) {
      return;
    }
    onPress(bookmark);
  };

  const handleLongPress = () => {
    lastLongPressAt.current = Date.now();
    onLongPress?.(bookmark);
  };

  const openActions = () => {
    lastLongPressAt.current = Date.now();
    (onMorePress ?? onLongPress)?.(bookmark);
  };

  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityLabel={`${displayTitle}.${metaText ? ` ${metaText}.` : ""}${
        bookmark.isFavorite ? " Favorite." : ""
      }`}
      accessibilityHint="Opens the saved link. Use More actions for options."
      accessibilityActions={[
        { name: "activate", label: "Open" },
        { name: "more", label: "More actions" },
      ]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "more") {
          openActions();
          return;
        }
        if (event.nativeEvent.actionName === "activate") {
          onPress(bookmark);
        }
      }}
      onPress={handlePress}
      onLongPress={handleLongPress}
      delayLongPress={350}
      scaleTo={isList ? 0.985 : 0.98}
      inkColor={theme.colors.onSurfaceVariant}
      style={[
        isList
          ? styles.listCard
          : isCards
            ? styles.cardsCard
            : styles.gridCard,
        isList && segmentedRadius ? segmentedRadius : null,
        {
          backgroundColor: theme.colors.surfaceContainer,
        },
      ]}
    >
      <BookmarkPreview
        bookmark={bookmark}
        domain={domain}
        isList={isList}
        style={
          isList
            ? previewStyles.list
            : isCards
              ? previewStyles.cards
              : previewStyles.grid
        }
      />

      <View
        style={
          isList
            ? styles.listContent
            : isCards
              ? styles.cardsContent
              : styles.gridContent
        }
      >
        <HighlightedText
          text={displayTitle}
          query={highlightQuery ?? ""}
          variant={isCards ? "titleMedium" : "titleSmall"}
          numberOfLines={isGrid ? 2 : 2}
          style={
            isGrid
              ? styles.gridTitle
              : isList
                ? styles.listTitle
                : styles.titleBlock
          }
        />

        <View
          style={
            isGrid
              ? styles.cardFooter
              : isCards
                ? styles.cardsFooter
                : styles.listMetaStack
          }
        >
          {metaText ? (
            <View
              style={[
                styles.metaRow,
                !isList && hasActions ? styles.metaRowWithAction : null,
              ]}
            >
              <HighlightedText
                text={metaText}
                query={highlightQuery ?? ""}
                variant="bodySmall"
                color={theme.colors.onSurfaceVariant}
                numberOfLines={1}
                style={styles.metaText}
              />
            </View>
          ) : null}

          {matchContext ? (
            <AppText
              variant="labelSmall"
              color={theme.colors.onSurfaceVariant}
              numberOfLines={1}
              style={styles.matchContext}
            >
              {matchContext}
            </AppText>
          ) : null}

          <ReadingProgressBar
            progress={readingProgress}
            style={[
              isList ? styles.progressBar : styles.progressBar,
              !isList && hasActions ? styles.progressBarWithAction : null,
            ]}
          />
        </View>
      </View>

      {hasActions ? (
        <ScalePressable
          accessibilityRole="button"
          accessibilityLabel={`More actions for ${displayTitle}`}
          onPress={openActions}
          hitSlop={isList ? 10 : 8}
          scaleTo={0.92}
          inkColor={theme.colors.onSurfaceVariant}
          style={isList ? styles.listMoreButton : styles.moreButton}
        >
          <MaterialCommunityIcons
            name="dots-vertical"
            size={19}
            color={theme.colors.onSurfaceVariant}
          />
        </ScalePressable>
      ) : null}
    </ScalePressable>
  );
}

export const BookmarkCard = memo(BookmarkCardComponent);

type BookmarkPreviewProps = {
  bookmark: Bookmark | BookmarkView;
  domain: string;
  isList: boolean;
  style: StyleProp<ImageStyle>;
};

function getMonogram(domain: string): string {
  const cleaned = domain.replace(/^www\./, "").trim();
  return (cleaned[0] ?? "P").toUpperCase();
}

function BookmarkPreview({
  bookmark,
  domain,
  isList,
  style,
}: BookmarkPreviewProps) {
  const uri = bookmark.previewImagePath
    ? resolvePreviewImageUri(bookmark.previewImagePath)
    : null;

  if (uri) {
    return (
      <View style={[style, styles.photoBacking]}>
        <Image
          key={uri}
          source={{ uri }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={bookmark.id}
          accessible={false}
        />
      </View>
    );
  }

  return (
    <View style={style}>
      <FallbackArtwork domain={domain} isList={isList} />
    </View>
  );
}

function FallbackArtwork({
  domain,
  isList,
}: {
  domain: string;
  isList: boolean;
}) {
  const { theme } = useTheme();

  if (isList) {
    return (
      <View
        style={[
          styles.fallback,
          { backgroundColor: theme.colors.accentContainer },
        ]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <AppText
          variant="titleLarge"
          color={theme.colors.onAccentContainer}
          style={styles.monogramText}
        >
          {getMonogram(domain)}
        </AppText>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        { backgroundColor: theme.colors.surfaceContainerHigh },
      ]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <MaterialCommunityIcons
        name="link-variant"
        size={26}
        color={theme.colors.onSurfaceVariant}
      />
    </View>
  );
}

function normalizeHost(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

function isTitleMissingOrDomain(
  title: string,
  domain: string,
  originalUrl: string
): boolean {
  if (!title) {
    return true;
  }
  const normalizedTitle = normalizeHost(title);
  return (
    normalizedTitle === normalizeHost(domain) ||
    normalizedTitle === normalizeHost(originalUrl)
  );
}

function getMatchContext(
  bookmark: Bookmark | BookmarkView,
  displayTitle: string,
  domain: string,
  folderName: string | null,
  rawQuery: string
): string | null {
  const needle = rawQuery.trim().toLowerCase();
  if (!needle) {
    return null;
  }
  if (displayTitle.toLowerCase().includes(needle)) {
    return null;
  }
  if (folderName && folderName.toLowerCase().includes(needle)) {
    return `Matched in folder: ${folderName}`;
  }
  if (bookmark.note && bookmark.note.toLowerCase().includes(needle)) {
    return "Matched in note";
  }
  if (
    bookmark.originalUrl.toLowerCase().includes(needle) &&
    !domain.toLowerCase().includes(needle)
  ) {
    return "Matched in URL";
  }
  if (
    bookmark.description &&
    bookmark.description.toLowerCase().includes(needle)
  ) {
    return "Matched in description";
  }
  return null;
}

function getDisplayDomain(bookmark: Bookmark | BookmarkView): string {
  if (bookmark.domain) {
    return bookmark.domain;
  }

  try {
    return new URL(bookmark.originalUrl).hostname.replace(/^www\./, "");
  } catch {
    return "Saved link";
  }
}

const previewStyles = {
  grid: { width: "100%", aspectRatio: 16 / 9, overflow: "hidden" },
  cards: { width: "100%", aspectRatio: 2.1, overflow: "hidden" },
  list: { width: 60, height: 60, borderRadius: 14, overflow: "hidden" },
} satisfies Record<string, ImageStyle>;
