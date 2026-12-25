import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BookmarkActionsDialog } from "@/features/bookmarks/components/BookmarkActionsDialog";
import { BookmarkCard } from "@/features/bookmarks/components/BookmarkCard";
import {
  BookmarkSortDialog,
  formatBookmarkSortLabel,
} from "@/features/bookmarks/components/BookmarkSortDialog";
import { BookmarkViewSelector } from "@/features/bookmarks/components/BookmarkViewSelector";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";
import { useBookmarkSortMode } from "@/features/bookmarks/hooks/useBookmarkSortMode";
import { useBookmarkViewMode } from "@/features/bookmarks/hooks/useBookmarkViewMode";
import { useCollectionBookmarks } from "@/features/bookmarks/hooks/useCollectionBookmarks";
import { refreshMissingPreviews } from "@/features/bookmarks/services/previewService";
import type {
  Bookmark,
  BookmarkCollection,
  BookmarkView,
  BookmarkViewMode,
} from "@/features/bookmarks/types";
import { BOOKMARK_VIEW_MODES } from "@/features/bookmarks/types";
import { navigateBack } from "@/shared/navigation/navigateBack";
import { AnimatedLayoutChange } from "@/shared/ui/AnimatedLayoutChange";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { IconButton } from "@/shared/ui/IconButton";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { LoadingState } from "@/shared/ui/LoadingState";
import { Screen } from "@/shared/ui/Screen";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { styles } from "@/styles/features/bookmarks/BookmarkCollectionScreen.styles";
import { spacing } from "@/theme";

type BookmarkCollectionScreenProps = {
  collection: BookmarkCollection;
  title: string;
};

export function BookmarkCollectionScreen({ collection, title }: BookmarkCollectionScreenProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const audioInset = useReaderAudioInset();
  const { sortMode, setSortMode } = useBookmarkSortMode();
  const { bookmarks, total, loadingMore, status, errorMessage, reload, loadMore } =
    useCollectionBookmarks(collection, sortMode);
  const [selectedBookmark, setSelectedBookmark] = useState<Bookmark | BookmarkView | null>(
    null
  );
  const [sortVisible, setSortVisible] = useState(false);
  const [sortAnchor, setSortAnchor] = useState<MenuAnchor | null>(null);
  const { viewMode, setViewMode } = useBookmarkViewMode();
  const [viewDirection, setViewDirection] = useState<1 | -1>(1);
  const [refreshing, setRefreshing] = useState(false);
  const rows = useMemo(() => {
    if (viewMode !== "grid") {
      return bookmarks.map((bookmark) => [bookmark]);
    }
    const next: BookmarkView[][] = [];
    for (let index = 0; index < bookmarks.length; index += 2) {
      next.push(bookmarks.slice(index, index + 2));
    }
    return next;
  }, [bookmarks, viewMode]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshMissingPreviews();
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const handleViewModeChange = useCallback(
    (nextMode: BookmarkViewMode) => {
      const nextIndex = BOOKMARK_VIEW_MODES.indexOf(nextMode);
      const currentIndex = BOOKMARK_VIEW_MODES.indexOf(viewMode);
      setViewDirection(nextIndex >= currentIndex ? 1 : -1);
      setViewMode(nextMode);
    },
    [setViewMode, viewMode]
  );

  const openBookmark = useCallback(
    (bookmark: Bookmark) => {
      void openBookmarkDestination(bookmark, router);
    },
    [router]
  );

  const collectionIcon =
    collection === "all"
      ? "bookmark-multiple-outline"
      : collection === "favorites"
        ? "heart-outline"
        : "inbox-outline";
  const emptyTitle =
    collection === "all"
      ? "No saved links yet"
      : collection === "favorites"
        ? "No favorites yet"
        : "Nothing uncategorized";
  const emptyDescription =
    collection === "all"
      ? "Links you share to Paperclip or add manually will appear here."
      : collection === "favorites"
        ? "Long-press a saved link and choose Add to favorites."
        : "Every saved link already belongs to a folder.";

  return (
    <Screen>
      <TopAppBar
        title={title}
        titleVariant="titleLarge"
        onBack={() => navigateBack(router)}
        actions={
          <IconButton
            icon="sort-variant"
            label="Sort bookmarks"
            onPress={(event) => {
              setSortAnchor({
                x: event.nativeEvent.pageX,
                y: event.nativeEvent.pageY,
              });
              setSortVisible(true);
            }}
          />
        }
      />

      {status === "ready" && bookmarks.length > 0 ? (
        <BookmarkViewSelector
          viewMode={viewMode}
          onChange={handleViewModeChange}
          summary={`${total > 0 ? total : bookmarks.length} saved · ${formatBookmarkSortLabel(sortMode)}`}
        />
      ) : null}

      <AnimatedLayoutChange
        transitionKey={`${viewMode}-${sortMode}`}
        direction={viewDirection}
      >
      <FlatList
        data={rows}
        keyExtractor={(row) => row[0]?.id ?? "empty-row"}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews
        onEndReached={() => {
          void loadMore();
        }}
        onEndReachedThreshold={0.6}
        ListFooterComponent={
          loadingMore ? (
            <LoadingState compact message="Loading more links…" />
          ) : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void handleRefresh();
            }}
          />
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + spacing[6] + audioInset },
        ]}
        ListEmptyComponent={
          status === "loading" ? (
            <LoadingState compact message="Loading your links…" />
          ) : status === "error" ? (
            <ErrorState
              compact
              message={errorMessage ?? "Could not load these bookmarks."}
              onRetry={() => {
                void reload();
              }}
            />
          ) : (
            <EmptyState
              icon={collectionIcon}
              title={emptyTitle}
              description={emptyDescription}
            />
          )
        }
        renderItem={({ item: row }) =>
          viewMode === "grid" ? (
            <View style={[styles.column, styles.gridRow]}>
              {row.map((bookmark) => (
                <View key={bookmark.id} style={styles.gridItem}>
                  <BookmarkCard
                    bookmark={bookmark}
                    variant="grid"
                    onPress={openBookmark}
                    onLongPress={setSelectedBookmark}
                  />
                </View>
              ))}
            </View>
          ) : (
            <BookmarkCard
              bookmark={row[0]}
              variant={viewMode === "cards" ? "cards" : "list"}
              onPress={openBookmark}
              onLongPress={setSelectedBookmark}
            />
          )
        }
      />
      </AnimatedLayoutChange>

      <BookmarkSortDialog
        visible={sortVisible}
        sortMode={sortMode}
        anchor={sortAnchor}
        onChange={setSortMode}
        onClose={() => setSortVisible(false)}
      />

      <BookmarkActionsDialog
        bookmark={selectedBookmark}
        visible={selectedBookmark !== null}
        onClose={() => setSelectedBookmark(null)}
        onChanged={() => {
          void reload();
        }}
      />
    </Screen>
  );
}
