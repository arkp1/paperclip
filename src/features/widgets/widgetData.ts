import { File } from "expo-file-system";

import { getDatabase } from "@/core/database/database";
import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import { getSetting } from "@/core/preferences/appSettingsRepository";
import { countPublicBookmarks } from "@/features/bookmarks/data/bookmarkRepository";
import {
  listHomeContinueCandidates,
  listHomePublicBookmarks,
  listHomeRediscoverCandidates,
  type HomeBookmarkView,
} from "@/features/home/data/homeRepository";
import {
  buildSmartHeroDeck,
  estimateReadTimeMinutes,
  isUnreadBookmark,
} from "@/features/home/smartHero";
import {
  BENTO_MAX_IMAGE_BYTES,
  BENTO_MAX_IMAGE_EDGE,
  SPOTLIGHT_MAX_IMAGE_BYTES,
  SPOTLIGHT_MAX_IMAGE_EDGE,
  buildWidgetSnapshot,
  computeWidgetImageResize,
  isWidgetImageWithinBudget,
  type WidgetAccentKey,
  type WidgetBookmarkInput,
  type WidgetPalette,
  type WidgetSnapshot,
  type WidgetThemeMode,
  type WidgetThemePrefs,
  type WidgetThemeScheme,
} from "@/features/widgets/widgetModel";
import { classifyLink } from "@/shared/utils/linkClassifier";
import { runWithConcurrency } from "@/shared/utils/runWithConcurrency";
import { isAccentKey } from "@/theme";
import { createTheme } from "@/theme/themes";

export type WidgetBundle = {
  snapshot: WidgetSnapshot;
  themePrefs: WidgetThemePrefs;
};

const EMPTY_SNAPSHOT: WidgetSnapshot = {
  unreadCount: 0,
  totalCount: 0,
  queueItems: [],
  upNextArticle: null,
  generatedAt: 0,
};

const DEFAULT_THEME_PREFS: WidgetThemePrefs = {
  mode: "system",
  accent: "violet",
  amoled: false,
};

let cachedBundle: WidgetBundle | null = null;

export function getCachedWidgetBundle(): WidgetBundle | null {
  return cachedBundle;
}

export function resolveWidgetPalette(
  effectiveScheme: WidgetThemeScheme,
  themePrefs: WidgetThemePrefs
): WidgetPalette {
  const isAmoled = effectiveScheme === "dark" && themePrefs.amoled;
  const resolved = createTheme(
    effectiveScheme,
    themePrefs.accent,
    isAmoled
  ).colors;

  const isLight = effectiveScheme === "light";

  return {
    background: resolved.background as WidgetPalette["background"],
    dockBackground: (isLight
      ? resolved.background
      : isAmoled
        ? "#121413"
        : resolved.surfaceContainer) as WidgetPalette["dockBackground"],
    surface: (isLight
      ? "#F4F5F7"
      : isAmoled
        ? "#161817"
        : resolved.surfaceContainer) as WidgetPalette["surface"],
    surfaceMuted: (isLight
      ? "#E9ECEF"
      : isAmoled
        ? "#202322"
        : resolved.surfaceContainerHigh) as WidgetPalette["surfaceMuted"],
    border: (isAmoled
      ? "rgba(255, 255, 255, 0.14)"
      : isLight
        ? "rgba(26, 22, 37, 0.06)"
        : "rgba(255, 255, 255, 0.06)") as WidgetPalette["border"],
    borderWidth: isAmoled ? 1 : 0,
    text: resolved.onSurface as WidgetPalette["text"],
    muted: resolved.onSurfaceVariant as WidgetPalette["muted"],
    primary: resolved.primary as WidgetPalette["primary"],
    onPrimary: resolved.onPrimary as WidgetPalette["onPrimary"],
    primaryContainer:
      resolved.primaryContainer as WidgetPalette["primaryContainer"],
    onPrimaryContainer:
      resolved.onPrimaryContainer as WidgetPalette["onPrimaryContainer"],
    scrimTop: "rgba(0, 0, 0, 0.08)",
    scrimBottom: "rgba(0, 0, 0, 0.84)",
    track: (isLight
      ? "rgba(26, 22, 37, 0.12)"
      : "rgba(255, 255, 255, 0.18)") as WidgetPalette["track"],
    pillOnPhoto: "rgba(18, 19, 22, 0.72)",
    pillOnPhotoText: "#FFFFFF",
    textOnPhoto: "#FFFFFF",
    mutedOnPhoto: "rgba(255, 255, 255, 0.84)",
    isAmoled,
  };
}

