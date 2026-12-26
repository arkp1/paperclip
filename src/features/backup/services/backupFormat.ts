export const BACKUP_FORMAT = "paperclip-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_HIGHLIGHTS_VERSION = 2;
export const SUPPORTED_BACKUP_VERSIONS = new Set([
  BACKUP_VERSION,
  BACKUP_HIGHLIGHTS_VERSION,
]);
export const MAX_BACKUP_CHARACTERS = 50_000_000;
export const MAX_IMAGE_BASE64_CHARACTERS = 12_000_000;
export const MAX_TOTAL_IMAGE_BYTES = 25_000_000;
export const WRITE_CHUNK_CHARS = 256 * 1024;
export const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
]);
export const SAFE_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export type BackupImage = {
  bookmarkId: string;
  extension: string;
  base64: string;
};

export type BackupDocument = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION | typeof BACKUP_HIGHLIGHTS_VERSION;
  exportedAt: string;
  scope: "public";
  folders: Record<string, unknown>[];
  bookmarks: Record<string, unknown>[];
  images: BackupImage[];
  /** Optional on v1 backups so older files without highlights still import. */
  annotations?: Record<string, Record<string, unknown>[]>;
};

export function createBackupFileBaseName(now: Date = new Date()): string {
  return `paperclip-backup-${now
    .toISOString()
    .replace(/[:.]/g, "-")
    .slice(0, 19)}`;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Strict standard Base64 validation: length, alphabet, and padding position.
 * A malformed image must reject the whole backup before any library mutation.
 */
export function isValidBase64(value: string): boolean {
  const compact = value.replace(/\s+/g, "");
  if (
    compact.length === 0 ||
    compact.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)
  ) {
    return false;
  }

  const firstPadding = compact.indexOf("=");
  return (
    firstPadding === -1 ||
    firstPadding === compact.length - 1 ||
    firstPadding === compact.length - 2
  );
}

export function isBackupImage(value: unknown): value is BackupImage {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.bookmarkId === "string" &&
    SAFE_ID_PATTERN.test(value.bookmarkId) &&
    typeof value.extension === "string" &&
    IMAGE_EXTENSIONS.has(value.extension.toLowerCase()) &&
    typeof value.base64 === "string" &&
    value.base64.length <= MAX_IMAGE_BASE64_CHARACTERS &&
    isValidBase64(value.base64)
  );
}

function isValidOffsetPair(
  start: unknown,
  end: unknown
): boolean {
  const hasStart = start !== undefined;
  const hasEnd = end !== undefined;
  if (!hasStart && !hasEnd) {
    return true;
  }
  return (
    typeof start === "number" &&
    typeof end === "number" &&
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end > start
  );
}

/**
 * Matches ReaderScreen's `isAnnotation` contract so a backup never writes a
 * highlight array that the Reader would reject in full on open.
 */
export function isValidReaderAnnotation(
  value: unknown
): value is Record<string, unknown> {
  if (!isRecord(value)) {
    return false;
  }
  const color = value.color;
  const validColor =
    color === "yellow" ||
    color === "green" ||
    color === "blue" ||
    color === "pink";
  const validSelectedText =
    value.selectedText === undefined || typeof value.selectedText === "string";
  const validQuote =
    value.quote === undefined || typeof value.quote === "string";
  return (
    typeof value.id === "string" &&
    typeof value.blockKey === "string" &&
    validColor &&
    typeof value.note === "string" &&
    typeof value.createdAt === "number" &&
    Number.isFinite(value.createdAt) &&
    isValidOffsetPair(value.startOffset, value.endOffset) &&
    isValidOffsetPair(value.globalStartOffset, value.globalEndOffset) &&
    validSelectedText &&
    validQuote
  );
}

function validateAnnotations(
  raw: unknown
): Record<string, Record<string, unknown>[]> | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isRecord(raw)) {
    throw new Error("This backup contains invalid records.");
  }

  const annotations: Record<string, Record<string, unknown>[]> = {};
  for (const [bookmarkId, value] of Object.entries(raw)) {
    if (!SAFE_ID_PATTERN.test(bookmarkId) || !Array.isArray(value)) {
      throw new Error("This backup contains invalid records.");
    }
    const entries = value.filter(isValidReaderAnnotation);
    if (entries.length !== value.length) {
      throw new Error("This backup contains invalid records.");
    }
    annotations[bookmarkId] = entries;
  }
  return annotations;
}

export function validateBackup(value: unknown): BackupDocument {
  if (!isRecord(value)) {
    throw new Error("This file is not a Paperclip backup.");
  }
  if (
    value.format !== BACKUP_FORMAT ||
    (value.version !== BACKUP_VERSION &&
      value.version !== BACKUP_HIGHLIGHTS_VERSION)
  ) {
    throw new Error("This backup version is not supported.");
  }
  if (value.scope !== "public") {
    throw new Error("This backup is not a public-library backup.");
  }
  if (!Array.isArray(value.folders) || !Array.isArray(value.bookmarks)) {
    throw new Error("This backup is missing its library data.");
  }

  const folders = value.folders.filter(isRecord);
  const bookmarks = value.bookmarks.filter(isRecord);
  const rawImages = Array.isArray(value.images) ? value.images : [];
  const images = rawImages.filter(isBackupImage);

  if (
    folders.length !== value.folders.length ||
    bookmarks.length !== value.bookmarks.length ||
    images.length !== rawImages.length
  ) {
    throw new Error("This backup contains invalid records.");
  }

  const annotations = validateAnnotations(value.annotations);

  return {
    format: BACKUP_FORMAT,
    version: value.version,
    exportedAt: typeof value.exportedAt === "string" ? value.exportedAt : "",
    scope: "public",
    folders,
    bookmarks,
    images,
    ...(annotations ? { annotations } : {}),
  };
}

