import {
  createBookmark,
  findBookmarkByUrl,
} from "@/features/bookmarks/data/bookmarkRepository";
import { emitBookmarkChanged } from "@/features/bookmarks/services/bookmarkEvents";
import { refreshBookmarkPreview } from "@/features/bookmarks/services/previewService";
import { cacheArticleInBackground } from "@/features/reader/services/articleService";
import { validateHttpUrl } from "@/shared/utils/url";

export type QuickSaveResult =
  | {
      status: "saved";
      bookmarkId: string;
      title: string;
      domain: string;
      folderId: string | null;
      note: string | null;
    }
  | {
      status: "duplicate";
      bookmarkId: string;
      title: string;
      domain: string;
      folderId: string | null;
      note: string | null;
    }
  | { status: "invalid" }
  | { status: "error" };

/**
 * Saves a shared link immediately without opening the form. Metadata and the
 * preview are refreshed in the background after the row exists.
 */
const inFlightSaves = new Map<string, Promise<QuickSaveResult>>();

export function quickSaveLink(rawUrl: string): Promise<QuickSaveResult> {
  const key = rawUrl.trim();
  const existing = inFlightSaves.get(key);
  if (existing) {
    return existing;
  }
  const operation = performQuickSave(rawUrl).finally(() => {
    inFlightSaves.delete(key);
  });
  inFlightSaves.set(key, operation);
  return operation;
}

async function performQuickSave(rawUrl: string): Promise<QuickSaveResult> {
  const validation = validateHttpUrl(rawUrl);
  if (!validation.valid) {
    return { status: "invalid" };
  }

  try {
    const existing = await findBookmarkByUrl(validation.url);
    if (existing) {
      return {
        status: "duplicate",
        bookmarkId: existing.id,
        title: existing.title || validation.domain,
        domain: existing.domain || validation.domain,
        folderId: existing.folderId,
        note: existing.note,
      };
    }

    const saved = await createBookmark({
      originalUrl: validation.url,
      canonicalUrl: null,
      title: validation.domain,
      titleIsUserEdited: false,
      description: null,
      note: null,
      folderId: null,
      sourceName: validation.domain,
      domain: validation.domain,
      previewStatus: "pending",
    });

    void refreshBookmarkPreview(saved.id).catch(() => {
      // The link is saved even if enrichment fails.
    });
    void cacheArticleInBackground(saved.id);
    emitBookmarkChanged(saved.id);

    return {
      status: "saved",
      bookmarkId: saved.id,
      title: saved.title || validation.domain,
      domain: saved.domain || validation.domain,
      folderId: saved.folderId,
      note: saved.note,
    };
  } catch (error) {
    console.warn("Could not quick-save the shared link.", error);
    return { status: "error" };
  }
}
