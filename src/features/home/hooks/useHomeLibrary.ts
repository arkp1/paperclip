import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { subscribeBookmarkChanges } from "@/features/bookmarks/services/bookmarkEvents";
import {
  listHomePublicBookmarks,
  listHomePublicHighlights,
  type HomeBookmarkView,
} from "@/features/home/data/homeRepository";
import type { HomeHighlightItem } from "@/features/home/smartHero";
import { usePagerTabActive } from "@/features/navigation/pagerFocusContext";
import { subscribeReadingProgress } from "@/features/reader/services/readingProgressEvents";

type HomeLibraryState = {
  bookmarks: HomeBookmarkView[];
  highlights: HomeHighlightItem[];
  status: "loading" | "ready" | "error";
  errorMessage: string | null;
};

export function useHomeLibrary() {
  const [state, setState] = useState<HomeLibraryState>({
    bookmarks: [],
    highlights: [],
    status: "loading",
    errorMessage: null,
  });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [bookmarks, highlights] = await Promise.all([
        listHomePublicBookmarks(60),
        listHomePublicHighlights().catch(() => [] as HomeHighlightItem[]),
      ]);
      setState({
        bookmarks,
        highlights,
        status: "ready",
        errorMessage: null,
      });
    } catch (error) {
      console.warn("Could not load Home library.", error);
      setState((previous) => ({
        ...previous,
        status: "error",
        errorMessage: "Could not load your recently saved links.",
      }));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const tabActive = usePagerTabActive();
  const wasTabActiveRef = useRef(tabActive);
  useEffect(() => {
    if (tabActive && !wasTabActiveRef.current) {
      void load();
    }
    wasTabActiveRef.current = tabActive;
  }, [load, tabActive]);

  useEffect(
    () =>
      subscribeReadingProgress((bookmarkId, progress) => {
        const now = Date.now();
        setState((previous) => ({
          ...previous,
          bookmarks: previous.bookmarks.map((bookmark) =>
            bookmark.id === bookmarkId
              ? {
                  ...bookmark,
                  readingProgress: progress,
                  readingUpdatedAt: now,
                }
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
