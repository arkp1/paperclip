import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, View } from "react-native";
import Animated, { Easing, LinearTransition } from "react-native-reanimated";

import { appAlert as Alert } from "@/shared/ui/appAlert";
import { appSnackbar } from "@/shared/ui/appSnackbar";
import { useRouter } from "expo-router";

import { useCollectionCounts } from "@/features/bookmarks/hooks/useCollectionCounts";
import { subscribeCreateFolder } from "@/features/folders/createFolderEvents";
import { describeFolderError } from "@/features/folders/errors";
import { DeleteFolderDialog } from "@/features/folders/components/DeleteFolderDialog";
import { FolderActionsDialog } from "@/features/folders/components/FolderActionsDialog";
import { FolderCard } from "@/features/folders/components/FolderCard";
import { FolderNameDialog } from "@/features/folders/components/FolderNameDialog";
import { FolderNameSheet } from "@/features/folders/components/FolderNameSheet";
import { SmartCollectionCard } from "@/features/folders/components/SmartCollectionCard";
import {
  createFolder,
  createPrivateFolder,
  renameFolder as renameFolderRecord,
  setFolderColor,
  setFolderIcon,
  setFolderPrivate,
} from "@/features/folders/data/folderRepository";
import { useFolders } from "@/features/folders/hooks/useFolders";
import {
  unlockPrivateSpace,
  usePrivateSpaceSession,
} from "@/core/security/privateSpaceSession";
import type { Folder, FolderDeleteStrategy } from "@/features/folders/types";
import type { FolderColorKey } from "@/theme";
import { AppText } from "@/shared/ui/AppText";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { useFloatingNavigationInset } from "@/shared/ui/FloatingBottomNavigation";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { LoadingState } from "@/shared/ui/LoadingState";
import { Screen } from "@/shared/ui/Screen";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { LIST_LAYOUT_DURATION } from "@/shared/motion/presets";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/features/folders/FoldersScreen.styles";
import { useTheme } from "@/theme";

