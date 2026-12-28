import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { getLibraryRevision } from "@/core/database/libraryRevision";
import { scheduleAfterTransition } from "@/shared/utils/scheduleAfterTransition";
import { listPublicBookmarks } from "@/features/bookmarks/data/bookmarkRepository";
import type { BookmarkView } from "@/features/bookmarks/types";
import { RECENT_BOOKMARKS_LIMIT } from "@/features/home/constants";
import { usePagerTabActive } from "@/features/navigation/pagerFocusContext";
import { subscribeReadingProgress } from "@/features/reader/services/readingProgressEvents";
import { subscribeBookmarkChanges } from "@/features/bookmarks/services/bookmarkEvents";

type RecentBookmarksState = {
  bookmarks: BookmarkView[];
  status: "loading" | "ready" | "error";
  errorMessage: string | null;
};

export function useRecentBookmarks() {
  const [state, setState] = useState<RecentBookmarksState>({
    bookmarks: [],
    status: "loading",
    errorMessage: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  const loadedRevisionRef = useRef(-1);

  const load = useCallback(async () => {
    const startRevision = getLibraryRevision();
    try {
      const bookmarks = await listPublicBookmarks("all", RECENT_BOOKMARKS_LIMIT);
      loadedRevisionRef.current = startRevision;
      setState({ bookmarks, status: "ready", errorMessage: null });
    } catch (error) {
      loadedRevisionRef.current = -1;
      console.warn("Could not load recently saved links.", error);
      setState((previous) => ({
        bookmarks: previous.bookmarks,
        status: "error",
        errorMessage: "Could not load your recently saved links.",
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

  useEffect(
    () =>
      subscribeReadingProgress((bookmarkId, progress) => {
        setState((previous) => ({
          ...previous,
          bookmarks: previous.bookmarks.map((bookmark) =>
            bookmark.id === bookmarkId
              ? { ...bookmark, readingProgress: progress }
              : bookmark
          ),
        }));
      }),
    []
  );

  useEffect(
    () =>
      subscribeBookmarkChanges(() => {
        void load();
      }),
    [load]
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return { ...state, refreshing, refresh, reload: load };
}
