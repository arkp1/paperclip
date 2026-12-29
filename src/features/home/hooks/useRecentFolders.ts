import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { getLibraryRevision } from "@/core/database/libraryRevision";
import { subscribeBookmarkChanges } from "@/features/bookmarks/services/bookmarkEvents";
import { scheduleAfterTransition } from "@/shared/utils/scheduleAfterTransition";
import { getRecentFolders } from "@/features/folders/data/folderRepository";
import type { Folder } from "@/features/folders/types";
import { RECENT_FOLDER_LIMIT } from "@/features/home/constants";
import { usePagerTabActive } from "@/features/navigation/pagerFocusContext";

type RecentFoldersState = {
  folders: Folder[];
  status: "loading" | "ready" | "error";
  errorMessage: string | null;
};

export function useRecentFolders() {
  const [state, setState] = useState<RecentFoldersState>({
    folders: [],
    status: "loading",
    errorMessage: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  const loadedRevisionRef = useRef(-1);
  const loadTokenRef = useRef(0);

  const load = useCallback(async () => {
    const startRevision = getLibraryRevision();
    const loadToken = ++loadTokenRef.current;
    try {
      const folders = await getRecentFolders(RECENT_FOLDER_LIMIT);
      if (loadToken !== loadTokenRef.current) {
        return;
      }
      loadedRevisionRef.current = startRevision;
      setState({ folders, status: "ready", errorMessage: null });
    } catch (error) {
      if (loadToken !== loadTokenRef.current) {
        return;
      }
      loadedRevisionRef.current = -1;
      console.warn("Could not load recent folders.", error);
      setState({
        folders: [],
        status: "error",
        errorMessage: "Could not load your recent folders.",
      });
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

  useEffect(
    () =>
      subscribeBookmarkChanges((changedIds) => {
        const changedFolderIds = new Set<string>();
        for (const id of changedIds) {
          if (id.startsWith("folder:")) {
            changedFolderIds.add(id.slice("folder:".length));
          }
        }
        if (changedFolderIds.size === 0) {
          return;
        }
        // Invalidate any in-flight load and immediately drop moved/updated folders
        // so a newly private folder cover URI is never requested while reloading.
        loadTokenRef.current += 1;
        setState((previous) => ({
          ...previous,
          folders: previous.folders.filter(
            (folder) => !changedFolderIds.has(folder.id)
          ),
        }));
        void load();
      }),
    [load]
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return {
    ...state,
    refreshing,
    refresh,
    reload: load,
  };
}
