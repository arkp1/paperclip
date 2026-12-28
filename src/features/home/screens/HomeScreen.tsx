import { useRouter } from "expo-router";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Image as RNImage,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import {
  GestureDetector,
  ScrollView as GHScrollView,
  usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  LinearTransition,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import { BookmarkActionsDialog } from "@/features/bookmarks/components/BookmarkActionsDialog";
import { refreshMissingPreviews } from "@/features/bookmarks/services/previewService";
import type { BookmarkView } from "@/features/bookmarks/types";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import { classifyLink } from "@/shared/utils/linkClassifier";
import { PaperFolderIcon } from "@/features/folders/components/PaperFolderIcon";
import type { Folder } from "@/features/folders/types";
import { HomeFilterChip } from "@/features/home/components/HomeFilterChip";
import { HomeInboxRow } from "@/features/home/components/HomeInboxRow";
import {
  HeroDeckCard,
  HeroDot,
} from "@/features/home/components/HomeSmartHero";
import type { HomeBookmarkView } from "@/features/home/data/homeRepository";
import { useHomeLibrary } from "@/features/home/hooks/useHomeLibrary";
import { useRecentFolders } from "@/features/home/hooks/useRecentFolders";
import {
  buildSmartHeroDeck,
  countUnreadBookmarks,
  filterHomeBookmarks,
  localDateKey,
  type HomeInboxFilter,
} from "@/features/home/smartHero";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { LIST_LAYOUT_DURATION } from "@/shared/motion/presets";
import { AppText } from "@/shared/ui/AppText";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { useFloatingNavigationInset } from "@/shared/ui/FloatingBottomNavigation";
import { LoadingState } from "@/shared/ui/LoadingState";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { Screen } from "@/shared/ui/Screen";
import { SegmentedListGroup } from "@/shared/ui/SegmentedList";
import { useTabSwipePagerGesture } from "@/shared/ui/TabSwipeArea";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/features/home/HomeScreen.styles";
import { folderTone, pickFolderColorKey, spacing, useTheme } from "@/theme";

const PAPERCLIP_LOGO = require("../../../../assets/images/paperclip-icon-monochrome.png");

const HERO_SETTLE_DURATION = 400;
const HERO_SETTLE_EASING = Easing.bezier(0.2, 0.95, 0.3, 1);
const HERO_EDGE_RESISTANCE = 0.25;
const HERO_DISTANCE_THRESHOLD_RATIO = 0.18;
const HERO_VELOCITY_THRESHOLD = 280;

const INBOX_PREVIEW_LIMIT = 6;
const FILTER_OPTIONS: { key: HomeInboxFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "quick", label: "Quick" },
];

