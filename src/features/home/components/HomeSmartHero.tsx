import { Image } from "expo-image";
import { memo, useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import type { HomeBookmarkView } from "@/features/home/data/homeRepository";
import type {
  HeroArticleKind,
  HeroCard,
  HeroHighlightCard,
} from "@/features/home/smartHero";
import { annotationTints } from "@/features/reader/services/annotationService";
import { AppText } from "@/shared/ui/AppText";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { shapes, spacing, useTheme } from "@/theme";

const HERO_BADGE_CONFIG: Record<
  Exclude<HeroArticleKind, "continue">,
  { label: string; icon: IconName }
> = {
  quick: { label: "QUICK READ", icon: "lightning-bolt-outline" },
  rediscover: { label: "REDISCOVER", icon: "creation-outline" },
  deep: { label: "DEEP DIVE", icon: "book-open-page-variant-outline" },
  worth: { label: "WORTH A LOOK", icon: "compass-outline" },
  reread: { label: "READ AGAIN", icon: "refresh" },
};

export const HERO_CARD_HEIGHT = 248;
const PARALLAX_RATIO = 0.32;
const PHOTO_BACKING_COLOR = "#161616";
const RING_SIZE = 14;
const RING_HALF = RING_SIZE / 2;
const RING_STROKE = 2;

function getDomain(bookmark: HomeBookmarkView): string {
  if (bookmark.domain) {
    return bookmark.domain;
  }
  try {
    return new URL(bookmark.originalUrl).hostname.replace(/^www\./, "");
  } catch {
    return "Saved link";
  }
}

/**
 * Crisp pure-RN circular progress ring (`14×14`, `2px` stroke, clockwise from
 * 12 o'clock) — zero native SVG dependency (`react-native-svg` is not installed).
 */
function MiniProgressRing({
  progress,
  color,
  trackColor,
}: {
  progress: number;
  color: string;
  trackColor: string;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const rightAngle = Math.min(clamped * 360, 180);
  const leftAngle = Math.max(0, Math.min((clamped - 0.5) * 360, 180));
  const sweepAngle = clamped * 360;

  return (
    <View style={styles.ringRoot} accessible={false}>
      <View
        style={[
          styles.ringTrack,
          { borderColor: trackColor },
        ]}
      />

      {/* Right half: 0° -> 180° (12 o'clock -> 6 o'clock) */}
      <View style={styles.ringHalfRight}>
        <View
          style={[
            styles.ringArcRight,
            {
              borderTopColor: color,
              borderRightColor: color,
              transform: [{ rotate: `${-135 + rightAngle}deg` }],
            },
          ]}
        />
      </View>

      {/* Left half: 180° -> 360° (6 o'clock -> 12 o'clock) */}
      {clamped > 0.5 ? (
        <View style={styles.ringHalfLeft}>
          <View
            style={[
              styles.ringArcLeft,
              {
                borderBottomColor: color,
                borderLeftColor: color,
                transform: [{ rotate: `${-135 + leftAngle}deg` }],
              },
            ]}
          />
        </View>
      ) : null}

      {/* Rounded stroke caps matching `strokeLinecap="round"` */}
      {clamped > 0 && clamped < 1 ? (
        <>
          <View style={[styles.ringCapStart, { backgroundColor: color }]} />
          <View
            style={[
              styles.ringCapEndWrap,
              { transform: [{ rotate: `${sweepAngle}deg` }] },
            ]}
          >
            <View style={[styles.ringCapStart, { backgroundColor: color }]} />
          </View>
        </>
      ) : null}
    </View>
  );
}

/**
 * Completely steady press surface for Hero cards — zero scale shrink, zero
 * dark scrim dim, zero ripple/color flash.
 */
function HeroPressable({
  accessibilityLabel,
  accessibilityHint,
  onPress,
  style,
  children,
}: {
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress: () => void;
  style?: object;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={style}
    >
      {children}
    </Pressable>
  );
}

export const HeroDeckCard = memo(function HeroDeckCard({
  card,
  index,
  scrollX,
  cardWidth,
  interval,
  reduceMotion,
  onOpenBookmark,
  onOpenHighlight,
}: {
  card: HeroCard<HomeBookmarkView>;
  index: number;
  scrollX: SharedValue<number>;
  cardWidth: number;
  interval: number;
  reduceMotion: boolean;
  onOpenBookmark: (bookmark: HomeBookmarkView) => void;
  onOpenHighlight: (bookmarkId: string) => void;
}) {
  return (
    <View style={{ width: interval, height: HERO_CARD_HEIGHT, alignItems: "center" }}>
      <View style={{ width: cardWidth, height: HERO_CARD_HEIGHT }}>
        {card.kind === "highlight" ? (
          <HighlightSlipCard
            card={card}
            onOpenHighlight={onOpenHighlight}
          />
        ) : (
          <ArticleHeroCard
            bookmark={card.bookmark}
            badgeLabel={
              card.kind === "continue"
                ? `CONTINUE READING · ${card.progressPercent}%`
                : HERO_BADGE_CONFIG[card.kind].label
            }
            badgeIcon={
              card.kind === "continue"
                ? null
                : HERO_BADGE_CONFIG[card.kind].icon
            }
            isContinue={card.kind === "continue"}
            progressPercent={card.kind === "continue" ? card.progressPercent : null}
            readTimeMinutes={card.readTimeMinutes}
            index={index}
            scrollX={scrollX}
            cardWidth={cardWidth}
            interval={interval}
            reduceMotion={reduceMotion}
            onPress={() => onOpenBookmark(card.bookmark)}
          />
        )}
      </View>
    </View>
  );
});

function ArticleHeroCard({
  bookmark,
  badgeLabel,
  badgeIcon,
  isContinue,
  progressPercent,
  readTimeMinutes,
  index,
  scrollX,
  cardWidth,
  interval,
  reduceMotion,
  onPress,
}: {
  bookmark: HomeBookmarkView;
  badgeLabel: string;
  badgeIcon: IconName | null;
  isContinue: boolean;
  progressPercent: number | null;
  readTimeMinutes: number | null;
  index: number;
  scrollX: SharedValue<number>;
  cardWidth: number;
  interval: number;
  reduceMotion: boolean;
  onPress: () => void;
}) {
  const { theme, isDark } = useTheme();
  const uri = bookmark.previewImagePath
    ? resolvePreviewImageUri(bookmark.previewImagePath)
    : null;
  const domain = getDomain(bookmark);
  const metaText = [
    domain,
    readTimeMinutes != null ? `${readTimeMinutes} min read` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const hasImage = Boolean(uri);

  const parallaxOffset = Math.round(cardWidth * PARALLAX_RATIO);

  const imageParallaxStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return { transform: [{ translateX: 0 }] };
    }
    const translateX = interpolate(
      scrollX.value,
      [(index - 1) * interval, index * interval, (index + 1) * interval],
      [-parallaxOffset, 0, parallaxOffset],
      Extrapolation.CLAMP
    );
    return { transform: [{ translateX }] };
  });

  const headlineFadeStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return { opacity: 1 };
    }
    const opacity = interpolate(
      scrollX.value,
      [(index - 1) * interval, index * interval, (index + 1) * interval],
      [0.7, 1, 0.7],
      Extrapolation.CLAMP
    );
    return { opacity };
  });

  return (
    <HeroPressable
      accessibilityLabel={`${badgeLabel}. ${bookmark.title}. ${metaText}.`}
      onPress={onPress}
      style={[
        styles.card,
        {
          backgroundColor: hasImage
            ? PHOTO_BACKING_COLOR
            : theme.colors.accentContainer,
          shadowOpacity: isDark ? 0 : 0.1,
          elevation: isDark ? 0 : 3,
        },
      ]}
    >
      <HeroThumbnail
        key={`${bookmark.id}-${uri ?? "none"}`}
        bookmarkId={bookmark.id}
        uri={uri}
        domain={domain}
        cardWidth={cardWidth}
        parallaxOffset={parallaxOffset}
        parallaxStyle={imageParallaxStyle}
      />

      {hasImage ? <View pointerEvents="none" style={styles.imageShade} /> : null}

      <View
        style={[
          styles.badge,
          hasImage
            ? styles.badgeOverImage
            : { backgroundColor: theme.colors.surface },
        ]}
      >
        {isContinue ? (
          <MiniProgressRing
            progress={(progressPercent ?? 0) / 100}
            color={hasImage ? "#FFFFFF" : theme.colors.primary}
            trackColor={
              hasImage
                ? "rgba(255, 255, 255, 0.28)"
                : "rgba(0, 0, 0, 0.16)"
            }
          />
        ) : (
          <MaterialCommunityIcons
            name={badgeIcon ?? "creation-outline"}
            size={12}
            color={hasImage ? "#FFFFFF" : theme.colors.onAccentContainer}
          />
        )}
        <AppText
          variant="labelSmall"
          color={hasImage ? "#FFFFFF" : theme.colors.onAccentContainer}
          style={styles.badgeText}
        >
          {badgeLabel}
        </AppText>
      </View>

      <Animated.View style={[styles.articleFooter, headlineFadeStyle]}>
        <AppText
          variant="labelMedium"
          color={
            hasImage
              ? "rgba(255, 255, 255, 0.86)"
              : theme.colors.onAccentContainer
          }
          numberOfLines={1}
          style={styles.articleMeta}
        >
          {metaText}
        </AppText>
        <AppText
          variant="headlineSmall"
          color={hasImage ? "#FFFFFF" : theme.colors.onAccentContainer}
          numberOfLines={2}
          style={hasImage ? styles.articleTitleOverImage : styles.articleTitle}
        >
          {bookmark.title}
        </AppText>
      </Animated.View>
    </HeroPressable>
  );
}

