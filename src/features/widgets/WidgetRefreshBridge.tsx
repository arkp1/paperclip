import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { subscribeBookmarkChanges } from "@/features/bookmarks/services/bookmarkEvents";
import { sweepMissingPreviews } from "@/features/bookmarks/services/previewService";

/**
 * Mirrors saved-library changes to the home-screen widgets when Paperclip
 * leaves the foreground, and triggers a deduplicated preview hydration sweep
 * when MainActivity opens or returns to the foreground.
 */
export function WidgetRefreshBridge() {
  const dirty = useRef(false);

  useEffect(() => {
    void sweepMissingPreviews();

    const markDirty = () => {
      dirty.current = true;
    };
    const unsubscribe = subscribeBookmarkChanges(markDirty);
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void sweepMissingPreviews();
        return;
      }
      if (!dirty.current) {
        return;
      }
      dirty.current = false;
      void import("@/features/widgets/widgetUpdater")
        .then((module) => module.refreshPaperclipWidgets())
        .catch(() => undefined);
    });

    return () => {
      unsubscribe();
      appState.remove();
    };
  }, []);

  return null;
}
