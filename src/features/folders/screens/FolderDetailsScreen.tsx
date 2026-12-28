import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, RefreshControl, View } from "react-native";
import Animated, { Easing, LinearTransition } from "react-native-reanimated";

import { appAlert as Alert } from "@/shared/ui/appAlert";
import { useFocusEffect, useRouter } from "expo-router";

import { BookmarkCard } from "@/features/bookmarks/components/BookmarkCard";
import { BookmarkActionsDialog } from "@/features/bookmarks/components/BookmarkActionsDialog";
import {
  BookmarkSortDialog,
  formatBookmarkSortLabel,
} from "@/features/bookmarks/components/BookmarkSortDialog";
import { BookmarkViewSelector } from "@/features/bookmarks/components/BookmarkViewSelector";
import {
  BOOKMARK_LIST_FILTERS,
  filterBookmarkList,
  type BookmarkListFilter,
} from "@/features/bookmarks/utils/bookmarkFilters";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import type { Bookmark, BookmarkViewMode } from "@/features/bookmarks/types";
import { BOOKMARK_VIEW_MODES } from "@/features/bookmarks/types";
import { useBookmarkSortMode } from "@/features/bookmarks/hooks/useBookmarkSortMode";
import { useBookmarkViewMode } from "@/features/bookmarks/hooks/useBookmarkViewMode";
import { useFolderBookmarks } from "@/features/bookmarks/hooks/useFolderBookmarks";
import { refreshMissingPreviews } from "@/features/bookmarks/services/previewService";
import {
  isPrivateSpaceUnlocked,
  unlockPrivateSpace,
  usePrivateSpaceSession,
} from "@/core/security/privateSpaceSession";
import { usePrivateScreenCapture } from "@/core/security/usePrivateScreenCapture";
import { DeleteFolderDialog } from "@/features/folders/components/DeleteFolderDialog";
import { FolderActionsDialog } from "@/features/folders/components/FolderActionsDialog";
import { FolderNameDialog } from "@/features/folders/components/FolderNameDialog";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { navigateBack } from "@/shared/navigation/navigateBack";
import {
  deleteFolder,
  renameFolder,
  setFolderColor,
  setFolderIcon,
  setFolderPrivate,
} from "@/features/folders/data/folderRepository";
import type { FolderColorKey } from "@/theme";
import { describeFolderError } from "@/features/folders/errors";
import { useFolderDetails } from "@/features/folders/hooks/useFolderDetails";
import type { FolderDeleteStrategy } from "@/features/folders/types";
import { AnimatedLayoutChange } from "@/shared/ui/AnimatedLayoutChange";
import { AppText } from "@/shared/ui/AppText";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ExpressiveFilterChip } from "@/shared/ui/ExpressiveFilterChip";
import { useFloatingNavigationInset } from "@/shared/ui/FloatingBottomNavigation";
import { IconButton } from "@/shared/ui/IconButton";
import { LoadingState } from "@/shared/ui/LoadingState";
import { Screen } from "@/shared/ui/Screen";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { LIST_LAYOUT_DURATION } from "@/shared/motion/presets";
import { styles } from "@/styles/features/folders/FolderDetailsScreen.styles";
import { getSegmentedItemRadius, useTheme } from "@/theme";

type FolderDetailsScreenProps = {
  folderId: string;
};