function HighlightSlipCard({
  card,
  onOpenHighlight,
}: {
  card: HeroHighlightCard;
  onOpenHighlight: (bookmarkId: string) => void;
}) {
  const { theme, isDark, amoled } = useTheme();
  const { highlight } = card;
  const tint = annotationTints(isDark)[highlight.color];
  const paperBg = isDark
    ? amoled
      ? theme.colors.surfaceContainer
      : theme.colors.surfaceContainerHigh
    : "#FAF8F4";

  return (
    <HeroPressable
      accessibilityLabel={`Highlight from ${highlight.bookmarkTitle}: ${highlight.text}`}
      accessibilityHint="Opens this article in Reader"
      onPress={() => onOpenHighlight(highlight.bookmarkId)}
      style={[
        styles.card,
        styles.highlightCard,
        {
          backgroundColor: paperBg,
          borderColor: isDark
            ? "rgba(255, 255, 255, 0.08)"
            : "rgba(40, 36, 49, 0.09)",
          borderWidth: StyleSheet.hairlineWidth,
          shadowOpacity: isDark ? 0 : 0.08,
          elevation: isDark ? 0 : 2,
        },
      ]}
    >
      <View style={styles.highlightInner}>
        <View style={styles.highlightTopRow}>
          <View
            style={[
              styles.highlightPill,
              { backgroundColor: theme.colors.surfaceContainer },
            ]}
          >
            <MaterialCommunityIcons
              name="format-quote-open"
              size={13}
              color={theme.colors.onSurfaceVariant}
            />
            <AppText
              variant="labelSmall"
              color={theme.colors.onSurfaceVariant}
              style={styles.badgeText}
            >
              HIGHLIGHT
            </AppText>
          </View>
        </View>

        <View style={styles.quoteRow}>
          <View
            style={[
              styles.accentStrip,
              { backgroundColor: tint.border },
            ]}
          />
          <View style={styles.quoteBody}>
            <AppText
              numberOfLines={4}
              color={theme.colors.onSurface}
              style={styles.quoteText}
            >
              “{highlight.text}”
            </AppText>
            {highlight.note ? (
              <AppText
                variant="bodySmall"
                color={theme.colors.onSurfaceVariant}
                numberOfLines={1}
                style={styles.quoteNote}
              >
                {highlight.note}
              </AppText>
            ) : null}
          </View>
        </View>

        <View
          style={[
            styles.sourceChip,
            { backgroundColor: theme.colors.surfaceContainer },
          ]}
        >
          <MaterialCommunityIcons
            name="book-open-page-variant-outline"
            size={13}
            color={theme.colors.onSurfaceVariant}
          />
          <AppText
            variant="labelMedium"
            color={theme.colors.onSurfaceVariant}
            numberOfLines={1}
            style={styles.sourceText}
          >
            From: {highlight.bookmarkTitle}
          </AppText>
        </View>
      </View>
    </HeroPressable>
  );
}

