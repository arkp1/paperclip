import { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { getPublicBookmarkById } from "@/features/bookmarks/data/bookmarkRepository";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import { LoadingState } from "@/shared/ui/LoadingState";
import { Screen } from "@/shared/ui/Screen";

/**
 * Widget deep-link entry point (`paperclip://open/<bookmarkId>`).
 * Strictly queries public bookmarks only and routes using the user's
 * Smart / Reader / Browser opening preference.
 */
export default function OpenBookmarkRoute() {
  const router = useRouter();
  const { bookmarkId } = useLocalSearchParams<{ bookmarkId: string }>();

  useEffect(() => {
    let cancelled = false;

    if (!bookmarkId || Array.isArray(bookmarkId)) {
      router.replace("/");
      return undefined;
    }

    void getPublicBookmarkById(bookmarkId)
      .then(async (bookmark) => {
        if (cancelled) {
          return;
        }
        if (!bookmark) {
          router.replace("/");
          return;
        }
        // Replace this transient route on both Reader and Browser paths
        // (including handled external-open failures) so returning to Paperclip
        // never leaves the user stranded on "Opening link…".
        let navigated = false;
        await openBookmarkDestination(bookmark, {
          ...router,
          push: (href) => {
            navigated = true;
            router.replace(href);
          },
          replace: (href) => {
            navigated = true;
            router.replace(href);
          },
        });
        if (!cancelled && !navigated) {
          router.replace("/");
        }
      })
      .catch(() => {
        if (!cancelled) {
          router.replace("/");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bookmarkId, router]);

  return (
    <Screen>
      <LoadingState message="Opening link…" />
    </Screen>
  );
}
