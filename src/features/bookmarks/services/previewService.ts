import { getDatabase } from "@/core/database/database";
import { withPrivacyWriteLock } from "@/core/database/privacyWriteLock";
import {
  getBookmarkPrivacy,
} from "@/core/database/privateVaultRepository";
import { PUBLIC_BOOKMARK_TRANSFER_FILTER } from "@/core/database/vaultTransferState";
import {
  getPublicBookmarkById,
  deleteBookmark,
  markBookmarkPreviewFailed,
  updateBookmarkMetadata,
  updateBookmarkPreviewAsset,
} from "@/features/bookmarks/data/bookmarkRepository";
import type { PreviewStatus } from "@/features/bookmarks/types";
import { emitBookmarkChanged } from "@/features/bookmarks/services/bookmarkEvents";
import { runWithConcurrency } from "@/shared/utils/runWithConcurrency";
import { fetchLinkMetadata } from "@/features/save-link/services/metadataService";
import { loadArticle } from "@/features/reader/services/articleService";
import {
  downloadPreviewImage,
  writePreviewImageBytes,
  deletePreviewImage,
} from "@/core/files/previewFileStore";

const PREVIEW_RETRY_COOLDOWN_MS = 10 * 60 * 1000;
const AUTO_SWEEP_RETRY_COOLDOWN_MS = 60 * 1000;
const AUTO_SWEEP_DEBOUNCE_MS = 20 * 1000;
const PREVIEW_REFRESH_CONCURRENCY = 3;

let activeSweepPromise: Promise<void> | null = null;
let lastSweepAt = 0;

/**
 * Caches the preview image for a freshly saved bookmark. The row already
 * exists, so a failed image download only degrades the preview; it never
 * invalidates the save.
 */
export async function enrichBookmarkPreview(
  bookmarkId: string,
  imageUrl: string | null
): Promise<void> {
  if (!imageUrl) {
    return;
  }

  try {
    const downloaded = await downloadPreviewImage(imageUrl);
    await withPrivacyWriteLock(async () => {
      if ((await getBookmarkPrivacy(bookmarkId)) !== "public") {
        return;
      }
      const previewImagePath = await writePreviewImageBytes(
        bookmarkId,
        downloaded
      );
      if ((await getBookmarkPrivacy(bookmarkId)) !== "public") {
        deletePreviewImage(previewImagePath);
        return;
      }
      await updateBookmarkPreviewAsset(bookmarkId, {
        previewImagePath,
        previewStatus: "success",
        previewFetchedAt: Date.now(),
      }).catch((error: unknown) => {
        deletePreviewImage(previewImagePath);
        throw error;
      });
      emitBookmarkChanged(bookmarkId);
    });
  } catch (error) {
    console.warn("Could not cache the preview image.", error);
    try {
      await withPrivacyWriteLock(async () => {
        if ((await getBookmarkPrivacy(bookmarkId)) !== "public") {
          return;
        }
        await updateBookmarkPreviewAsset(bookmarkId, {
          previewImagePath: null,
          previewStatus: "partial",
          previewFetchedAt: Date.now(),
        }).catch(() => {
          // The bookmark remains saved with its fallback card.
        });
      });
    } catch (fallbackError) {
      console.warn("Could not record the preview fallback.", fallbackError);
    }
  }
}

/**
 * Re-fetches metadata and the preview image for an existing public bookmark.
 */
export async function refreshBookmarkPreview(
  bookmarkId: string,
  options?: { refreshArticle?: boolean }
): Promise<void> {
  const bookmark = await getPublicBookmarkById(bookmarkId);
  if (!bookmark || (await getBookmarkPrivacy(bookmarkId)) !== "public") {
    throw new Error("This bookmark is not public.");
  }

  const metadata = await fetchLinkMetadata(bookmark.originalUrl);
  let downloaded: Awaited<ReturnType<typeof downloadPreviewImage>> | null = null;
  if (metadata.imageUrl) {
    try {
      downloaded = await downloadPreviewImage(metadata.imageUrl);
    } catch (error) {
      console.warn("[preview]", metadata.imageUrl, "image download failed:", error);
    }
  }

  await withPrivacyWriteLock(async () => {
    if ((await getBookmarkPrivacy(bookmarkId)) !== "public") {
      throw new Error("The bookmark moved to the private vault.");
    }
    const current = await getPublicBookmarkById(bookmarkId);
    if (!current) {
      throw new Error("The bookmark is no longer public.");
    }

    let previewImagePath: string | null = null;
    if (downloaded) {
      previewImagePath = await writePreviewImageBytes(bookmarkId, downloaded);
    }

    if ((await getBookmarkPrivacy(bookmarkId)) !== "public") {
      if (previewImagePath) {
        deletePreviewImage(previewImagePath);
      }
      throw new Error("The bookmark moved to the private vault.");
    }

    const effectivePreviewImagePath =
      previewImagePath ?? current.previewImagePath;
    const previewStatus: PreviewStatus = previewImagePath
      ? "success"
      : current.previewImagePath
        ? current.previewStatus
        : metadata.title || metadata.description
          ? "partial"
          : "unavailable";

    await updateBookmarkMetadata(bookmarkId, {
      title: metadata.title,
      description: metadata.description,
      sourceName: metadata.siteName,
      canonicalUrl: metadata.canonicalUrlIsFallback
        ? current.canonicalUrl ?? metadata.canonicalUrl
        : metadata.canonicalUrl,
      previewStatus,
      previewFetchedAt: Date.now(),
      previewImagePath: effectivePreviewImagePath,
    }).catch((error: unknown) => {
      if (previewImagePath) {
        deletePreviewImage(previewImagePath);
      }
      throw error;
    });

    if (
      previewImagePath &&
      current.previewImagePath &&
      current.previewImagePath !== previewImagePath
    ) {
      deletePreviewImage(current.previewImagePath);
    }
    emitBookmarkChanged(bookmarkId);
  });

  // Only re-run the full rich-HTML article extractor when explicitly triggered
  // by the user's "Refresh preview" action so automatic quick-save does not
  // issue a duplicate download alongside `cacheArticleInBackground`.
  if (options?.refreshArticle) {
    await loadArticle(bookmarkId, true).catch(() => undefined);
  }
}