function HeroThumbnail({
  bookmarkId,
  uri,
  domain,
  cardWidth,
  parallaxOffset,
  parallaxStyle,
}: {
  bookmarkId: string;
  uri: string | null;
  domain: string;
  cardWidth: number;
  parallaxOffset: number;
  parallaxStyle: object;
}) {
  const { theme } = useTheme();
  const [imageFailed, setImageFailed] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const imageOpacity = useSharedValue(0);

  useEffect(() => {
    setImageFailed(false);
    setImageLoaded(false);
    imageOpacity.value = 0;
  }, [imageOpacity, uri]);

  useEffect(() => {
    imageOpacity.value = withTiming(imageLoaded ? 1 : 0, {
      duration: 200,
      easing: Easing.out(Easing.cubic),
    });
  }, [imageLoaded, imageOpacity]);

  const imageFadeStyle = useAnimatedStyle(() => ({
    opacity: imageOpacity.value,
  }));

  const monogram = (domain.replace(/^www\./, "").trim()[0] ?? "P").toUpperCase();
  const hasPhoto = Boolean(uri);

  return (
    <View
      style={[
        styles.imageFill,
        {
          backgroundColor: hasPhoto
            ? PHOTO_BACKING_COLOR
            : theme.colors.accentContainer,
        },
      ]}
    >
      {!hasPhoto || imageFailed ? (
        <View style={styles.fallbackWatermark} accessible={false}>
          <AppText
            color={hasPhoto ? "rgba(255, 255, 255, 0.25)" : theme.colors.onAccentContainer}
            style={styles.fallbackLetter}
          >
            {monogram}
          </AppText>
        </View>
      ) : null}

      {uri && !imageFailed ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              top: 0,
              bottom: 0,
              left: -parallaxOffset,
              width: cardWidth + parallaxOffset * 2,
            },
            parallaxStyle,
            imageFadeStyle,
          ]}
        >
          <Image
            key={`${bookmarkId}-${uri}`}
            source={{ uri }}
            style={styles.imageFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={bookmarkId}
            transition={0}
            onLoad={() => setImageLoaded(true)}
            onDisplay={() => setImageLoaded(true)}
            onError={() => {
              setImageFailed(true);
              setImageLoaded(false);
            }}
            accessible={false}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

export const HeroDot = memo(function HeroDot({
  index,
  scrollX,
  interval,
  active,
  reduceMotion,
  onPress,
}: {
  index: number;
  scrollX: SharedValue<number>;
  interval: number;
  active: boolean;
  reduceMotion: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();

  const style = useAnimatedStyle(() => {
    if (reduceMotion) {
      return {
        width: active ? 24 : 7,
        opacity: active ? 1 : 0.3,
        backgroundColor: active
          ? theme.colors.primary
          : theme.colors.onSurfaceVariant,
      };
    }
    const inputRange = [
      (index - 1) * interval,
      index * interval,
      (index + 1) * interval,
    ];
    return {
      width: interpolate(
        scrollX.value,
        inputRange,
        [7, 24, 7],
        Extrapolation.CLAMP
      ),
      opacity: interpolate(
        scrollX.value,
        inputRange,
        [0.3, 1, 0.3],
        Extrapolation.CLAMP
      ),
      backgroundColor: theme.colors.primary,
    };
  }, [active, index, interval, reduceMotion, theme.colors.primary]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        active ? "Current featured item" : "Go to featured item"
      }
      accessibilityState={{ selected: active }}
      hitSlop={8}
      onPress={onPress}
      style={styles.dotHit}
    >
      <Animated.View style={[styles.dot, style]} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    width: "100%",
    height: HERO_CARD_HEIGHT,
    borderRadius: shapes.heroRadius,
    overflow: "hidden",
    shadowColor: "#1A1625",
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  ringRoot: {
    width: RING_SIZE,
    height: RING_SIZE,
    position: "relative",
  },
  ringTrack: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_HALF,
    borderWidth: RING_STROKE,
  },
  ringHalfRight: {
    position: "absolute",
    top: 0,
    right: 0,
    width: RING_HALF,
    height: RING_SIZE,
    overflow: "hidden",
  },
  ringArcRight: {
    position: "absolute",
    top: 0,
    left: -RING_HALF,
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_HALF,
    borderWidth: RING_STROKE,
    borderColor: "transparent",
  },
  ringHalfLeft: {
    position: "absolute",
    top: 0,
    left: 0,
    width: RING_HALF,
    height: RING_SIZE,
    overflow: "hidden",
  },
  ringArcLeft: {
    position: "absolute",
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_HALF,
    borderWidth: RING_STROKE,
    borderColor: "transparent",
  },
  ringCapStart: {
    position: "absolute",
    top: 0,
    left: RING_HALF - RING_STROKE / 2,
    width: RING_STROKE,
    height: RING_STROKE,
    borderRadius: RING_STROKE / 2,
  },
  ringCapEndWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
  },
  imageFill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  fallbackWatermark: {
    position: "absolute",
    top: -12,
    right: 12,
    opacity: 0.14,
  },
  fallbackLetter: {
    fontSize: 156,
    lineHeight: 170,
    fontWeight: "800",
  },
  imageShade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "68%",
    backgroundImage:
      "linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.42) 48%, rgba(0, 0, 0, 0.88) 100%)",
  },
  badge: {
    position: "absolute",
    top: spacing[4],
    left: spacing[4],
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: shapes.pillRadius,
  },
  badgeOverImage: {
    backgroundColor: "rgba(20, 18, 28, 0.56)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.22)",
  },
  badgeText: {
    letterSpacing: 0.7,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  articleFooter: {
    position: "absolute",
    left: spacing[4],
    right: spacing[4],
    bottom: spacing[4] + 2,
    gap: 4,
  },
  articleMeta: {
    fontVariant: ["tabular-nums"],
  },
  articleTitle: {
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  articleTitleOverImage: {
    fontWeight: "700",
    letterSpacing: -0.3,
    textShadowColor: "rgba(0, 0, 0, 0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  highlightCard: {
    borderRadius: shapes.heroRadius,
  },
  highlightInner: {
    flex: 1,
    padding: spacing[4],
    justifyContent: "space-between",
    gap: spacing[3],
  },
  highlightTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  highlightPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: shapes.pillRadius,
  },
  quoteRow: {
    flex: 1,
    flexDirection: "row",
    gap: spacing[3],
    alignItems: "stretch",
  },
  accentStrip: {
    width: 4,
    borderRadius: 2,
  },
  quoteBody: {
    flex: 1,
    justifyContent: "center",
    gap: 6,
  },
  quoteText: {
    fontFamily: "NotoSerif-Regular",
    fontSize: 16,
    lineHeight: 24,
  },
  quoteNote: {
    fontStyle: "italic",
  },
  sourceChip: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: shapes.pillRadius,
  },
  sourceText: {
    flexShrink: 1,
  },
  dotHit: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  dot: {
    height: 7,
    borderRadius: 4,
  },
});