/**
 * Yields JSON fragments for a backup document without calling
 * `JSON.stringify(wholeDocument)` once on a multi-megabyte payload.
 */
export function* iterateBackupJsonChunks(
  document: BackupDocument
): Generator<string> {
  yield `{"format":${JSON.stringify(document.format)},"version":${JSON.stringify(
    document.version
  )},"exportedAt":${JSON.stringify(document.exportedAt)},"scope":${JSON.stringify(
    document.scope
  )},"folders":[`;

  for (let i = 0; i < document.folders.length; i += 1) {
    if (i > 0) yield ",";
    yield JSON.stringify(document.folders[i]);
  }

  yield `],"bookmarks":[`;
  for (let i = 0; i < document.bookmarks.length; i += 1) {
    if (i > 0) yield ",";
    yield JSON.stringify(document.bookmarks[i]);
  }

  yield `],"images":[`;
  for (let i = 0; i < document.images.length; i += 1) {
    if (i > 0) yield ",";
    const image = document.images[i];
    if (!image) continue;
    yield `{"bookmarkId":${JSON.stringify(
      image.bookmarkId
    )},"extension":${JSON.stringify(image.extension)},"base64":"`;
    for (
      let offset = 0;
      offset < image.base64.length;
      offset += WRITE_CHUNK_CHARS
    ) {
      yield image.base64.slice(offset, offset + WRITE_CHUNK_CHARS);
    }
    yield `"}`;
  }

  yield "]";

  if (document.annotations && Object.keys(document.annotations).length > 0) {
    yield `,"annotations":{`;
    const entries = Object.entries(document.annotations);
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!entry) continue;
      if (i > 0) yield ",";
      yield `${JSON.stringify(entry[0])}:${JSON.stringify(entry[1])}`;
    }
    yield "}";
  }

  yield "}";
}

/**
 * Slices a string into chunks of at most `maxChars` UTF-16 code units without
 * splitting a surrogate pair across chunk boundaries.
 */
export function* sliceStringSafely(
  text: string,
  maxChars: number = WRITE_CHUNK_CHARS
): Generator<string> {
  if (text.length <= maxChars) {
    if (text.length > 0) {
      yield text;
    }
    return;
  }

  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(text.length, offset + maxChars);
    if (end < text.length) {
      const lastCode = text.charCodeAt(end - 1);
      if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
        end -= 1;
      }
      if (end <= offset) {
        end = Math.min(text.length, offset + 2);
      }
    }
    yield text.slice(offset, end);
    offset = end;
  }
}

/**
 * Pure-JS UTF-8 encoder that handles BMP and surrogate-pair Unicode code
 * points identically in Hermes and Node without relying on TextEncoder globals.
 */
export function encodeUtf8(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    let codePoint = input.charCodeAt(i);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint =
          0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      } else {
        codePoint = 0xfffd;
      }
    } else if (codePoint >= 0xdc00 && codePoint <= 0xdfff) {
      codePoint = 0xfffd;
    }

    if (codePoint <= 0x7f) {
      bytes.push(codePoint);
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint <= 0xffff) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

export function isPickerCancelledError(error: unknown): boolean {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : "";
  if (
    /PICKER_CANCELL?ED|FilePickingCancelled/i.test(code)
  ) {
    return true;
  }

  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /file picker was cancell?ed|file picking was cancell?ed|picker cancell?ed/i.test(
    message
  );
}

export function formatExportError(error: unknown): string {
  const raw =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const message = raw.trim();
  if (!message) {
    return "Could not create the backup file.";
  }

  const lower = message.toLowerCase();
  if (
    lower.includes("enospc") ||
    lower.includes("no space") ||
    lower.includes("storage full") ||
    lower.includes("disk full")
  ) {
    return "Could not create the backup file: not enough storage space.";
  }
  if (
    lower.includes("permission") ||
    lower.includes("securityexception") ||
    lower.includes("not writable") ||
    lower.includes("isn't writable") ||
    lower.includes("access denied")
  ) {
    return "Could not create the backup file: folder permission denied.";
  }
  if (
    lower.includes("not a storage access framework") ||
    lower.includes("unsupported scheme")
  ) {
    return "Could not create the backup file: selected folder is not supported.";
  }
  if (lower.includes("too large")) {
    return "Could not create the backup file: backup is too large.";
  }

  const concise = message.replace(/\s+/g, " ").slice(0, 96);
  return `Could not create the backup file: ${concise}`;
}