export function HomeScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const bottomInset = useFloatingNavigationInset();
  const pagerGesture = useTabSwipePagerGesture();
  const reduceMotion = useReducedMotion();

  const heroCardWidth = Math.max(260, width - spacing[4] * 2);
  const heroInterval = heroCardWidth;
  const heroScrollX = useSharedValue(0);
  const heroStartScrollX = useSharedValue(0);
  const heroCountShared = useSharedValue(0);
  const heroIntervalShared = useSharedValue(heroInterval);
  const heroPanActivated = useSharedValue(false);
  const heroPanEnded = useSharedValue(false);

  useEffect(() => {
    heroIntervalShared.value = heroInterval;
  }, [heroInterval, heroIntervalShared]);

  const heroTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -heroScrollX.value }],
  }));

  const {
    folders,
    status: foldersStatus,
    errorMessage: foldersError,
    refreshing: foldersRefreshing,
    refresh: refreshFolders,
    reload: reloadFolders,
  } = useRecentFolders();
  const {
    bookmarks,
    continueCandidates,
    rediscoverCandidates,
    highlights,
    status: bookmarksStatus,
    errorMessage: bookmarksError,
    refreshing: bookmarksRefreshing,
    refresh: refreshBookmarks,
    reload: reloadBookmarks,
  } = useHomeLibrary();

  const [previewRefreshing, setPreviewRefreshing] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [inboxFilter, setInboxFilter] = useState<HomeInboxFilter>("all");
  const [bookmarksLayoutReady, setBookmarksLayoutReady] = useState(false);
  const [selectedBookmark, setSelectedBookmark] = useState<BookmarkView | null>(
    null
  );
  const prefetchedUris = useRef(new Set<string>());

  // Capture local calendar date once per mount so daily edition stays stable.
  const todayKey = useMemo(() => localDateKey(), []);

  useEffect(() => {
    if (bookmarksStatus === "ready" && !bookmarksLayoutReady) {
      setBookmarksLayoutReady(true);
    }
  }, [bookmarksLayoutReady, bookmarksStatus]);

  const bookmarkItemLayout =
    bookmarksLayoutReady && !reduceMotion
      ? LinearTransition.duration(LIST_LAYOUT_DURATION).easing(
          Easing.out(Easing.cubic)
        )
      : undefined;

  const recentTop3Ids = useMemo(
    () => new Set(bookmarks.slice(0, 3).map((bookmark) => bookmark.id)),
    [bookmarks]
  );

  const { cards: heroCards, heroBookmarkIds } = useMemo(
    () =>
      buildSmartHeroDeck(bookmarks, highlights, {
        dateKey: todayKey,
        continueCandidates,
        rediscoverCandidates,
        recentTop3Ids,
        classifier: classifyLink,
      }),
    [
      bookmarks,
      continueCandidates,
      highlights,
      recentTop3Ids,
      rediscoverCandidates,
      todayKey,
    ]
  );

  useEffect(() => {
    heroCountShared.value = heroCards.length;
  }, [heroCards.length, heroCountShared]);

  const unreadCount = useMemo(
    () => countUnreadBookmarks(bookmarks),
    [bookmarks]
  );

  const filteredBookmarks = useMemo(
    () =>
      filterHomeBookmarks(
        bookmarks,
        inboxFilter,
        heroBookmarkIds,
        inboxFilter === "all" ? INBOX_PREVIEW_LIMIT : 8
      ),
    [bookmarks, heroBookmarkIds, inboxFilter]
  );

  // Prefetch adjacent hero preview images.
  useEffect(() => {
    const nearbyUris = [
      heroCards[heroIndex - 1],
      heroCards[heroIndex],
      heroCards[heroIndex + 1],
    ]
      .map((card) =>
        card && card.kind !== "highlight" && card.bookmark.previewImagePath
          ? resolvePreviewImageUri(card.bookmark.previewImagePath)
          : null
      )
      .filter((uri): uri is string => Boolean(uri))
      .filter((uri) => !prefetchedUris.current.has(uri));

    if (nearbyUris.length === 0) {
      return;
    }
    if (prefetchedUris.current.size > 32) {
      prefetchedUris.current.clear();
    }
    nearbyUris.forEach((uri) => prefetchedUris.current.add(uri));
    void Image.prefetch(nearbyUris, "memory-disk").catch(() => {
      nearbyUris.forEach((uri) => prefetchedUris.current.delete(uri));
    });
  }, [heroCards, heroIndex]);

  const goToHero = useCallback(
    (index: number) => {
      const maxIndex = Math.max(0, heroCards.length - 1);
      const clamped = Math.max(0, Math.min(maxIndex, index));
      setHeroIndex(clamped);
      heroScrollX.value = withTiming(clamped * heroInterval, {
        duration: reduceMotion ? 0 : HERO_SETTLE_DURATION,
        easing: HERO_SETTLE_EASING,
      });
    },
    [heroCards.length, heroInterval, heroScrollX, reduceMotion]
  );

  const heroPanGesture = usePanGesture({
    enabled: heroCards.length > 1,
    activeOffsetX: [-10, 10],
    failOffsetY: [-10, 10],
    block: pagerGesture ?? undefined,
    onActivate: () => {
      "worklet";
      heroPanActivated.value = true;
      heroPanEnded.value = false;
      cancelAnimation(heroScrollX);
      heroStartScrollX.value = heroScrollX.value;
    },
    onUpdate: (event) => {
      "worklet";
      const count = heroCountShared.value;
      const interval = heroIntervalShared.value;
      const maxScrollX = Math.max(0, (count - 1) * interval);
      const raw = heroStartScrollX.value - event.translationX;
      if (raw < 0) {
        heroScrollX.value = raw * HERO_EDGE_RESISTANCE;
      } else if (raw > maxScrollX) {
        heroScrollX.value = maxScrollX + (raw - maxScrollX) * HERO_EDGE_RESISTANCE;
      } else {
        heroScrollX.value = raw;
      }
    },
    onDeactivate: (event) => {
      "worklet";
      heroPanEnded.value = true;
      const count = heroCountShared.value;
      const interval = heroIntervalShared.value;
      if (count <= 0 || interval <= 0) {
        return;
      }
      const lastIndex = count - 1;
      const fromIndex = Math.max(
        0,
        Math.min(lastIndex, Math.round(heroStartScrollX.value / interval))
      );
      const distanceThreshold = interval * HERO_DISTANCE_THRESHOLD_RATIO;
      let targetIndex = fromIndex;

      if (event.velocityX < -HERO_VELOCITY_THRESHOLD) {
        targetIndex = Math.min(lastIndex, fromIndex + 1);
      } else if (event.velocityX > HERO_VELOCITY_THRESHOLD) {
        targetIndex = Math.max(0, fromIndex - 1);
      } else if (event.translationX < -distanceThreshold) {
        targetIndex = Math.min(lastIndex, fromIndex + 1);
      } else if (event.translationX > distanceThreshold) {
        targetIndex = Math.max(0, fromIndex - 1);
      }

      runOnJS(setHeroIndex)(targetIndex);
      heroScrollX.value = withTiming(targetIndex * interval, {
        duration: reduceMotion ? 0 : HERO_SETTLE_DURATION,
        easing: HERO_SETTLE_EASING,
      });
    },
    onFinalize: () => {
      "worklet";
      if (heroPanActivated.value && !heroPanEnded.value) {
        const count = heroCountShared.value;
        const interval = heroIntervalShared.value;
        if (count > 0 && interval > 0) {
          const lastIndex = count - 1;
          const targetIndex = Math.max(
            0,
            Math.min(lastIndex, Math.round(heroScrollX.value / interval))
          );
          runOnJS(setHeroIndex)(targetIndex);
          heroScrollX.value = withTiming(targetIndex * interval, {
            duration: reduceMotion ? 0 : HERO_SETTLE_DURATION,
            easing: HERO_SETTLE_EASING,
          });
        }
      }
      heroPanActivated.value = false;
      heroPanEnded.value = false;
    },
  });

  useEffect(() => {
    const maxIndex = Math.max(0, heroCards.length - 1);
    if (heroIndex > maxIndex) {
      setHeroIndex(maxIndex);
      heroScrollX.value = maxIndex * heroInterval;
    }
  }, [heroCards.length, heroIndex, heroInterval, heroScrollX]);

  const refreshing =
    foldersRefreshing || bookmarksRefreshing || previewRefreshing;

  const openFolder = useCallback(
    (folder: Folder) => {
      router.push({
        pathname: "/folders/[folderId]",
        params: { folderId: folder.id },
      });
    },
    [router]
  );

  const openBookmark = useCallback(
    (bookmark: HomeBookmarkView) => {
      void openBookmarkDestination(bookmark, router);
    },
    [router]
  );

  const openHighlightInReader = useCallback(
    (bookmarkId: string) => {
      router.push({
        pathname: "/read/[bookmarkId]",
        params: { bookmarkId },
      });
    },
    [router]
  );

  const refreshAll = useCallback(async () => {
    setPreviewRefreshing(true);
    try {
      await refreshMissingPreviews();
      await Promise.all([refreshFolders(), refreshBookmarks()]);
    } catch (error) {
      console.warn("Could not refresh the library.", error);
    } finally {
      setPreviewRefreshing(false);
    }
  }, [refreshBookmarks, refreshFolders]);

  const emptyFilterMessage =
    inboxFilter === "quick"
      ? "No quick reads under 5 minutes yet."
      : inboxFilter === "unread"
        ? "All caught up — nothing unread right now."
        : "Everything saved is featured above.";

  return (
    <Screen style={{ backgroundColor: theme.colors.canvas }}>
      <ScrollView
        scrollEventThrottle={16}
        contentContainerStyle={[styles.content, { paddingBottom: bottomInset }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refreshAll();
            }}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Top brand lockup + subtle tonal unread pill */}
        <View style={styles.header}>
          <View style={styles.wordmarkRow}>
            <View
              style={styles.wordmarkLogoWrap}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <RNImage
                source={PAPERCLIP_LOGO}
                resizeMode="contain"
                style={[
                  styles.wordmarkLogo,
                  { tintColor: theme.colors.primary },
                ]}
              />
            </View>
            <AppText
              variant="titleLarge"
              style={styles.wordmark}
              accessibilityRole="header"
            >
              paperclip
            </AppText>
          </View>

          {unreadCount > 0 ? (
            <View
              style={[
                styles.statusPill,
                { backgroundColor: theme.colors.surfaceContainer },
              ]}
              accessibilityLabel={`${unreadCount} unread`}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: theme.colors.primary },
                ]}
              />
              <AppText
                variant="labelMedium"
                color={theme.colors.onSurfaceVariant}
                style={styles.statusText}
              >
                {unreadCount} unread
              </AppText>
            </View>
          ) : null}
        </View>

        {/* 1. Smart Hero Deck */}
        {heroCards.length > 0 ? (
          <View style={styles.heroSection}>
            <GestureDetector gesture={heroPanGesture}>
              <View style={{ width: heroCardWidth, overflow: "hidden" }}>
                <Animated.View
                  style={[
                    {
                      flexDirection: "row",
                      width: heroCardWidth * heroCards.length,
                    },
                    heroTrackStyle,
                  ]}
                >
                  {heroCards.map((card, index) => (
                    <HeroDeckCard
                      key={card.key}
                      card={card}
                      index={index}
                      scrollX={heroScrollX}
                      cardWidth={heroCardWidth}
                      interval={heroInterval}
                      reduceMotion={reduceMotion}
                      onOpenBookmark={openBookmark}
                      onOpenHighlight={openHighlightInReader}
                    />
                  ))}
                </Animated.View>
              </View>
            </GestureDetector>

            {heroCards.length > 1 ? (
              <View style={styles.heroDots}>
                {heroCards.map((card, index) => (
                  <HeroDot
                    key={card.key}
                    index={index}
                    scrollX={heroScrollX}
                    interval={heroInterval}
                    active={index === heroIndex}
                    reduceMotion={reduceMotion}
                    onPress={() => goToHero(index)}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 2. Expressive Folders Shelf */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <AppText variant="titleMedium" style={styles.sectionTitle}>
              Folders
            </AppText>
            {folders.length > 0 ? (
              <ExpressivePressable
                accessibilityRole="button"
                accessibilityLabel="View all folders"
                onPress={() => router.navigate("/folders")}
                rippleVariant="circular"
                style={styles.viewAll}
              >
                <AppText variant="labelLarge" color={theme.colors.primary}>
                  View all
                </AppText>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={16}
                  color={theme.colors.primary}
                />
              </ExpressivePressable>
            ) : null}
          </View>

          {foldersStatus === "loading" ? (
            <LoadingState compact message="Loading your folders…" />
          ) : foldersStatus === "error" ? (
            <ErrorState
              compact
              message={foldersError ?? "Could not load your folders."}
              onRetry={() => {
                void reloadFolders();
              }}
            />
          ) : folders.length === 0 ? (
            <EmptyState
              icon="folder-open-outline"
              title="No folders yet"
              description="Create a folder from Folders and it will appear here for quick access."
              action={{
                label: "Go to folders",
                onPress: () => router.navigate("/folders"),
              }}
            />
          ) : (
            <GHScrollView
              horizontal
              nestedScrollEnabled
              directionalLockEnabled
              showsHorizontalScrollIndicator={false}
              disallowInterruption
              block={pagerGesture ?? undefined}
              style={{ marginHorizontal: -spacing[4] }}
              contentContainerStyle={styles.recentFoldersStrip}
            >
              {folders.map((folder) => (
                <RecentFolderCard
                  key={folder.id}
                  folder={folder}
                  onPress={openFolder}
                />
              ))}
            </GHScrollView>
          )}
        </View>

        {/* 3. Filterable M3 Expressive Segmented Inbox */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <AppText variant="titleMedium" style={styles.sectionTitle}>
              Recently saved
            </AppText>
            {bookmarks.length > 0 ? (
              <ExpressivePressable
                accessibilityRole="button"
                accessibilityLabel="View all saved links"
                onPress={() => router.push("/bookmarks/all")}
                rippleVariant="circular"
                style={styles.viewAll}
              >
                <AppText variant="labelLarge" color={theme.colors.primary}>
                  View all
                </AppText>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={16}
                  color={theme.colors.primary}
                />
              </ExpressivePressable>
            ) : null}
          </View>

          {bookmarks.length > 0 ? (
            <View style={styles.filterRow}>
              {FILTER_OPTIONS.map((option) => (
                <HomeFilterChip
                  key={option.key}
                  label={option.label}
                  selected={inboxFilter === option.key}
                  onPress={() => setInboxFilter(option.key)}
                />
              ))}
            </View>
          ) : null}

          {bookmarksStatus === "loading" ? (
            <LoadingState compact message="Loading saved links…" />
          ) : bookmarksStatus === "error" ? (
            <ErrorState
              compact
              message={bookmarksError ?? "Could not load recently saved links."}
              onRetry={() => {
                void reloadBookmarks();
              }}
            />
          ) : bookmarks.length === 0 ? (
            <EmptyState
              icon="bookmark-plus-outline"
              title="Nothing saved yet"
              description="Share any link to Paperclip from your browser or another app, or add one here."
              action={{
                label: "Save a link",
                onPress: () => router.push("/bookmarks/save"),
              }}
            />
          ) : filteredBookmarks.length === 0 ? (
            <View
              style={[
                styles.emptyFilterCard,
                { backgroundColor: theme.colors.surfaceContainer },
              ]}
            >
              <MaterialCommunityIcons
                name={
                  inboxFilter === "quick"
                    ? "lightning-bolt-outline"
                    : "check-circle-outline"
                }
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
              <AppText
                variant="bodyMedium"
                color={theme.colors.onSurfaceVariant}
                style={{ flex: 1 }}
              >
                {emptyFilterMessage}
              </AppText>
            </View>
          ) : (
            <SegmentedListGroup>
              {filteredBookmarks.map((bookmark, index) => (
                <Animated.View key={bookmark.id} layout={bookmarkItemLayout}>
                  <HomeInboxRow
                    bookmark={bookmark}
                    index={index}
                    count={filteredBookmarks.length}
                    onPress={openBookmark}
                    onMorePress={setSelectedBookmark}
                  />
                </Animated.View>
              ))}
            </SegmentedListGroup>
          )}
        </View>
      </ScrollView>

      <BookmarkActionsDialog
        bookmark={selectedBookmark}
        visible={selectedBookmark !== null}
        isPrivate={false}
        onClose={() => setSelectedBookmark(null)}
        onChanged={() => {
          void reloadBookmarks();
        }}
      />
    </Screen>
  );
}

const RecentFolderCard = memo(function RecentFolderCard({
  folder,
  onPress,
}: {
  folder: Folder;
  onPress: (folder: Folder) => void;
}) {
  const { theme, isDark, folderTonal } = useTheme();
  const colorKey = folder.colorKey ?? pickFolderColorKey(folder.id);
  const tone = folderTone(
    colorKey,
    theme.scheme,
    theme.colors.canvas,
    theme.colors.surfaceContainer
  );
  const cardBg = folderTonal ? tone.card : theme.colors.surfaceContainer;
  const countLabel = `${folder.bookmarkCount ?? 0} saved`;

  return (
    <ExpressivePressable
      accessibilityRole="button"
      accessibilityLabel={`${folder.name}. ${countLabel}.`}
      accessibilityHint="Opens this folder"
      onPress={() => onPress(folder)}
      style={[
        styles.recentFolderCard,
        {
          backgroundColor: cardBg,
          shadowColor: isDark ? "#000000" : tone.shadow,
          shadowOpacity: isDark ? 0 : 0.08,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: isDark ? 0 : 1,
        },
      ]}
    >
      <PaperFolderIcon
        colorKey={colorKey}
        iconKey={folder.iconKey}
        size={42}
      />
      <View style={styles.recentFolderCopy}>
        <AppText
          variant="titleSmall"
          numberOfLines={1}
          style={styles.recentFolderTitle}
        >
          {folder.name}
        </AppText>
        <AppText
          variant="bodySmall"
          color={theme.colors.onSurfaceVariant}
          numberOfLines={1}
          style={styles.recentFolderCount}
        >
          {countLabel}
        </AppText>
      </View>
    </ExpressivePressable>
  );
});
