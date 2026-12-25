import { Directory, File, Paths } from "expo-file-system";

import {
  getPrivateVault,
  hasPrivateVaultDatabase,
  isPrivateVaultOpen,
} from "@/core/database/privateVault";
import { isSafeRemoteHttpUrl } from "@/shared/utils/safeRemoteUrl";
import { fetchSafeRemote } from "@/shared/utils/safeFetch";
import { readBoundedArrayBuffer } from "@/shared/utils/boundedResponse";

const PREVIEW_DIRECTORY_SEGMENTS = ["paperclip", "previews", "public"] as const;
const PREVIEW_DIRECTORY_PATH = PREVIEW_DIRECTORY_SEGMENTS.join("/");
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_IMAGE_BYTES = 5_000_000;
const RESOLVED_URI_CACHE_LIMIT = 256;
const resolvedUriCache = new Map<string, string>();

function rememberResolvedUri(path: string, uri: string): string {
  if (resolvedUriCache.size >= RESOLVED_URI_CACHE_LIMIT) {
    const oldest = resolvedUriCache.keys().next().value;
    if (oldest) {
      resolvedUriCache.delete(oldest);
    }
  }
  resolvedUriCache.set(path, uri);
  return uri;
}

const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
};

function detectImageExtension(bytes: ArrayBuffer): string | null {
  const view = new Uint8Array(bytes.slice(0, 16));
  if (view.length >= 3 && view[0] === 0xff && view[1] === 0xd8 && view[2] === 0xff) {
    return "jpg";
  }
  if (
    view.length >= 8 &&
    view[0] === 0x89 &&
    view[1] === 0x50 &&
    view[2] === 0x4e &&
    view[3] === 0x47
  ) {
    return "png";
  }
  if (
    view.length >= 6 &&
    view[0] === 0x47 &&
    view[1] === 0x49 &&
    view[2] === 0x46
  ) {
    return "gif";
  }
  if (
    view.length >= 12 &&
    view[0] === 0x52 &&
    view[1] === 0x49 &&
    view[2] === 0x46 &&
    view[3] === 0x46 &&
    view[8] === 0x57 &&
    view[9] === 0x45 &&
    view[10] === 0x42 &&
    view[11] === 0x50
  ) {
    return "webp";
  }
  if (
    view.length >= 12 &&
    view[4] === 0x66 &&
    view[5] === 0x74 &&
    view[6] === 0x79 &&
    view[7] === 0x70 &&
    ((view[8] === 0x61 && view[9] === 0x76 && view[10] === 0x69 && view[11] === 0x66) ||
      (view[8] === 0x61 && view[9] === 0x76 && view[10] === 0x69 && view[11] === 0x73))
  ) {
    return "avif";
  }
  return null;
}

function getPreviewDirectory(): Directory {
  const directory = new Directory(Paths.document, ...PREVIEW_DIRECTORY_SEGMENTS);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

/** Resolves a stored relative preview path to a displayable file URI. */
export function resolvePreviewImageUri(relativePath: string): string | null {
  const path = relativePath.trim();
  if (!path) {
    return null;
  }
  const cached = resolvedUriCache.get(path);
  if (cached) {
    return cached;
  }
  if (path.startsWith("data:")) {
    return path;
  }
  if (isSafeRemoteHttpUrl(path)) {
    return rememberResolvedUri(path, path);
  }

  try {
    if (path.startsWith("file://") || path.startsWith("content://")) {
      return rememberResolvedUri(path, path);
    }
    if (path.startsWith("/")) {
      const absolute = new File(path);
      return absolute.exists
        ? rememberResolvedUri(path, absolute.uri)
        : null;
    }

    const segments = path
      .replace(/\\/g, "/")
      .split("/")
      .filter((segment) => segment.length > 0);
    if (segments.length === 0) {
      return null;
    }
    const file = new File(Paths.document, ...segments);
    return file.exists ? rememberResolvedUri(path, file.uri) : null;
  } catch {
    return null;
  }
}

export type DownloadedPreviewImage = {
  bytes: ArrayBuffer;
  extension: string;
};

async function fetchPreviewResponse(
  imageUrl: string,
  signal: AbortSignal
): Promise<Response> {
  if (!isSafeRemoteHttpUrl(imageUrl)) {
    throw new Error("Unsupported preview image URL.");
  }
  const { response } = await fetchSafeRemote(imageUrl, {
    signal,
    headers: { Accept: "image/*" },
  });
  return response;
}

/**
 * Downloads and validates preview bytes without writing to app storage. Callers
 * can perform the filesystem write under the privacy lock after re-checking
 * bookmark ownership.
 */
export async function downloadPreviewImage(
  imageUrl: string
): Promise<DownloadedPreviewImage> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchPreviewResponse(imageUrl, controller.signal);

    if (!response.ok) {
      throw new Error(`Preview image request failed with ${response.status}.`);
    }

    const contentType = (response.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();

    const bytes = await readBoundedArrayBuffer(response, MAX_IMAGE_BYTES);
    const extension =
      EXTENSION_BY_CONTENT_TYPE[contentType] ?? detectImageExtension(bytes);

    if (!contentType.startsWith("image/") && !extension) {
      throw new Error("Preview asset is not an image.");
    }

    return {
      bytes,
      extension: extension ?? "img",
    };
  } finally {
    clearTimeout(timeout);
  }
}

