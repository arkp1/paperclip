import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { getLibraryRevision } from "@/core/database/libraryRevision";
import { scheduleAfterTransition } from "@/shared/utils/scheduleAfterTransition";
import { subscribeBookmarkChanges } from "@/features/bookmarks/services/bookmarkEvents";
import {
  listHomeContinueCandidates,
  listHomePublicBookmarks,
  listHomePublicHighlights,
  listHomeRediscoverCandidates,
  type HomeBookmarkView,
} from "@/features/home/data/homeRepository";
import type { HomeHighlightItem } from "@/features/home/smartHero";
import { usePagerTabActive } from "@/features/navigation/pagerFocusContext";
import { subscribeReadingProgress } from "@/features/reader/services/readingProgressEvents";

type HomeLibraryState = {
  bookmarks: HomeBookmarkView[];
  continueCandidates: HomeBookmarkView[];
  rediscoverCandidates: HomeBookmarkView[];
  highlights: HomeHighlightItem[];
  status: "loading" | "ready" | "error";
  errorMessage: string | null;
};

export function useHomeLibrary() {
  const [state, setState] = useState<HomeLibraryState>({
    bookmarks: [],
    continueCandidates: [],
    rediscoverCandidates: [],
    highlights: [],
    status: "loading",
    errorMessage: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  const loadedRevisionRef = useRef(-1);

  const load = useCallback(async () => {
    const startRevision = getLibraryRevision();
    let secondaryFailed = false;
    try {
      const [bookmarks, continueCandidates, rediscoverCandidates, highlights] =
        await Promise.all([
          listHomePublicBookmarks(60),
          listHomeContinueCandidates().catch(() => {
            secondaryFailed = true;
            return [] as HomeBookmarkView[];
          }),
          listHomeRediscoverCandidates().catch(() => {
            secondaryFailed = true;
            return [] as HomeBookmarkView[];
          }),
          listHomePublicHighlights().catch(() => {
            secondaryFailed = true;
            return [] as HomeHighlightItem[];
          }),
        ]);
      loadedRevisionRef.current = secondaryFailed ? -1 : startRevision;
      setState({
        bookmarks,
        continueCandidates,
        rediscoverCandidates,
        highlights,
        status: "ready",
        errorMessage: null,
      });
    } catch (error) {
      loadedRevisionRef.current = -1;
      console.warn("Could not load Home library.", error);
      // Clear cached hero highlights/candidates on reload failure so
      // a newly-private item can never remain visible on a capturable screen.
      setState((previous) => ({
        ...previous,
        continueCandidates: [],
        rediscoverCandidates: [],
        highlights: [],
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
          continueCandidates: previous.continueCandidates.map((bookmark) =>
            bookmark.id === bookmarkId
              ? {
                  ...bookmark,
                  readingProgress: progress,
                  readingUpdatedAt: now,
                }
              : bookmark
          ),
          rediscoverCandidates: previous.rediscoverCandidates.map((bookmark) =>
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
      subscribeBookmarkChanges((changedIds) => {
        const privateFolderIds = new Set<string>();
        for (const id of changedIds) {
          if (id.startsWith("folder:")) {
            privateFolderIds.add(id.slice("folder:".length));
          }
        }
        // Immediately revoke cached hero highlights/bookmarks belonging to a
        // folder whose privacy/membership changed before the reload resolves.
        if (privateFolderIds.size > 0) {
          setState((previous) => ({
            ...previous,
            bookmarks: previous.bookmarks.filter(
              (bookmark) =>
                !bookmark.folderId || !privateFolderIds.has(bookmark.folderId)
            ),
            continueCandidates: previous.continueCandidates.filter(
              (bookmark) =>
                !bookmark.folderId || !privateFolderIds.has(bookmark.folderId)
            ),
            rediscoverCandidates: previous.rediscoverCandidates.filter(
              (bookmark) =>
                !bookmark.folderId || !privateFolderIds.has(bookmark.folderId)
            ),
            highlights: [],
          }));
        }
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
