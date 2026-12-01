import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList } from "react-native";

import { appAlert as Alert } from "@/shared/ui/appAlert";
import { useLocalSearchParams, useRouter } from "expo-router";

import {
  isPrivateSpaceUnlocked,
  unlockPrivateSpace,
  usePrivateSpaceSession,
} from "@/core/security/privateSpaceSession";
import { DeleteFolderDialog } from "@/features/folders/components/DeleteFolderDialog";
import { FolderActionsDialog } from "@/features/folders/components/FolderActionsDialog";
import { FolderCard } from "@/features/folders/components/FolderCard";
import { FolderNameDialog } from "@/features/folders/components/FolderNameDialog";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { navigateBack } from "@/shared/navigation/navigateBack";
import {
  createPrivateFolder,
  deleteFolder,
  getPrivateFolders,
  renameFolder as renameFolderRecord,
  setFolderColor,
  setFolderPrivate,
} from "@/features/folders/data/folderRepository";
import { describeFolderError } from "@/features/folders/errors";
import type { Folder, FolderDeleteStrategy } from "@/features/folders/types";
import type { FolderColorKey } from "@/theme";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { IconButton } from "@/shared/ui/IconButton";
import { LoadingState } from "@/shared/ui/LoadingState";
import { Screen } from "@/shared/ui/Screen";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { styles } from "@/styles/features/folders/PrivateFoldersScreen.styles";

export function PrivateFoldersScreen() {
  const router = useRouter();
  const { unlock } = useLocalSearchParams<{ unlock?: string | string[] }>();
  const shouldPrompt = unlock === "1";
  const { isUnlocked } = usePrivateSpaceSession();
  const [authorized, setAuthorized] = useState(isUnlocked);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const started = useRef(false);
  const [createVisible, setCreateVisible] = useState(false);
  const [actionsFolder, setActionsFolder] = useState<Folder | null>(null);
  const [actionsAnchor, setActionsAnchor] = useState<MenuAnchor | null>(null);
  const [renameFolder, setRenameFolder] = useState<Folder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Folder | null>(null);

  const load = useCallback(async () => {
    try {
      const privateFolders = await getPrivateFolders();
      setFolders(privateFolders);
      setStatus("ready");
      setErrorMessage(null);
    } catch (error) {
      console.warn("Could not load private folders.", error);
      setStatus("error");
      setErrorMessage("Could not open private folders.");
    }
  }, []);

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;

    if (isUnlocked) {
      setAuthorized(true);
      void load();
      return;
    }

    // Never prompt biometrics from a restored/deep-linked route. Only the
    // explicit Private card action carries unlock=1.
    if (!shouldPrompt) {
      navigateBack(router);
      return;
    }

    void unlockPrivateSpace().then((result) => {
      if (!result.success) {
        if (result.message !== "Unlock cancelled.") {
          Alert.alert("Private folders", result.message);
        }
        navigateBack(router);
        return;
      }
      setAuthorized(true);
      void load();
    });
  }, [isUnlocked, load, router, shouldPrompt]);

  useEffect(() => {
    if (authorized && !isPrivateSpaceUnlocked()) {
      navigateBack(router);
    }
  }, [authorized, isUnlocked, router]);

  const handleCreate = async (
    name: string,
    colorKey: FolderColorKey
  ): Promise<string | null> => {
    try {
      await createPrivateFolder({ name, colorKey });
      await load();
      return null;
    } catch (error) {
      return describeFolderError(error);
    }
  };

  const handleRename = async (
    name: string,
    colorKey: FolderColorKey
  ): Promise<string | null> => {
    if (!renameFolder) {
      return null;
    }
    try {
      await renameFolderRecord(renameFolder.id, name);
      await setFolderColor(renameFolder.id, colorKey);
      await load();
      return null;
    } catch (error) {
      return describeFolderError(error);
    }
  };

  const handleDelete = async (strategy: FolderDeleteStrategy): Promise<void> => {
    if (!deleteTarget) {
      return;
    }
    await deleteFolder(deleteTarget.id, strategy);
    setDeleteTarget(null);
    await load();
  };

  const openFolder = (folder: Folder) => {
    router.push({
      pathname: "/folders/[folderId]",
      params: { folderId: folder.id },
    });
  };

  return (
    <Screen>
      <TopAppBar
        title="Private"
        icon="lock-outline"
        onBack={() => navigateBack(router)}
        actions={
          <IconButton
            icon="plus"
            label="Create private folder"
            onPress={() => setCreateVisible(true)}
          />
        }
      />

      <FlatList
        data={folders}
        keyExtractor={(folder) => folder.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          status === "loading" ? (
            <LoadingState compact message="Opening private folders…" />
          ) : status === "error" ? (
            <ErrorState
              compact
              message={errorMessage ?? "Could not open private folders."}
              onRetry={() => {
                void load();
              }}
            />
          ) : (
            <EmptyState
              icon="folder-lock-outline"
              title="No private folders"
              description="Create one here or mark an existing folder as private from its menu."
              action={{
                label: "Create private folder",
                onPress: () => setCreateVisible(true),
              }}
            />
          )
        }
        renderItem={({ item }) => (
          <FolderCard
            folder={item}
            onPress={openFolder}
            onMore={(folder, anchor) => {
              setActionsFolder(folder);
              setActionsAnchor(anchor);
            }}
          />
        )}
      />

      <FolderNameDialog
        visible={createVisible}
        title="New private folder"
        description="Private folders only appear after device authentication."
        confirmLabel="Create"
        onClose={() => setCreateVisible(false)}
        onSubmit={handleCreate}
      />

      <FolderNameDialog
        visible={renameFolder !== null}
        title="Rename folder"
        description="Choose a new name for this private folder."
        initialValue={renameFolder?.name ?? ""}
        initialColorKey={renameFolder?.colorKey}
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
          const folder = actionsFolder;
          setActionsFolder(null);
          if (!folder) {
            return;
          }
          void setFolderPrivate(folder.id, false)
            .then(load)
            .catch((error: unknown) => {
              console.warn("Could not make the private folder public.", error);
              Alert.alert(
                "Private folders",
                __DEV__ && error instanceof Error
                  ? `Could not make this folder public.\n\n${error.message}`
                  : "Could not make this folder public."
              );
            });
        }}
      />

      <DeleteFolderDialog
        folder={deleteTarget}
        visible={deleteTarget !== null}
        allowKeepBookmarks
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </Screen>
  );
}