export function resolveEffectivePalettes(themePrefs: WidgetThemePrefs): {
  light: WidgetPalette;
  dark: WidgetPalette;
} {
  if (themePrefs.mode === "light") {
    const palette = resolveWidgetPalette("light", themePrefs);
    return { light: palette, dark: palette };
  }
  if (themePrefs.mode === "dark") {
    const palette = resolveWidgetPalette("dark", themePrefs);
    return { light: palette, dark: palette };
  }
  return {
    light: resolveWidgetPalette("light", themePrefs),
    dark: resolveWidgetPalette("dark", themePrefs),
  };
}

function isThemeMode(value: unknown): value is WidgetThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

function toWidgetBookmarkInput(row: HomeBookmarkView): WidgetBookmarkInput {
  return {
    id: row.id,
    title: row.title,
    domain: row.domain,
    sourceName: row.sourceName,
    originalUrl: row.originalUrl,
    canonicalUrl: row.canonicalUrl,
    previewImagePath: row.previewImagePath,
    previewStatus: row.previewStatus,
    readingProgress: row.readingProgress,
    readingUpdatedAt: row.readingUpdatedAt,
    wordCount: row.wordCount,
    isPrivate: false,
    folderIsPrivate: false,
    transferTarget: null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function loadThemePrefs(): Promise<WidgetThemePrefs> {
  try {
    const [storedMode, storedAccent, storedAmoled] = await Promise.all([
      getSetting("theme_mode"),
      getSetting("accent_color"),
      getSetting("theme_amoled"),
    ]);
    const mode: WidgetThemeMode = isThemeMode(storedMode)
      ? storedMode
      : "system";
    const accent: WidgetAccentKey = isAccentKey(storedAccent)
      ? storedAccent
      : "violet";
    const amoled = storedAmoled === "true";
    return { mode, accent, amoled };
  } catch {
    return DEFAULT_THEME_PREFS;
  }
}

export async function loadWidgetBundle(): Promise<WidgetBundle> {
  try {
    await getDatabase();
    let continueFailed = false;
    const [themePrefs, totalCount, recentRows, continueRows, rediscoverRows] =
      await Promise.all([
        loadThemePrefs(),
        countPublicBookmarks("all"),
        listHomePublicBookmarks(16),
        listHomeContinueCandidates().catch(() => {
          continueFailed = true;
          return [] as HomeBookmarkView[];
        }),
        listHomeRediscoverCandidates().catch(() => [] as HomeBookmarkView[]),
      ]);

    if (continueFailed) {
      // Never treat a failed reading-progress query as "0 started/read".
      if (cachedBundle) {
        return { ...cachedBundle, themePrefs };
      }
      throw new Error("Could not load reading progress for widgets.");
    }

    const recentInputs = recentRows.map(toWidgetBookmarkInput);
    const continueInputs = continueRows.map(toWidgetBookmarkInput);
    const rediscoverInputs = rediscoverRows.map(toWidgetBookmarkInput);

    // Accurate unread count across the full public library (not capped to newest 16).
    let startedOrReadCount = 0;
    for (const row of continueInputs) {
      if (!isUnreadBookmark(row)) {
        startedOrReadCount += 1;
      }
    }
    const unreadCount = Math.max(0, totalCount - startedOrReadCount);

    const snapshot = buildWidgetSnapshot(
      recentInputs,
      {
        classifyLink,
        buildSmartHeroDeck,
        estimateReadTimeMinutes,
        isUnreadBookmark,
      },
      {
        continueCandidates: continueInputs,
        rediscoverCandidates: rediscoverInputs,
        totalCount,
        unreadCount,
        queueLimit: 4,
      }
    );

    const rowById = new Map<string, HomeBookmarkView>();
    for (const row of recentRows) rowById.set(row.id, row);
    for (const row of continueRows) {
      if (!rowById.has(row.id)) rowById.set(row.id, row);
    }
    for (const row of rediscoverRows) {
      if (!rowById.has(row.id)) rowById.set(row.id, row);
    }

    // Downsample Bento cover tiles strictly to max 320px edge / <= 42KB each
    // so 4 cover images stay well under Android's ~1MB Binder limit.
    await runWithConcurrency(snapshot.queueItems, 3, async (item) => {
      const source = rowById.get(item.id);
      if (source?.previewImagePath) {
        item.thumbnail = await readWidgetCoverImage(
          source.previewImagePath,
          BENTO_MAX_IMAGE_EDGE,
          0.58,
          BENTO_MAX_IMAGE_BYTES,
          bentoImageCache
        );
      }
    });

    if (snapshot.upNextArticle) {
      const heroSource = rowById.get(snapshot.upNextArticle.id);
      if (heroSource?.previewImagePath) {
        snapshot.upNextArticle.coverImage = await readWidgetCoverImage(
          heroSource.previewImagePath,
          SPOTLIGHT_MAX_IMAGE_EDGE,
          0.65,
          SPOTLIGHT_MAX_IMAGE_BYTES,
          spotlightImageCache
        );
      }
    }

    const bundle: WidgetBundle = { snapshot, themePrefs };
    cachedBundle = bundle;
    return bundle;
  } catch {
    return (
      cachedBundle ?? {
        snapshot: EMPTY_SNAPSHOT,
        themePrefs: DEFAULT_THEME_PREFS,
      }
    );
  }
}

const bentoImageCache = new Map<string, `data:image${string}` | undefined>();
const spotlightImageCache = new Map<
  string,
  `data:image${string}` | undefined
>();
const MAX_CACHE_ENTRIES = 32;

function rememberImage(
  cache: Map<string, `data:image${string}` | undefined>,
  key: string,
  value: `data:image${string}` | undefined
): `data:image${string}` | undefined {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) {
      cache.delete(oldest);
    }
  }
  cache.set(key, value);
  return value;
}

