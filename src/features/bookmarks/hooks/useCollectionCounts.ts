import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { getLibraryRevision } from "@/core/database/libraryRevision";
import { scheduleAfterTransition } from "@/shared/utils/scheduleAfterTransition";
import { countPublicBookmarks } from "@/features/bookmarks/data/bookmarkRepository";
import { countPrivateFolders } from "@/features/folders/data/folderRepository";
import { usePagerTabActive } from "@/features/navigation/pagerFocusContext";

type CountsState = {
  allCount: number;
  uncategorizedCount: number;
  favoriteCount: number;
  privateFolderCount: number | null;
  status: "loading" | "ready" | "error";
};

export function useCollectionCounts() {
  const [state, setState] = useState<CountsState>({
    allCount: 0,
    uncategorizedCount: 0,
    favoriteCount: 0,
    privateFolderCount: null,
    status: "loading",
  });

  const loadedRevisionRef = useRef(-1);

  const load = useCallback(async () => {
    const startRevision = getLibraryRevision();
    try {
      const [allCount, uncategorizedCount, favoriteCount, privateFolderCount] =
        await Promise.all([
          countPublicBookmarks("all"),
          countPublicBookmarks("uncategorized"),
          countPublicBookmarks("favorites"),
          countPrivateFolders(),
        ]);
      loadedRevisionRef.current = startRevision;
      setState({
        allCount,
        uncategorizedCount,
        favoriteCount,
        privateFolderCount,
        status: "ready",
      });
    } catch (error) {
      loadedRevisionRef.current = -1;
      console.warn("Could not load bookmark counts.", error);
      setState((previous) => ({ ...previous, status: "error" }));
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

  return { ...state, reload: load };
}
