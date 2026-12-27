import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, useWindowDimensions, View } from "react-native";
import Animated, { Easing, LinearTransition } from "react-native-reanimated";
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
import { AppText } from "@/shared/ui/AppText";
import { appAlert as Alert } from "@/shared/ui/appAlert";
import { appSnackbar } from "@/shared/ui/appSnackbar";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { useFloatingNavigationInset } from "@/shared/ui/FloatingBottomNavigation";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { LoadingState } from "@/shared/ui/LoadingState";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { Screen } from "@/shared/ui/Screen";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { LIST_LAYOUT_DURATION } from "@/shared/motion/presets";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/features/folders/FoldersScreen.styles";
import { spacing, useTheme, type FolderColorKey } from "@/theme";

export function FoldersScreen() {
  const { theme } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const bottomInset = useFloatingNavigationInset();
  const { isUnlocked } = usePrivateSpaceSession();

  const tileWidth = Math.floor((windowWidth - spacing[4] * 2 - 12) / 2);
  const tileHeight = Math.max(152, Math.min(168, Math.round(tileWidth * 0.94)));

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

  const openAllBookmarks = useCallback(
    () => router.push("/bookmarks/all"),
    [router]
  );
  const openFavorites = useCallback(
    () => router.push("/bookmarks/favourites"),
    [router]
  );
  const openUncategorized = useCallback(
    () => router.push("/bookmarks/uncategorized"),
    [router]
  );
  const openPrivate = useCallback(
    () =>
      router.push({
        pathname: "/folders/private",
        params: { unlock: "1" },
      }),
    [router]
  );

  const folderRowKeyExtractor = useCallback(
    (row: Folder[]) => row[0]?.id ?? "folder-row",
    []
  );

  const renderFolderRow = useCallback(
    ({ item: row }: { item: Folder[] }) => (
      <View style={[{ flexDirection: "row" }, styles.gridRow]}>
        {row.map((folder) => (
          <View key={folder.id} style={styles.gridCell}>
            <FolderCard
              folder={folder}
              onPress={openFolder}
              onMore={openFolderActions}
            />
          </View>
        ))}
        {row.length === 1 ? <View style={styles.gridSpacer} /> : null}
      </View>
    ),
    [openFolder, openFolderActions]
  );

  // Build 2-column rows cleanly so odd folder counts stay balanced.
  const folderRows = useMemo(() => {
    const rows: Folder[][] = [];
    for (let index = 0; index < folders.length; index += 2) {
      rows.push(folders.slice(index, index + 2));
    }
    return rows;
  }, [folders]);

  return (
    <Screen>
      {/* Expressive Header */}
      <View style={styles.titleBar}>
        <View style={styles.titleRow}>
          <AppText
            variant="headlineMedium"
            accessibilityRole="header"
            style={styles.screenTitle}
          >
            Folders
          </AppText>
          <View
            style={[
              styles.countPill,
              { backgroundColor: theme.colors.surfaceContainer },
            ]}
          >
            <AppText
              variant="labelMedium"
              color={theme.colors.onSurfaceVariant}
              style={styles.countPillText}
            >
              {folders.length}
            </AppText>
          </View>
        </View>

        <ExpressivePressable
          accessibilityRole="button"
          accessibilityLabel="New folder"
          onPress={() => {
            haptics.light();
            setCreateVisible(true);
          }}
          rippleVariant="circular"
          onContainerColor={theme.colors.onAccentContainer}
          style={[
            styles.newButton,
            { backgroundColor: theme.colors.accentContainer },
          ]}
        >
          <MaterialCommunityIcons
            name="plus"
            size={16}
            color={theme.colors.onAccentContainer}
          />
          <AppText
            variant="labelLarge"
            color={theme.colors.onAccentContainer}
            style={styles.newButtonLabel}
          >
            New
          </AppText>
        </ExpressivePressable>
      </View>

      <Animated.FlatList
        data={folderRows}
        scrollEventThrottle={16}
        keyExtractor={folderRowKeyExtractor}
        itemLayoutAnimation={itemLayoutAnimation}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={false}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: bottomInset },
        ]}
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
            {/* 2×2 Full-Tile M3 Expressive Shape-Coded Shortcuts */}
            <View style={styles.shortcutsGrid}>
              <View style={styles.shortcutsRow}>
                <SmartCollectionCard
                  icon="bookmark-multiple-outline"
                  title="All bookmarks"
                  count={allCount}
                  tone="accent"
                  width={tileWidth}
                  height={tileHeight}
                  onPress={openAllBookmarks}
                />
                <SmartCollectionCard
                  icon="heart-outline"
                  title="Favorites"
                  count={favoriteCount}
                  tone="favorites"
                  width={tileWidth}
                  height={tileHeight}
                  onPress={openFavorites}
                />
              </View>
              <View style={styles.shortcutsRow}>
                <SmartCollectionCard
                  icon="inbox-outline"
                  title="Uncategorized"
                  count={uncategorizedCount}
                  tone="uncategorized"
                  width={tileWidth}
                  height={tileHeight}
                  onPress={openUncategorized}
                />
                <SmartCollectionCard
                  icon={isUnlocked ? "lock-open-outline" : "lock-outline"}
                  title="Private"
                  statusLabel={isUnlocked ? "Unlocked" : "Locked"}
                  tone="private"
                  width={tileWidth}
                  height={tileHeight}
                  onPress={openPrivate}
                />
              </View>
            </View>

            <View style={styles.sectionHeader}>
              <AppText variant="titleMedium" style={styles.sectionTitle}>
                Your folders
              </AppText>
              <AppText
                variant="bodySmall"
                color={theme.colors.onSurfaceVariant}
                style={styles.sectionCount}
              >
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
              action={{
                label: "Create folder",
                onPress: () => setCreateVisible(true),
              }}
            />
          )
        }
        renderItem={renderFolderRow}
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
