import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { getLibraryRevision } from "@/core/database/libraryRevision";
import { scheduleAfterTransition } from "@/shared/utils/scheduleAfterTransition";
import {
  createFolder,
  deleteFolder,
  getAllFolders,
  renameFolder,
  setFolderColor,
} from "@/features/folders/data/folderRepository";
import type { Folder, FolderDeleteStrategy } from "@/features/folders/types";
import { usePagerTabActive } from "@/features/navigation/pagerFocusContext";
import type { FolderColorKey } from "@/theme";

type FoldersState = {
  folders: Folder[];
  status: "loading" | "ready" | "error";
  errorMessage: string | null;
};

export function useFolders() {
  const [state, setState] = useState<FoldersState>({
    folders: [],
    status: "loading",
    errorMessage: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  const loadedRevisionRef = useRef(-1);

  const load = useCallback(async () => {
    const startRevision = getLibraryRevision();
    try {
      const folders = await getAllFolders();
      loadedRevisionRef.current = startRevision;
      setState({ folders, status: "ready", errorMessage: null });
    } catch (error) {
      loadedRevisionRef.current = -1;
      console.warn("Could not load folders.", error);
      setState((previous) => ({
        folders: previous.folders,
        status: "error",
        errorMessage: "Could not load your folders.",
      }));
    }
  }, []);

  const scheduleLoadIfStale = useCallback(() => {
    if (loadedRevisionRef.current === getLibraryRevision()) {
      return undefined;
    }
    const task = scheduleAfterTransition(() => {
      if (loadedRevisionRef.current !== getLibraryRevision()) {
        void load();
      }
    }, 240);
    return () => task.cancel();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      if (loadedRevisionRef.current === -1) {
        void load();
        return undefined;
      }
      return scheduleLoadIfStale();
    }, [load, scheduleLoadIfStale])
  );

  const tabActive = usePagerTabActive();
  const wasTabActiveRef = useRef(tabActive);
  useEffect(() => {
    let cancel: (() => void) | undefined;
    if (tabActive && !wasTabActiveRef.current) {
      cancel = scheduleLoadIfStale();
    }
    wasTabActiveRef.current = tabActive;
    return cancel;
  }, [scheduleLoadIfStale, tabActive]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const create = useCallback(
    async (name: string, colorKey?: FolderColorKey): Promise<Folder> => {
      const folder = await createFolder({ name, colorKey });
      await load();
      return folder;
    },
    [load]
  );

  const rename = useCallback(
    async (
      id: string,
      name: string,
      colorKey?: FolderColorKey
    ): Promise<void> => {
      await renameFolder(id, name);
      if (colorKey) {
        await setFolderColor(id, colorKey);
      }
      await load();
    },
    [load]
  );

  const remove = useCallback(
    async (id: string, strategy: FolderDeleteStrategy): Promise<void> => {
      await deleteFolder(id, strategy);
      await load();
    },
    [load]
  );

  return {
    ...state,
    refreshing,
    refresh,
    reload: load,
    create,
    rename,
    remove,
  };
}