export async function deleteBookmarkWithAssets(bookmarkId: string): Promise<void> {
  await deleteBookmark(bookmarkId);
  emitBookmarkChanged(bookmarkId);
}

/**
 * Refreshes a bounded batch of public bookmarks whose previews are missing or
 * incomplete. Pull-to-refresh uses this so a restored library can repopulate
 * thumbnails without opening each item.
 */
export async function refreshMissingPreviews(limit = 30): Promise<void> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<{ id: string }>(
    `SELECT b.id
     FROM bookmarks b
     LEFT JOIN folders f ON f.id = b.folder_id
     WHERE (f.is_private IS NULL OR f.is_private = 0)
       AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}
       AND (
         b.preview_image_path IS NULL
         OR b.preview_status IN ('pending', 'partial', 'failed')
       )
       AND (
         b.preview_fetched_at IS NULL
         OR b.preview_fetched_at < ?
       )
     ORDER BY b.created_at DESC
     LIMIT ?`,
    Date.now() - PREVIEW_RETRY_COOLDOWN_MS,
    limit
  );

  await runWithConcurrency(
    rows,
    PREVIEW_REFRESH_CONCURRENCY,
    async (row) => {
      await refreshBookmarkPreview(row.id).catch(async (error: unknown) => {
        console.warn("[preview]", row.id, error);
        await markBookmarkPreviewFailed(row.id).catch(() => {
          // Continue with the remaining previews even if the marker fails.
        });
      });
    }
  );
}

/**
 * Lightweight, deduplicated foreground sweep for recent saved bookmarks still
 * missing a title or preview image (e.g., links shared through ShareActivity).
 */
export function sweepMissingPreviews(limit = 15): Promise<void> {
  if (activeSweepPromise) {
    return activeSweepPromise;
  }
  const now = Date.now();
  if (now - lastSweepAt < AUTO_SWEEP_DEBOUNCE_MS) {
    return Promise.resolve();
  }
  lastSweepAt = now;

  activeSweepPromise = (async () => {
    const database = await getDatabase();
    const rows = await database.getAllAsync<{ id: string }>(
      `SELECT b.id
       FROM bookmarks b
       LEFT JOIN folders f ON f.id = b.folder_id
       WHERE (f.is_private IS NULL OR f.is_private = 0)
         AND ${PUBLIC_BOOKMARK_TRANSFER_FILTER}
         AND (
           b.preview_image_path IS NULL
           OR b.preview_status IN ('pending', 'failed')
           OR (b.title_is_user_edited = 0 AND b.domain IS NOT NULL AND lower(trim(b.title)) = lower(trim(b.domain)))
         )
         AND (
           b.preview_fetched_at IS NULL
           OR (
             (b.preview_status IN ('pending', 'failed')
              OR (b.title_is_user_edited = 0 AND b.domain IS NOT NULL AND lower(trim(b.title)) = lower(trim(b.domain))))
             AND b.preview_fetched_at < ?
           )
           OR b.preview_fetched_at < ?
         )
       ORDER BY
         CASE
           WHEN b.title_is_user_edited = 0 AND b.domain IS NOT NULL AND lower(trim(b.title)) = lower(trim(b.domain)) THEN 0
           WHEN b.preview_status = 'pending' THEN 1
           ELSE 2
         END,
         b.created_at DESC
       LIMIT ?`,
      now - AUTO_SWEEP_RETRY_COOLDOWN_MS,
      now - PREVIEW_RETRY_COOLDOWN_MS,
      limit
    );

    if (rows.length === 0) {
      return;
    }

    await runWithConcurrency(
      rows,
      PREVIEW_REFRESH_CONCURRENCY,
      async (row) => {
        await refreshBookmarkPreview(row.id).catch(async (error: unknown) => {
          console.warn("[preview]", row.id, error);
          await markBookmarkPreviewFailed(row.id).catch(() => {
            // Continue with the remaining previews even if the marker fails.
          });
        });
      }
    );
  })()
    .catch((error: unknown) => {
      console.warn("[preview]", "sweep", error);
    })
    .finally(() => {
      activeSweepPromise = null;
    });

  return activeSweepPromise;
}
