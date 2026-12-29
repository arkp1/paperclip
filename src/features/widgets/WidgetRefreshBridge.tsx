import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";

import { subscribeLibraryRevision } from "@/core/database/libraryRevision";
import { subscribeBookmarkChanges } from "@/features/bookmarks/services/bookmarkEvents";
import { sweepMissingPreviews } from "@/features/bookmarks/services/previewService";
import type { WidgetThemePrefs } from "@/features/widgets/widgetModel";
import { useTheme } from "@/theme";

const LIVE_DEBOUNCE_MS = 480;

/**
 * Keeps all 3 home-screen widgets live-synced with:
 * - every local library mutation (create, edit, move, favorite, delete,
 *   reading progress, folder privacy changes, vault transfers, backup imports)
 * - active theme mode, accent color, and AMOLED preference changes
 * - foreground/background lifecycle transitions
 */
export function WidgetRefreshBridge() {
  const { mode, accent, amoled, isDark } = useTheme();
  const dirty = useRef(false);
  const pendingThemeOverrideRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedThemeKeyRef = useRef<string | null>(null);
  const themePrefsRef = useRef<WidgetThemePrefs>({ mode, accent, amoled });
  themePrefsRef.current = { mode, accent, amoled };

  const triggerRefresh = useCallback((useThemeOverride = false) => {
    const shouldOverride = useThemeOverride || pendingThemeOverrideRef.current;
    dirty.current = false;
    pendingThemeOverrideRef.current = false;
    const override = shouldOverride ? themePrefsRef.current : undefined;
    void import("@/features/widgets/widgetUpdater")
      .then((module) =>
        module.refreshPaperclipWidgets(
          override ? { themePrefs: override } : undefined
        )
      )
      .catch(() => undefined);
  }, []);

  const scheduleRefresh = useCallback(
    (useThemeOverride = false) => {
      dirty.current = true;
      if (useThemeOverride) {
        pendingThemeOverrideRef.current = true;
      }
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        triggerRefresh(false);
      }, LIVE_DEBOUNCE_MS);
    },
    [triggerRefresh]
  );

  useEffect(() => {
    void sweepMissingPreviews();

    const onChange = () => {
      scheduleRefresh(false);
    };
    const unsubscribeRevision = subscribeLibraryRevision(onChange);
    const unsubscribeBookmarks = subscribeBookmarkChanges(onChange);

    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void sweepMissingPreviews();
        return;
      }
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (dirty.current) {
        triggerRefresh(true);
      }
    });

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      unsubscribeRevision();
      unsubscribeBookmarks();
      appState.remove();
    };
  }, [scheduleRefresh, triggerRefresh]);

  useEffect(() => {
    const key = `${mode}:${accent}:${amoled ? 1 : 0}:${isDark ? "d" : "l"}`;
    if (mountedThemeKeyRef.current === null) {
      mountedThemeKeyRef.current = key;
      // Sync once on cold start so pinned widgets reflect the latest palette & counts.
      scheduleRefresh(true);
      return;
    }
    if (mountedThemeKeyRef.current === key) {
      return;
    }
    mountedThemeKeyRef.current = key;
    scheduleRefresh(true);
  }, [accent, amoled, isDark, mode, scheduleRefresh]);

  return null;
}
