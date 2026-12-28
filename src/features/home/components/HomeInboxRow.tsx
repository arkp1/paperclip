import { Image } from "expo-image";
import { memo, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import type { HomeBookmarkView } from "@/features/home/data/homeRepository";
import { estimateReadTimeMinutes } from "@/features/home/smartHero";
import { AppText } from "@/shared/ui/AppText";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { formatRelativeTime } from "@/shared/utils/formatRelativeTime";
import { classifyLink, getLinkTypeMeta } from "@/shared/utils/linkClassifier";
import { getSegmentedItemRadius, spacing, useTheme } from "@/theme";

type HomeInboxRowProps = {
  bookmark: HomeBookmarkView;
  index: number;
  count: number;
  onPress: (bookmark: HomeBookmarkView) => void;
  onMorePress: (bookmark: HomeBookmarkView) => void;
};

function getDisplayDomain(bookmark: HomeBookmarkView): string {
  if (bookmark.domain) {
    return bookmark.domain;
  }
  try {
    return new URL(bookmark.originalUrl).hostname.replace(/^www\./, "");
  } catch {
    return "Saved link";
  }
}

function getMonogram(domain: string): string {
  const cleaned = domain.replace(/^www\./, "").trim();
  return (cleaned[0] ?? "P").toUpperCase();
}

function HomeInboxRowComponent({
  bookmark,
  index,
  count,
  onPress,
  onMorePress,
}: HomeInboxRowProps) {
  const { theme } = useTheme();
  const radius = getSegmentedItemRadius(index, count);
  const domain = getDisplayDomain(bookmark);
  const savedAt = formatRelativeTime(bookmark.createdAt);
  const linkType = useMemo(
    () =>
      classifyLink({
        originalUrl: bookmark.originalUrl,
        canonicalUrl: bookmark.canonicalUrl,
        domain: bookmark.domain,
        wordCount: bookmark.wordCount,
        previewStatus: bookmark.previewStatus,
      }),
    [
      bookmark.canonicalUrl,
      bookmark.domain,
      bookmark.originalUrl,
      bookmark.previewStatus,
      bookmark.wordCount,
    ]
  );
  const isArticle = linkType === "article";
  const linkTypeMeta = getLinkTypeMeta(linkType);
  const readMinutes = isArticle ? estimateReadTimeMinutes(bookmark.wordCount) : null;
  const displayTitle = bookmark.title.trim() || domain;
  const metaSuffix = isArticle
    ? readMinutes != null
      ? `${readMinutes}m`
      : null
    : linkTypeMeta.label;
  const trailingMeta = [savedAt, metaSuffix].filter(Boolean).join(" · ");
  const metaText = [domain, trailingMeta].filter(Boolean).join(" · ");
  const progress = bookmark.readingProgress ?? 0;
  const showProgress = isArticle && Number.isFinite(progress) && progress > 0;
  const progressPercent = Math.min(100, Math.max(0, progress * 100));
  const uri = bookmark.previewImagePath
    ? resolvePreviewImageUri(bookmark.previewImagePath)
    : null;
  const lastLongPressAt = useRef(0);

  return (
    <ExpressivePressable
      accessibilityRole="button"
      accessibilityLabel={`${displayTitle}. ${metaText}.`}
      accessibilityHint="Opens the saved link. Use More actions for options."
      accessibilityActions={[
        { name: "activate", label: "Open" },
        { name: "more", label: "More actions" },
      ]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "more") {
          onMorePress(bookmark);
          return;
        }
        onPress(bookmark);
      }}
      onPress={() => {
        if (Date.now() - lastLongPressAt.current < 800) {
          return;
        }
        onPress(bookmark);
      }}
      onLongPress={() => {
        lastLongPressAt.current = Date.now();
        onMorePress(bookmark);
      }}
      delayLongPress={350}
      style={[
        styles.row,
        radius,
        {
          backgroundColor: theme.colors.surfaceContainer,
        },
      ]}
    >
      {uri ? (
        <Image
          key={uri}
          source={{ uri }}
          style={[
            styles.thumbnail,
            { backgroundColor: theme.colors.surfaceContainerHigh },
          ]}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={bookmark.id}
          accessible={false}
        />
      ) : (
        <View
          style={[
            styles.thumbnail,
            styles.monogramFallback,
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
      )}

      <View style={styles.content}>
        <AppText
          variant="titleSmall"
          numberOfLines={2}
          style={styles.title}
        >
          {displayTitle}
        </AppText>

        <View style={styles.metaRow}>
          {!isArticle ? (
            <MaterialCommunityIcons
              name={linkTypeMeta.icon}
              size={12}
              color={theme.colors.onSurfaceVariant}
              style={styles.metaIcon}
              accessible={false}
            />
          ) : null}
          <AppText
            variant="bodySmall"
            color={theme.colors.onSurfaceVariant}
            numberOfLines={1}
            ellipsizeMode="tail"
            style={styles.metaDomain}
          >
            {domain}
          </AppText>
          {trailingMeta ? (
            <AppText
              variant="bodySmall"
              color={theme.colors.onSurfaceVariant}
              numberOfLines={1}
              style={styles.metaTrailing}
            >
              {` · ${trailingMeta}`}
            </AppText>
          ) : null}
        </View>

        {showProgress ? (
          <View
            accessibilityRole="progressbar"
            accessibilityValue={{
              min: 0,
              max: 100,
              now: Math.round(progressPercent),
            }}
            style={[
              styles.progressTrack,
              {
                backgroundColor:
                  theme.scheme === "dark"
                    ? "rgba(255, 255, 255, 0.12)"
                    : "rgba(0, 0, 0, 0.08)",
              },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${progressPercent}%`,
                  backgroundColor: theme.colors.primary,
                },
              ]}
            />
          </View>
        ) : null}
      </View>

      <ExpressivePressable
        accessibilityRole="button"
        accessibilityLabel={`More actions for ${displayTitle}`}
        onPress={() => {
          lastLongPressAt.current = Date.now();
          onMorePress(bookmark);
        }}
        hitSlop={10}
        rippleVariant="borderless"
        rippleRadius={20}
        style={styles.moreButton}
      >
        <MaterialCommunityIcons
          name="dots-vertical"
          size={19}
          color={theme.colors.onSurfaceVariant}
        />
      </ExpressivePressable>
    </ExpressivePressable>
  );
}

export const HomeInboxRow = memo(HomeInboxRowComponent);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingVertical: spacing[3],
    paddingLeft: spacing[3],
    paddingRight: spacing[2],
    overflow: "hidden",
  },
  thumbnail: {
    width: 60,
    height: 60,
    borderRadius: 14,
    overflow: "hidden",
  },
  monogramFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  monogramText: {
    fontWeight: "700",
    fontSize: 22,
    lineHeight: 26,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    gap: 3,
  },
  title: {
    fontWeight: "600",
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  metaIcon: {
    flexShrink: 0,
    marginRight: 4,
  },
  metaDomain: {
    flexShrink: 1,
    minWidth: 0,
    fontVariant: ["tabular-nums"],
  },
  metaTrailing: {
    flexShrink: 0,
    fontVariant: ["tabular-nums"],
  },
  progressTrack: {
    marginTop: 4,
    height: 3,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 2,
  },
  moreButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});
