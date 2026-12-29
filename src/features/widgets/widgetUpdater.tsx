import { requestWidgetUpdate } from "react-native-android-widget";

import {
  EditorialSpotlightWidget,
  MagazineBentoWidget,
  PaperclipDockWidget,
} from "@/features/widgets/PaperclipWidgets";
import {
  loadWidgetBundle,
  resolveEffectivePalettes,
  type WidgetBundle,
} from "@/features/widgets/widgetData";
import type {
  WidgetPalette,
  WidgetSnapshot,
  WidgetThemePrefs,
} from "@/features/widgets/widgetModel";

const widgetNames = [
  "PaperclipSmall",
  "PaperclipMedium",
  "PaperclipLarge",
] as const;

export function renderPaperclipWidgetTree(
  widgetName: string,
  snapshot: WidgetSnapshot,
  palette: WidgetPalette,
  width: number,
  height: number
) {
  if (widgetName === "PaperclipSmall") {
    return (
      <PaperclipDockWidget
        snapshot={snapshot}
        palette={palette}
        width={width}
        height={height}
      />
    );
  }
  if (widgetName === "PaperclipMedium") {
    return (
      <EditorialSpotlightWidget
        snapshot={snapshot}
        palette={palette}
        width={width}
        height={height}
      />
    );
  }
  return (
    <MagazineBentoWidget
      snapshot={snapshot}
      palette={palette}
      width={width}
      height={height}
    />
  );
}

let refreshPromise: Promise<void> | null = null;
let lastRefreshAt = 0;
let pendingRefresh = false;
let pendingThemeOverride: WidgetThemePrefs | undefined;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

export async function refreshPaperclipWidgets(options?: {
  themePrefs?: WidgetThemePrefs;
}): Promise<void> {
  if (options?.themePrefs) {
    pendingThemeOverride = options.themePrefs;
  }
  if (refreshPromise) {
    pendingRefresh = true;
    return refreshPromise;
  }
  if (Date.now() - lastRefreshAt < 650) {
    pendingRefresh = true;
    if (!debounceTimer) {
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (pendingRefresh) {
          pendingRefresh = false;
          const nextOverride = pendingThemeOverride;
          pendingThemeOverride = undefined;
          void refreshPaperclipWidgets(
            nextOverride ? { themePrefs: nextOverride } : undefined
          );
        }
      }, 660);
    }
    return;
  }
  const activeOverride = pendingThemeOverride;
  pendingThemeOverride = undefined;
  pendingRefresh = false;
  lastRefreshAt = Date.now();
  refreshPromise = performRefresh(activeOverride).finally(() => {
    refreshPromise = null;
    if (pendingRefresh) {
      pendingRefresh = false;
      const nextOverride = pendingThemeOverride;
      pendingThemeOverride = undefined;
      void refreshPaperclipWidgets(
        nextOverride ? { themePrefs: nextOverride } : undefined
      );
    }
  });
  return refreshPromise;
}

async function performRefresh(themeOverride?: WidgetThemePrefs): Promise<void> {
  const loaded: WidgetBundle = await loadWidgetBundle();
  const effectiveThemePrefs = themeOverride ?? loaded.themePrefs;
  const palettes = resolveEffectivePalettes(effectiveThemePrefs);

  await Promise.all(
    widgetNames.map((widgetName) =>
      requestWidgetUpdate({
        widgetName,
        renderWidget: (widgetInfo) => ({
          light: renderPaperclipWidgetTree(
            widgetName,
            loaded.snapshot,
            palettes.light,
            widgetInfo.width,
            widgetInfo.height
          ),
          dark: renderPaperclipWidgetTree(
            widgetName,
            loaded.snapshot,
            palettes.dark,
            widgetInfo.width,
            widgetInfo.height
          ),
        }),
      }).catch(() => undefined)
    )
  );
}
