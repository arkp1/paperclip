import { useCallback, useEffect, useState } from "react";
import { Dimensions, FlatList, Keyboard, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BookmarkActionsDialog } from "@/features/bookmarks/components/BookmarkActionsDialog";
import { BookmarkCard } from "@/features/bookmarks/components/BookmarkCard";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";
import { useCollectionCounts } from "@/features/bookmarks/hooks/useCollectionCounts";
import { useSearchBookmarks } from "@/features/bookmarks/hooks/useSearchBookmarks";
import type { Bookmark, BookmarkView } from "@/features/bookmarks/types";
import { navigateBack } from "@/shared/navigation/navigateBack";
import { AppText } from "@/shared/ui/AppText";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { IconButton } from "@/shared/ui/IconButton";
import { LoadingState } from "@/shared/ui/LoadingState";
import { Screen } from "@/shared/ui/Screen";
import { SearchField } from "@/shared/ui/SearchField";
import { styles } from "@/styles/features/search/SearchScreen.styles";
import { spacing, useTheme } from "@/theme";

export function SearchScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const audioInset = useReaderAudioInset();
  const screenHeight = Dimensions.get("screen").height;
  const { height: windowHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [query, setQuery] = useState("");
  const { results, status, errorMessage, reload } = useSearchBookmarks(query);
  const { allCount, status: countsStatus } = useCollectionCounts();
  const [selectedBookmark, setSelectedBookmark] = useState<Bookmark | BookmarkView | null>(
    null
  );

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

  const openBookmark = useCallback(
    (bookmark: Bookmark) => {
      void openBookmarkDestination(bookmark, router);
    },
    [router]
  );

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton icon="arrow-left" label="Go back" onPress={() => navigateBack(router)} />

        <View style={styles.searchArea}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder="Title, URL, note, or folder"
          />
        </View>
      </View>

      <FlatList
        data={results}
        keyExtractor={(bookmark) => bookmark.id}
        initialNumToRender={6}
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
            libraryIsEmpty ? (
              <EmptyState
                icon="bookmark-outline"
                title="Nothing to search yet"
                description="Save a link to Paperclip and search it by title, URL, note, or folder."
              />
            ) : (
              <View style={styles.idleEmpty}>
                <AppText
                  variant="headlineSmall"
                  style={styles.centeredText}
                  accessibilityRole="header"
                >
                  Find that thing.
                </AppText>
                <AppText
                  variant="bodyMedium"
                  color={theme.colors.onSurfaceVariant}
                  style={styles.centeredText}
                >
                  Find saved links by title, URL, note, domain, or folder name.
                </AppText>
              </View>
            )
          ) : status === "loading" ? (
            <LoadingState compact message="Searching…" />
          ) : status === "error" ? (
            <ErrorState compact message={errorMessage ?? "Search failed."} />
          ) : libraryIsEmpty ? (
            <EmptyState
              icon="bookmark-outline"
              title="Nothing to search yet"
              description="Save a link to Paperclip and search it by title, URL, note, or folder."
            />
          ) : (
            <EmptyState
              icon="magnify-close"
              title="No links found"
              description={`Nothing in your library matches “${trimmedQuery}”.`}
            />
          )
        }
        ListHeaderComponent={
          status === "ready" && results.length > 0 ? (
            <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
              {results.length} {results.length === 1 ? "result" : "results"}
            </AppText>
          ) : undefined
        }
        renderItem={({ item }) => (
          <BookmarkCard
            bookmark={item}
            variant="list"
            highlightQuery={trimmedQuery}
            onPress={openBookmark}
            onLongPress={setSelectedBookmark}
          />
        )}
      />

      <BookmarkActionsDialog
        bookmark={selectedBookmark}
        visible={selectedBookmark !== null}
        onClose={() => setSelectedBookmark(null)}
        onChanged={() => {
          reload();
        }}
      />
    </Screen>
  );
}