/** Writes downloaded preview bytes to a unique app-managed file. */
export async function writePreviewImageBytes(
  bookmarkId: string,
  image: DownloadedPreviewImage
): Promise<string> {
  const directory = getPreviewDirectory();
  const filename = `${bookmarkId}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${image.extension}`;
  const file = new File(directory, filename);
  file.create({ intermediates: true });
  await file.write(new Uint8Array(image.bytes));
  return `${PREVIEW_DIRECTORY_PATH}/${filename}`;
}

/**
 * Downloads a preview image into app-managed storage and returns its relative
 * path. The caller persists that path in SQLite.
 */
export async function cachePreviewImage(
  bookmarkId: string,
  imageUrl: string
): Promise<string> {
  const downloaded = await downloadPreviewImage(imageUrl);
  return writePreviewImageBytes(bookmarkId, downloaded);
}

const ARTICLE_IMAGE_EXTENSIONS = ["jpg", "png", "webp", "gif", "avif", "img"];
const articleImagePromises = new Map<string, Promise<string | null>>();

function articleImageHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Downloads an article image once and stores it under a deterministic name so
 * duplicate references across articles reuse the same persistent file.
 */
export async function cacheArticleImage(
  imageUrl: string
): Promise<string | null> {
  const inFlight = articleImagePromises.get(imageUrl);
  if (inFlight) {
    return inFlight;
  }
  const operation = (async () => {
    if (!isSafeRemoteHttpUrl(imageUrl)) {
      return null;
    }
    const prefix = `article-${articleImageHash(imageUrl)}`;
    const directory = getPreviewDirectory();
    for (const extension of ARTICLE_IMAGE_EXTENSIONS) {
      const existing = new File(directory, `${prefix}.${extension}`);
      if (existing.exists) {
        return `${PREVIEW_DIRECTORY_PATH}/${prefix}.${extension}`;
      }
    }
    const downloaded = await downloadPreviewImage(imageUrl);
    const filename = `${prefix}.${downloaded.extension}`;
    const file = new File(directory, filename);
    file.create({ intermediates: true });
    await file.write(new Uint8Array(downloaded.bytes));
    return `${PREVIEW_DIRECTORY_PATH}/${filename}`;
  })()
    .catch(() => null)
    .finally(() => {
      articleImagePromises.delete(imageUrl);
    });
  articleImagePromises.set(imageUrl, operation);
  return operation;
}

export function tryDeletePreviewImage(relativePath: string | null): boolean {
  if (!relativePath) {
    return true;
  }

  resolvedUriCache.delete(relativePath);
  try {
    const file = new File(Paths.document, relativePath);
    if (file.exists) {
      file.delete();
    }
    return true;
  } catch (error) {
    console.warn("Could not remove a preview image.", error);
    return false;
  }
}

export function deletePreviewImage(relativePath: string | null): void {
  tryDeletePreviewImage(relativePath);
}

const ARTICLE_IMAGE_FILENAME_PATTERN = /^article-[a-z0-9]+\.[a-z0-9]+$/i;
const ARTICLE_IMAGE_REF_PATTERN = /article-[a-z0-9]+\.[a-z0-9]+/gi;

let activeArticleImagePublications = 0;

/**
 * Protects downloaded article image files from garbage collection until their
 * `localSrc` references have been committed to SQLite or abandoned.
 */
export function beginArticleImagePublication(): () => void {
  activeArticleImagePublications += 1;
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    activeArticleImagePublications = Math.max(
      0,
      activeArticleImagePublications - 1
    );
  };
}

type ArticleImageRefReader = {
  getAllAsync<T>(sql: string): Promise<T[]>;
};