export function FoldersScreen() {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const bottomInset = useFloatingNavigationInset();
  const { isUnlocked } = usePrivateSpaceSession();

  const {
    folders,
    status,
    errorMessage,
    refreshing,
    refresh,
    reload,
    remove,
  } = useFolders();
  const {
    allCount,
    uncategorizedCount,
    favoriteCount,
    privateFolderCount,
    reload: reloadCounts,
  } = useCollectionCounts();

  const [createVisible, setCreateVisible] = useState(false);
  const [actionsFolder, setActionsFolder] = useState<Folder | null>(null);
  const [actionsAnchor, setActionsAnchor] = useState<MenuAnchor | null>(null);
  const [renameFolder, setRenameFolder] = useState<Folder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Folder | null>(null);
  const [layoutReady, setLayoutReady] = useState(false);
  const createRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPrivateCountRefresh = useRef(false);
  const renameRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (status === "ready" && !layoutReady) {
      setLayoutReady(true);
    }
  }, [layoutReady, status]);

  const itemLayoutAnimation = useMemo(
    () =>
      layoutReady && !reduceMotion
        ? LinearTransition.duration(LIST_LAYOUT_DURATION).easing(
            Easing.out(Easing.cubic)
          )
        : undefined,
    [layoutReady, reduceMotion]
  );

  useEffect(
    () => subscribeCreateFolder(() => setCreateVisible(true)),
    []
  );

  useEffect(
    () => () => {
      if (createRefreshTimer.current) {
        clearTimeout(createRefreshTimer.current);
      }
      if (renameRefreshTimer.current) {
        clearTimeout(renameRefreshTimer.current);
      }
    },
    []
  );

  const handleCreate = async (
    name: string,
    colorKey: FolderColorKey,
    isPrivate: boolean,
    iconKey: string | null
  ): Promise<string | null> => {
    try {
      if (isPrivate) {
        const unlocked = await unlockPrivateSpace();
        if (!unlocked.success) {
          return unlocked.message;
        }
        await createPrivateFolder({ name, colorKey, iconKey });
      } else {
        await createFolder({ name, colorKey, iconKey });
      }
      // Refresh the list and confirm only after the sheet and IME close.
      pendingPrivateCountRefresh.current =
        pendingPrivateCountRefresh.current || isPrivate;
      if (createRefreshTimer.current) {
        clearTimeout(createRefreshTimer.current);
      }
      createRefreshTimer.current = setTimeout(() => {
        createRefreshTimer.current = null;
        const shouldReloadCounts = pendingPrivateCountRefresh.current;
        pendingPrivateCountRefresh.current = false;
        void reload();
        if (shouldReloadCounts) {
          void reloadCounts();
        }
        haptics.success();
        appSnackbar.show("Folder created");
      }, 360);
      return null;
    } catch (error) {
      return describeFolderError(error);
    }
  };

  const handleRename = async (
    name: string,
    colorKey: FolderColorKey,
    iconKey: string | null
  ): Promise<string | null> => {
    if (!renameFolder) {
      return null;
    }

    try {
      await renameFolderRecord(renameFolder.id, name);
      await setFolderColor(renameFolder.id, colorKey);
      await setFolderIcon(renameFolder.id, iconKey);
      // Update the card only after the dialog and IME have finished closing.
      if (renameRefreshTimer.current) {
        clearTimeout(renameRefreshTimer.current);
      }
      renameRefreshTimer.current = setTimeout(() => {
        renameRefreshTimer.current = null;
        void reload();
      }, 460);
      return null;
    } catch (error) {
      return describeFolderError(error);
    }
  };

  const handleDelete = async (strategy: FolderDeleteStrategy): Promise<void> => {
    if (!deleteTarget) {
      return;
    }
    await remove(deleteTarget.id, strategy);
    haptics.success();
    appSnackbar.show("Folder deleted");
  };

  const handleMakePrivate = async (folder: Folder) => {
    setActionsFolder(null);

    try {
      const unlocked = await unlockPrivateSpace();
      if (!unlocked.success) {
        if (unlocked.message !== "Unlock cancelled.") {
          Alert.alert("Private folders", unlocked.message);
        }
        return;
      }
      await setFolderPrivate(folder.id, true);
      await reload();
      await reloadCounts();
    } catch {
      Alert.alert("Private folders", "Could not move this folder to Private.");
    }
  };

  const openFolder = useCallback(
    (folder: Folder) => {
      router.push({
        pathname: "/folders/[folderId]",
        params: { folderId: folder.id },
      });
    },
    [router]
  );

  const openFolderActions = useCallback(
    (folder: Folder, anchor: MenuAnchor) => {
      setActionsFolder(folder);
      setActionsAnchor(anchor);
    },
    []
  );

  return (
    <Screen>
      <TopAppBar title="Folders" icon="folder-outline" />

      <Animated.FlatList
        data={folders}
        scrollEventThrottle={16}
        keyExtractor={(folder) => folder.id}
        itemLayoutAnimation={itemLayoutAnimation}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={false}
        contentContainerStyle={[styles.listContent, { paddingBottom: bottomInset }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh();
            }}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.smartGrid}>
              <View style={styles.smartGridItem}>
                <SmartCollectionCard
                  icon="bookmark-multiple-outline"
                  title="All bookmarks"
                  subtitle="Every saved link"
                  count={allCount}
                  tone="accent"
                  onPress={() => router.push("/bookmarks/all")}
                />
              </View>
              <View style={styles.smartGridItem}>
                <SmartCollectionCard
                  icon="heart-outline"
                  title="Favorites"
                  subtitle="Pinned links"
                  count={favoriteCount}
                  tone="favorites"
                  onPress={() => router.push("/bookmarks/favourites")}
                />
              </View>
              <View style={styles.smartGridItem}>
                <SmartCollectionCard
                  icon="inbox-outline"
                  title="Uncategorized"
                  subtitle="Needs a folder"
                  count={uncategorizedCount}
                  tone="uncategorized"
                  onPress={() => router.push("/bookmarks/uncategorized")}
                />
              </View>
              <View style={styles.smartGridItem}>
                <SmartCollectionCard
                  icon={isUnlocked ? "lock-open-outline" : "lock-outline"}
                  title="Private"
                  subtitle={
                    privateFolderCount === null
                      ? "Vault protected"
                      : `${privateFolderCount} ${
                          privateFolderCount === 1 ? "folder" : "folders"
                        }`
                  }
                  statusLabel={isUnlocked ? "Unlocked" : "Locked"}
                  tone="private"
                  onPress={() =>
                    router.push({
                      pathname: "/folders/private",
                      params: { unlock: "1" },
                    })
                  }
                />
              </View>
            </View>

            <View style={styles.sectionHeader}>
              <AppText variant="titleLarge">Your folders</AppText>
              <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
                {folders.length} {folders.length === 1 ? "folder" : "folders"}
              </AppText>
            </View>
          </View>
        }
        ListEmptyComponent={
          status === "loading" ? (
            <LoadingState compact message="Loading your folders…" />
          ) : status === "error" ? (
            <ErrorState
              compact
              message={errorMessage ?? "Could not load your folders."}
              onRetry={() => {
                void reload();
              }}
            />
          ) : (
            <EmptyState
              icon="folder-plus-outline"
              title="No folders yet"
              description="Folders keep saved links together. Create one to get started."
              action={{ label: "Create folder", onPress: () => setCreateVisible(true) }}
            />
          )
        }
        renderItem={({ item }) => (
          <FolderCard
            folder={item}
            onPress={openFolder}
            onMore={openFolderActions}
          />
        )}
      />

      <FolderNameSheet
        visible={createVisible}
        onClose={() => setCreateVisible(false)}
        onSubmit={handleCreate}
      />

      <FolderNameDialog
        visible={renameFolder !== null}
        title="Rename folder"
        description="Choose a new name for this folder."
        initialValue={renameFolder?.name ?? ""}
        initialColorKey={renameFolder?.colorKey}
        initialIconKey={renameFolder?.iconKey}
        confirmLabel="Save"
        onClose={() => setRenameFolder(null)}
        onSubmit={handleRename}
      />

      <FolderActionsDialog
        folder={actionsFolder}
        visible={actionsFolder !== null}
        anchor={actionsAnchor}
        onClose={() => setActionsFolder(null)}
        onRename={() => {
          setRenameFolder(actionsFolder);
          setActionsFolder(null);
        }}
        onDelete={() => {
          setDeleteTarget(actionsFolder);
          setActionsFolder(null);
        }}
        onTogglePrivacy={() => {
          if (actionsFolder) {
            void handleMakePrivate(actionsFolder);
          }
        }}
      />

      <DeleteFolderDialog
        folder={deleteTarget}
        visible={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </Screen>
  );
}