export function FolderDetailsScreen({ folderId }: FolderDetailsScreenProps) {
  const { theme } = useTheme();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const bottomInset = useFloatingNavigationInset();

  const { folder, status, errorMessage, reload } = useFolderDetails(folderId);
  const { sortMode, setSortMode } = useBookmarkSortMode();
  const {
    bookmarks,
    status: bookmarksStatus,
    errorMessage: bookmarksError,
    reload: reloadBookmarks,
  } = useFolderBookmarks(folderId, sortMode);

  const [actionsVisible, setActionsVisible] = useState(false);
  const [actionsAnchor, setActionsAnchor] = useState<MenuAnchor | null>(null);
  const [sortVisible, setSortVisible] = useState(false);
  const [sortAnchor, setSortAnchor] = useState<MenuAnchor | null>(null);
  const [renameVisible, setRenameVisible] = useState(false);
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [selectedBookmark, setSelectedBookmark] = useState<Bookmark | null>(null);
  const { viewMode, setViewMode } = useBookmarkViewMode();
  const [viewDirection, setViewDirection] = useState<1 | -1>(1);
  const [listFilter, setListFilter] = useState<BookmarkListFilter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [layoutReady, setLayoutReady] = useState(false);
  const { isUnlocked } = usePrivateSpaceSession();

  useEffect(() => {
    if (bookmarksStatus === "ready" && !layoutReady) {
      setLayoutReady(true);
    }
  }, [bookmarksStatus, layoutReady]);

  const itemLayoutAnimation = useMemo(
    () =>
      layoutReady && !reduceMotion
        ? LinearTransition.duration(LIST_LAYOUT_DURATION).easing(
            Easing.out(Easing.cubic)
          )
        : undefined,
    [layoutReady, reduceMotion]
  );
  const isLockedPrivate = Boolean(folder?.isPrivate && !isUnlocked);
  const capture = usePrivateScreenCapture(
    Boolean(folder?.isPrivate) || isLockedPrivate
  );
  const captureBlocked = Boolean(folder?.isPrivate) && !capture.isReady;
  const pendingDismiss = useRef(false);
  const dismissed = useRef(false);
  const isFocused = useRef(false);

  const dismissWhenActive = useCallback(() => {
    if (dismissed.current) {
      return;
    }
    if (!isFocused.current || AppState.currentState !== "active") {
      pendingDismiss.current = true;
      return;
    }
    pendingDismiss.current = false;
    dismissed.current = true;
    navigateBack(router);
  }, [router]);

  const filteredBookmarks = useMemo(
    () => filterBookmarkList(bookmarks, listFilter),
    [bookmarks, listFilter]
  );

  const rows = useMemo(() => {
    if (viewMode !== "grid") {
      return filteredBookmarks.map((bookmark) => [bookmark]);
    }
    const next: Bookmark[][] = [];
    for (let index = 0; index < filteredBookmarks.length; index += 2) {
      next.push(filteredBookmarks.slice(index, index + 2));
    }
    return next;
  }, [filteredBookmarks, viewMode]);

  useEffect(() => {
    if (folder?.isPrivate) {
      void reloadBookmarks();
    }
  }, [folder?.isPrivate, isUnlocked, reloadBookmarks]);

  useFocusEffect(
    useCallback(() => {
      isFocused.current = true;
      if (folder?.isPrivate && !isPrivateSpaceUnlocked()) {
        dismissWhenActive();
      }
      return () => {
        isFocused.current = false;
      };
    }, [dismissWhenActive, folder?.isPrivate])
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (
        nextState === "active" &&
        (pendingDismiss.current || folder?.isPrivate) &&
        !isPrivateSpaceUnlocked()
      ) {
        dismissWhenActive();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [dismissWhenActive, folder?.isPrivate]);

  useEffect(() => {
    if (isUnlocked) {
      pendingDismiss.current = false;
      dismissed.current = false;
      return;
    }
    if (folder?.isPrivate) {
      setSelectedBookmark(null);
      setActionsVisible(false);
      setSortVisible(false);
      setRenameVisible(false);
      setDeleteVisible(false);
      dismissWhenActive();
    }
  }, [dismissWhenActive, folder?.isPrivate, isUnlocked]);

  const unlockCurrentFolder = async () => {
    const result = await unlockPrivateSpace();
    if (!result.success) {
      Alert.alert("Private folders", result.message);
    }
  };

  const handleTogglePrivacy = async () => {
    setActionsVisible(false);
    if (!folder) {
      return;
    }

    try {
      if (folder.isPrivate) {
        await setFolderPrivate(folder.id, false);
        await reload();
      } else {
        const unlocked = await unlockPrivateSpace();
        if (!unlocked.success) {
          if (unlocked.message !== "Unlock cancelled.") {
            Alert.alert("Private folders", unlocked.message);
          }
          return;
        }
        await setFolderPrivate(folder.id, true);
        navigateBack(router);
      }
    } catch {
      Alert.alert("Private folders", "Could not update this folder.");
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshMissingPreviews();
      await reloadBookmarks();
    } finally {
      setRefreshing(false);
    }
  };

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
      void openBookmarkDestination(
        folder?.isPrivate ? { ...bookmark, isPrivate: true } : bookmark,
        router
      );
    },
    [folder?.isPrivate, router]
  );

  const rowKeyExtractor = useCallback(
    (row: Bookmark[]) => row[0]?.id ?? "empty-row",
    []
  );

  const renderRow = useCallback(
    ({ item: row, index }: { item: Bookmark[]; index: number }) =>
      viewMode === "grid" ? (
        <View style={[styles.column, styles.gridRow]}>
          {row.map((bookmark) => (
            <View key={bookmark.id} style={styles.gridItem}>
              <BookmarkCard
                bookmark={bookmark}
                variant="grid"
                onPress={openBookmark}
                onLongPress={setSelectedBookmark}
                onMorePress={setSelectedBookmark}
              />
            </View>
          ))}
        </View>
      ) : (
        <BookmarkCard
          bookmark={row[0]}
          variant={viewMode === "cards" ? "cards" : "list"}
          segmentedRadius={
            viewMode === "list"
              ? getSegmentedItemRadius(index, rows.length)
              : undefined
          }
          onPress={openBookmark}
          onLongPress={setSelectedBookmark}
          onMorePress={setSelectedBookmark}
        />
      ),
    [openBookmark, rows.length, viewMode]
  );

  const handleRename = async (
    name: string,
    colorKey: FolderColorKey,
    iconKey: string | null
  ): Promise<string | null> => {
    if (!folder) {
      return null;
    }

    try {
      await renameFolder(folder.id, name);
      await setFolderColor(folder.id, colorKey);
      await setFolderIcon(folder.id, iconKey);
      await reload();
      return null;
    } catch (error) {
      return describeFolderError(error);
    }
  };

  const handleDelete = async (strategy: FolderDeleteStrategy): Promise<void> => {
    if (!folder) {
      return;
    }

    await deleteFolder(folder.id, strategy);
    navigateBack(router);
  };

  return (
    <Screen>
      <TopAppBar
        title={isLockedPrivate ? "Folder" : (folder?.name ?? "Folder")}
        titleVariant="titleLarge"
        onBack={() => navigateBack(router)}
        actions={
          folder &&
          status === "ready" &&
          !isLockedPrivate ? (
            <>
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
              <IconButton
                icon="dots-vertical"
                label="Folder actions"
                onPress={(event) => {
                  setActionsAnchor({
                    x: event.nativeEvent.pageX,
                    y: event.nativeEvent.pageY,
                  });
                  setActionsVisible(true);
                }}
              />
            </>
          ) : undefined
        }
      />

      {folder && status === "ready" && !isLockedPrivate && bookmarks.length > 0 ? (
        <>
          <BookmarkViewSelector
            viewMode={viewMode}
            onChange={handleViewModeChange}
            summary={`${bookmarks.length} saved · ${formatBookmarkSortLabel(sortMode)}`}
          />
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
        </>
      ) : null}

      {captureBlocked && capture.status === "failed" ? (
        <ErrorState
          message="Could not protect this private folder from screenshots or screen recording."
          onRetry={capture.retry}
        />
      ) : status === "loading" || isLockedPrivate || captureBlocked ? (
        <LoadingState
          message={captureBlocked ? "Securing folder…" : "Opening folder…"}
        />
      ) : status === "not_found" || status === "error" ? (
        <ErrorState
          message={
            status === "not_found"
              ? "This folder may have been deleted."
              : (errorMessage ?? "Could not open this folder.")
          }
          onRetry={
            status === "error"
              ? () => {
                  void reload();
                }
              : undefined
          }
        />
      ) : (
        <AnimatedLayoutChange
          transitionKey={`${viewMode}-${sortMode}-${listFilter}`}
          direction={viewDirection}
        >
        <Animated.FlatList
          data={rows}
          keyExtractor={rowKeyExtractor}
          itemLayoutAnimation={itemLayoutAnimation}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void handleRefresh();
              }}
            />
          }
          contentContainerStyle={[
            viewMode === "list"
              ? styles.listContentSegmented
              : styles.listContent,
            { paddingBottom: bottomInset },
          ]}
          ListEmptyComponent={
            bookmarksStatus === "loading" ? (
              <LoadingState compact message="Loading links…" />
            ) : bookmarksStatus === "locked" ? (
              <EmptyState
                icon="lock-outline"
                title="This folder is locked"
                description="Unlock with biometrics or your device PIN to view these links."
                action={{
                  label: "Unlock folder",
                  onPress: () => {
                    void unlockCurrentFolder();
                  },
                }}
              />
            ) : bookmarksStatus === "error" ? (
              <ErrorState
                compact
                message={bookmarksError ?? "Could not load the links in this folder."}
                onRetry={() => {
                  void reloadBookmarks();
                }}
              />
            ) : bookmarks.length > 0 && listFilter !== "all" ? (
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
                    ? "No quick reads under 5 minutes here yet."
                    : "All caught up — nothing unread here."}
                </AppText>
              </View>
            ) : (
              <EmptyState
                icon="link-variant"
                title="No links here yet"
                description="Links you save into this folder will appear here."
              />
            )
          }
          renderItem={renderRow}
        />
        </AnimatedLayoutChange>
      )}

      <FolderActionsDialog
        folder={folder}
        visible={actionsVisible}
        anchor={actionsAnchor}
        onClose={() => setActionsVisible(false)}
        onRename={() => {
          setActionsVisible(false);
          setRenameVisible(true);
        }}
        onDelete={() => {
          setActionsVisible(false);
          setDeleteVisible(true);
        }}
        onTogglePrivacy={() => {
          void handleTogglePrivacy();
        }}
      />

      <FolderNameDialog
        visible={renameVisible}
        title="Rename folder"
        description="Choose a new name for this folder."
        initialValue={folder?.name ?? ""}
        initialColorKey={folder?.colorKey}
        initialIconKey={folder?.iconKey}
        confirmLabel="Save"
        onClose={() => setRenameVisible(false)}
        onSubmit={handleRename}
      />

      <DeleteFolderDialog
        folder={folder}
        visible={deleteVisible}
        allowKeepBookmarks
        onClose={() => setDeleteVisible(false)}
        onConfirm={handleDelete}
      />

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
        isPrivate={Boolean(folder?.isPrivate)}
        onClose={() => setSelectedBookmark(null)}
        onChanged={() => {
          void reloadBookmarks();
          void reload();
        }}
      />
    </Screen>
  );
}
