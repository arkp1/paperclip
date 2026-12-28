import { useRouter } from "expo-router";

import {
  getCachedReaderOpenLinks,
  getSetting,
} from "@/core/preferences/appSettingsRepository";
import { getBookmarkPrivacy } from "@/core/database/privateVaultRepository";
import { isReadableArticleUrl } from "@/features/reader/utils/isReadableArticleUrl";
import { openExternalUrl } from "@/shared/utils/openExternalUrl";

type AppRouter = ReturnType<typeof useRouter>;

type OpenableBookmark = {
  id: string;
  originalUrl: string;
  title?: string | null;
  domain?: string | null;
};

function pushReader(bookmark: OpenableBookmark, router: AppRouter): void {
  const params: {
    bookmarkId: string;
    title?: string;
    domain?: string;
  } = { bookmarkId: bookmark.id };
  if (bookmark.title) {
    params.title = bookmark.title;
  }
  if (bookmark.domain) {
    params.domain = bookmark.domain;
  }
  router.push({
    pathname: "/read/[bookmarkId]",
    params,
  });
}

/**
 * Article-like links open in the distraction-free reader. Social, video, and
 * media links keep opening in their native app/browser.
 *
 * When `reader_open_links` is already cached as `"reader"` (the default),
 * navigates synchronously on frame 0 without awaiting SQLite.
 */
export async function openBookmarkDestination(
  bookmark: OpenableBookmark,
  router: AppRouter
): Promise<void> {
  if (!isReadableArticleUrl(bookmark.originalUrl)) {
    await openExternalUrl(bookmark.originalUrl);
    return;
  }

  const cachedPreference = getCachedReaderOpenLinks();
  if (cachedPreference === "reader") {
    pushReader(bookmark, router);
    return;
  }

  const preference =
    cachedPreference ?? (await getSetting("reader_open_links").catch(() => null));
  const bypassReader = preference === "browser";
  if (bypassReader) {
    const privacy = await getBookmarkPrivacy(bookmark.id).catch(
      () => "unavailable" as const
    );
    if (privacy === "public") {
      await openExternalUrl(bookmark.originalUrl);
      return;
    }
  }

  pushReader(bookmark, router);
}
