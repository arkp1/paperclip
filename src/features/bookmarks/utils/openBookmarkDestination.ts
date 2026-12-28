import { useRouter } from "expo-router";

import {
  getCachedReaderOpenLinks,
  getSetting,
} from "@/core/preferences/appSettingsRepository";
import { getBookmarkPrivacy } from "@/core/database/privateVaultRepository";
import {
  normalizeOpenMode,
  resolveOpenTarget,
} from "@/shared/utils/linkClassifier";
import { openExternalUrl } from "@/shared/utils/openExternalUrl";

type AppRouter = ReturnType<typeof useRouter>;

export type OpenableBookmark = {
  id: string;
  originalUrl: string;
  canonicalUrl?: string | null;
  title?: string | null;
  domain?: string | null;
  wordCount?: number | null;
  previewStatus?: string | null;
  isPrivate?: boolean | null;
};

export function openBookmarkInReader(
  bookmark: OpenableBookmark,
  router: AppRouter
): void {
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
 * Explicitly opens a public bookmark in the external browser/app.
 * Private bookmarks are strictly routed to the protected in-app Reader.
 */
export async function openBookmarkInBrowser(
  bookmark: OpenableBookmark,
  router: AppRouter
): Promise<void> {
  if (bookmark.isPrivate === true) {
    openBookmarkInReader(bookmark, router);
    return;
  }
  const privacy = await getBookmarkPrivacy(bookmark.id).catch(
    () => "unavailable" as const
  );
  if (privacy !== "public") {
    openBookmarkInReader(bookmark, router);
    return;
  }
  await openExternalUrl(bookmark.originalUrl);
}

/**
 * Routes a bookmark tap according to privacy rules and the user's
 * `Smart` / `Reader` / `Browser` opening preference.
 *
 * When the cached preference resolves immediately to `"reader"`, navigates
 * synchronously on frame 0 without awaiting SQLite.
 */
export async function openBookmarkDestination(
  bookmark: OpenableBookmark,
  router: AppRouter
): Promise<void> {
  if (bookmark.isPrivate === true) {
    openBookmarkInReader(bookmark, router);
    return;
  }

  const cachedPreference = getCachedReaderOpenLinks();
  if (
    cachedPreference != null &&
    resolveOpenTarget(bookmark, cachedPreference) === "reader"
  ) {
    openBookmarkInReader(bookmark, router);
    return;
  }

  const preference =
    cachedPreference ??
    normalizeOpenMode(await getSetting("reader_open_links").catch(() => null));

  if (resolveOpenTarget(bookmark, preference) === "browser") {
    await openBookmarkInBrowser(bookmark, router);
    return;
  }

  openBookmarkInReader(bookmark, router);
}