function collectArticleImageRefsFromString(value: string, target: Set<string>): void {
  const matches = value.match(ARTICLE_IMAGE_REF_PATTERN);
  if (!matches) {
    return;
  }
  for (const match of matches) {
    target.add(match.toLowerCase());
  }
}

function collectArticleImageRefsFromValue(value: unknown, target: Set<string>): void {
  if (typeof value === "string") {
    collectArticleImageRefsFromString(value, target);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectArticleImageRefsFromValue(item, target);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      collectArticleImageRefsFromValue(entry, target);
    }
  }
}

/**
 * Extracts referenced `article-<hash>.<ext>` filenames from serialized
 * `article_contents.blocks` JSON, falling back to a raw scan if malformed.
 */
export function collectArticleImageReferences(
  rawBlocks: string,
  target: Set<string> = new Set()
): Set<string> {
  if (!rawBlocks) {
    return target;
  }
  try {
    collectArticleImageRefsFromValue(JSON.parse(rawBlocks), target);
  } catch {
    collectArticleImageRefsFromString(rawBlocks, target);
  }
  return target;
}

/**
 * Removes cached `article-<hash>.<ext>` files from the public preview directory
 * that are not present in `referencedPaths`.
 */
export function pruneUnreferencedArticleImages(
  referencedPaths: Iterable<string>
): number {
  if (articleImagePromises.size > 0 || activeArticleImagePublications > 0) {
    return 0;
  }

  const referencedNames = new Set<string>();
  for (const ref of referencedPaths) {
    if (ref) {
      collectArticleImageRefsFromString(ref, referencedNames);
    }
  }

  let removed = 0;
  try {
    const directory = new Directory(Paths.document, ...PREVIEW_DIRECTORY_SEGMENTS);
    if (!directory.exists) {
      return 0;
    }
    for (const entry of directory.list()) {
      if (!(entry instanceof File)) {
        continue;
      }
      if (!ARTICLE_IMAGE_FILENAME_PATTERN.test(entry.name)) {
        continue;
      }
      if (referencedNames.has(entry.name.toLowerCase())) {
        continue;
      }
      try {
        resolvedUriCache.delete(`${PREVIEW_DIRECTORY_PATH}/${entry.name}`);
        entry.delete();
        removed += 1;
      } catch (error) {
        console.warn("Could not remove an unreferenced article image.", error);
      }
    }
  } catch (error) {
    console.warn("Could not prune unreferenced article images.", error);
  }
  return removed;
}

/**
 * Scans `article_contents.blocks` and `bookmarks.preview_image_path` and
 * removes unreferenced `article-<hash>.<ext>` files. Never throws so deletes
 * cannot be aborted by GC or malformed JSON blocks.
 */
export async function cleanupUnreferencedArticleImages(
  database: ArticleImageRefReader
): Promise<number> {
  if (articleImagePromises.size > 0 || activeArticleImagePublications > 0) {
    return 0;
  }

  try {
    const vaultOpen = isPrivateVaultOpen();
    if (!vaultOpen && hasPrivateVaultDatabase()) {
      // Legacy vault rows may still reference public `article-*.<ext>` files.
      // Skip pruning while the vault exists but cannot be read.
      return 0;
    }

    const [articleRows, previewRows] = await Promise.all([
      database.getAllAsync<{ blocks: string | null }>(
        "SELECT blocks FROM article_contents WHERE blocks IS NOT NULL"
      ),
      database.getAllAsync<{ previewImagePath: string | null }>(
        "SELECT preview_image_path AS previewImagePath FROM bookmarks WHERE preview_image_path IS NOT NULL"
      ),
    ]);

    const referenced = new Set<string>();
    for (const row of articleRows) {
      if (row.blocks) {
        collectArticleImageReferences(row.blocks, referenced);
      }
    }
    for (const row of previewRows) {
      if (row.previewImagePath) {
        collectArticleImageRefsFromString(row.previewImagePath, referenced);
      }
    }

    if (vaultOpen) {
      const vault = await getPrivateVault();
      const vaultArticleRows = await vault.getAllAsync<{ blocks: string | null }>(
        "SELECT blocks FROM article_contents WHERE blocks IS NOT NULL"
      );
      for (const row of vaultArticleRows) {
        if (row.blocks) {
          collectArticleImageReferences(row.blocks, referenced);
        }
      }
    }

    return pruneUnreferencedArticleImages(referenced);
  } catch (error) {
    console.warn("Could not collect article image references for cleanup.", error);
    return 0;
  }
}