async function readWidgetCoverImage(
  relativePath: string,
  maxEdge: number,
  compress: number,
  maxBytes: number,
  cache: Map<string, `data:image${string}` | undefined>
): Promise<`data:image${string}` | undefined> {
  const cacheKey = `${relativePath}:${maxEdge}`;
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }
  try {
    const uri = resolvePreviewImageUri(relativePath);
    if (!uri) {
      return rememberImage(cache, cacheKey, undefined);
    }
    const { ImageManipulator, SaveFormat } = await import(
      "expo-image-manipulator"
    );
    // Downsample while decoding so the full-resolution image is never written to disk.
    const context = ImageManipulator.manipulate(uri, {
      maxWidth: maxEdge,
      maxHeight: maxEdge,
    });
    let imageRef: Awaited<ReturnType<typeof context.renderAsync>> | null = null;
    try {
      imageRef = await context.renderAsync();
      let saved = await imageRef.saveAsync({
        compress,
        format: SaveFormat.JPEG,
      });
      let file = new File(saved.uri);
      if (!file.exists) {
        return rememberImage(cache, cacheKey, undefined);
      }
      if (!isWidgetImageWithinBudget(file.size, maxBytes)) {
        const tighter = computeWidgetImageResize(
          imageRef.width,
          imageRef.height,
          Math.round(maxEdge * 0.7)
        );
        imageRef.release();
        imageRef = null;
        context.resize({ width: tighter.width, height: tighter.height });
        imageRef = await context.renderAsync();
        saved = await imageRef.saveAsync({
          compress: Math.max(0.42, compress - 0.14),
          format: SaveFormat.JPEG,
        });
        file = new File(saved.uri);
        if (!file.exists || !isWidgetImageWithinBudget(file.size, maxBytes)) {
          return rememberImage(cache, cacheKey, undefined);
        }
      }
      return rememberImage(
        cache,
        cacheKey,
        `data:image/jpeg;base64,${await file.base64()}` as const
      );
    } finally {
      imageRef?.release();
      context.release();
    }
  } catch {
    return rememberImage(cache, cacheKey, undefined);
  }
}
