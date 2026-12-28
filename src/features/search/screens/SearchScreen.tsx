import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Dimensions,
  FlatList,
  Keyboard,
  useWindowDimensions,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BookmarkActionsDialog } from "@/features/bookmarks/components/BookmarkActionsDialog";
import { BookmarkCard } from "@/features/bookmarks/components/BookmarkCard";
import {
  BOOKMARK_LIST_FILTERS,
  filterBookmarkList,
  type BookmarkListFilter,
} from "@/features/bookmarks/utils/bookmarkFilters";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";
import { useCollectionCounts } from "@/features/bookmarks/hooks/useCollectionCounts";
import { useSearchBookmarks } from "@/features/bookmarks/hooks/useSearchBookmarks";
import type { Bookmark, BookmarkView } from "@/features/bookmarks/types";
import { navigateBack } from "@/shared/navigation/navigateBack";
import { AppText } from "@/shared/ui/AppText";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ExpressiveFilterChip } from "@/shared/ui/ExpressiveFilterChip";
import { IconButton } from "@/shared/ui/IconButton";
import { LoadingState } from "@/shared/ui/LoadingState";
import { Screen } from "@/shared/ui/Screen";
import { SearchField } from "@/shared/ui/SearchField";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/features/search/SearchScreen.styles";
import { getSegmentedItemRadius, spacing, useTheme } from "@/theme";

export function SearchScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const audioInset = useReaderAudioInset();
  const screenHeight = Dimensions.get("screen").height;
  const { height: windowHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [query, setQuery] = useState("");
  const [listFilter, setListFilter] = useState<BookmarkListFilter>("all");
  const { results, status, errorMessage, reload } = useSearchBookmarks(
    query,
    listFilter
  );
  const { allCount, status: countsStatus } = useCollectionCounts();
  const [selectedBookmark, setSelectedBookmark] = useState<
    Bookmark | BookmarkView | null
  >(null);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const trimmedQuery = query.trim();
  const libraryIsEmpty = countsStatus === "ready" && allCount === 0;
  const windowResized = windowHeight < screenHeight - 1;
  const keyboardBottomInset =
    keyboardHeight > 0
      ? windowResized
        ? spacing[4] + audioInset
        : keyboardHeight + spacing[4] + audioInset
      : insets.bottom + spacing[6] + audioInset;

  const filteredResults = useMemo(
    () => filterBookmarkList(results, listFilter),
    [listFilter, results]
  );

  const openBookmark = useCallback(
    (bookmark: Bookmark) => {
      void openBookmarkDestination(bookmark, router);
    },
    [router]
  );

  const keyExtractor = useCallback((bookmark: BookmarkView) => bookmark.id, []);

  const renderItem = useCallback(
    ({ item, index }: { item: BookmarkView; index: number }) => (
      <BookmarkCard
        bookmark={item}
        variant="list"
        highlightQuery={trimmedQuery}
        segmentedRadius={getSegmentedItemRadius(
          index,
          filteredResults.length
        )}
        onPress={openBookmark}
        onLongPress={setSelectedBookmark}
        onMorePress={setSelectedBookmark}
      />
    ),
    [filteredResults.length, openBookmark, trimmedQuery]
  );

  return (
    <Screen>
      <View style={styles.topBar}>
        <View style={styles.backTarget}>
          <IconButton
            icon="arrow-left"
            label="Go back"
            onPress={() => navigateBack(router)}
          />
        </View>

        <View style={styles.searchArea}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder="Title, URL, note, or folder"
          />
        </View>
      </View>

      {trimmedQuery.length > 0 && (results.length > 0 || listFilter !== "all") ? (
        <View style={styles.filterRow}>
          {BOOKMARK_LIST_FILTERS.map((option) => (
            <ExpressiveFilterChip
              key={option.key}
              label={option.label}
              selected={listFilter === option.key}
              onPress={() => setListFilter(option.key)}
            />
          ))}
        </View>
      ) : null}

      <FlatList
        data={filteredResults}
        keyExtractor={keyExtractor}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: keyboardBottomInset },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          status === "idle" ? (
            <View
              style={[
                styles.stateCard,
                { backgroundColor: theme.colors.surfaceContainer },
              ]}
            >
              <View
                style={[
                  styles.stateIconBadge,
                  { backgroundColor: theme.colors.accentContainer },
                ]}
              >
                <MaterialCommunityIcons
                  name={libraryIsEmpty ? "bookmark-outline" : "magnify"}
                  size={24}
                  color={theme.colors.onAccentContainer}
                />
              </View>
              <AppText
                variant="titleLarge"
                style={styles.centeredText}
                accessibilityRole="header"
              >
                {libraryIsEmpty ? "Nothing to search yet" : "Find that thing."}
              </AppText>
              <AppText
                variant="bodyMedium"
                color={theme.colors.onSurfaceVariant}
                style={styles.centeredText}
              >
                {libraryIsEmpty
                  ? "Save a link to Paperclip and search it by title, URL, note, or folder."
                  : "Search by title, URL, note, domain, or folder name."}
              </AppText>
            </View>
          ) : status === "loading" ? (
            <LoadingState compact message="Searching…" />
          ) : status === "error" ? (
            <ErrorState compact message={errorMessage ?? "Search failed."} />
          ) : listFilter !== "all" ? (
            <View
              style={[
                styles.emptyFilterCard,
                { backgroundColor: theme.colors.surfaceContainer },
              ]}
            >
              <MaterialCommunityIcons
                name={
                  listFilter === "quick"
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
                {listFilter === "quick"
                  ? "No quick reads match this search."
                  : "No unread links match this search."}
              </AppText>
            </View>
          ) : (
            <View
              style={[
                styles.stateCard,
                { backgroundColor: theme.colors.surfaceContainer },
              ]}
            >
              <View
                style={[
                  styles.stateIconBadge,
                  { backgroundColor: theme.colors.surfaceContainerHigh },
                ]}
              >
                <MaterialCommunityIcons
                  name="magnify-close"
                  size={24}
                  color={theme.colors.onSurfaceVariant}
                />
              </View>
              <AppText variant="titleMedium" style={styles.centeredText}>
                No links found
              </AppText>
              <AppText
                variant="bodyMedium"
                color={theme.colors.onSurfaceVariant}
                style={styles.centeredText}
              >
                {libraryIsEmpty
                  ? "Save a link to Paperclip and search it by title, URL, note, or folder."
                  : `Nothing in your library matches “${trimmedQuery}”.`}
              </AppText>
            </View>
          )
        }
        ListHeaderComponent={
          status === "ready" && filteredResults.length > 0 ? (
            <AppText
              variant="bodySmall"
              color={theme.colors.onSurfaceVariant}
              style={styles.resultsCount}
            >
              {filteredResults.length}{" "}
              {filteredResults.length === 1 ? "result" : "results"}
            </AppText>
          ) : undefined
        }
        renderItem={renderItem}
      />

      <BookmarkActionsDialog
        bookmark={selectedBookmark}
        visible={selectedBookmark !== null}
        isPrivate={false}
        onClose={() => setSelectedBookmark(null)}
        onChanged={() => {
          reload();
        }}
      />
    </Screen>
  );
}
