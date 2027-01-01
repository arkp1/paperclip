import {
  DARK_SURFACE_BASE,
  defaultFolderColorKey,
  folderColors,
  folderSwatches,
  resolveFolderColorKey,
  type FolderColorKey,
} from "./colors";
import { isAmoledColor, mixHex } from "./colorMath";
import type { ThemeScheme } from "./themes";

export type FolderTone = {
  /** Folder card / backplate surface fill. */
  card: string;
  /** Frosted front pocket surface fill (softer tonal glass). */
  pocket: string;
  /** Continuous 1px outer hairline border color. */
  border: string;
  shadow: string;
  /** Icon chip container fill inside folder cards. */
  iconContainer: string;
  /** High-contrast icon ink inside `iconContainer`. */
  icon: string;
  /** Back flap fill for `PaperFolderIcon` (rich anchor family). */
  backFlap: string;
  /** Front pocket fill for `PaperFolderIcon` (rich anchor hue). */
  frontPocket: string;
  /** Peeking paper sheet fill for `PaperFolderIcon`. */
  paper: string;
  /** Embossed emblem ink on `PaperFolderIcon`. */
  emblem: string;
};

const folderToneCache = new Map<string, FolderTone>();

/**
 * Derives calibrated Light, Dark, and AMOLED tonal folder card surfaces and
 * rich anchor-based `PaperFolderIcon` preview tokens from the folder's
 * persisted hue preset.
 *
 * Accepts legacy preset IDs or hex strings safely via `resolveFolderColorKey`,
 * falling back to `defaultFolderColorKey` so rendering never crashes or turns
 * blank/gray.
 */
export function folderTone(
  key: FolderColorKey | string,
  scheme: ThemeScheme,
  appBackground: string,
  surfaceContainer?: string
): FolderTone {
  const resolvedKey = resolveFolderColorKey(key) ?? defaultFolderColorKey;
  const cacheKey = `${resolvedKey}|${scheme}|${appBackground}|${surfaceContainer ?? ""}`;
  const cached = folderToneCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const preset = folderColors[resolvedKey];
  const anchor = preset.anchor;
  const checkInk = folderSwatches[resolvedKey].foreground;
  const isAmoled = isAmoledColor(appBackground);

  // Derive soft pastel card seed matching the original PeekingFolderCard
  // brightness/saturation profile across Light, Dark, and AMOLED modes.
  const cardBgSeed = mixHex("#FFFFFF", anchor, 0.36);
  const cardFgSeed = mixHex(anchor, "#141118", 0.52);

  if (scheme === "dark") {
    const darkSurface = surfaceContainer ?? DARK_SURFACE_BASE.surfaceContainer;
    const recessedBase = isAmoled
      ? "#0F1012"
      : mixHex(darkSurface, "#000000", 0.24);
    const liftedBase = isAmoled
      ? "#17181B"
      : mixHex(darkSurface, "#FFFFFF", 0.05);
    const richFlap = mixHex(cardBgSeed, cardFgSeed, 0.32);
    const richPocket = mixHex(cardBgSeed, cardFgSeed, 0.35);

    const card = mixHex(recessedBase, richFlap, isAmoled ? 0.56 : 0.58);
    const pocket = mixHex(liftedBase, richPocket, isAmoled ? 0.44 : 0.42);
    const iconContainer = mixHex(cardBgSeed, cardFgSeed, 0.42);
    const icon = mixHex("#FFFFFF", cardBgSeed, 0.55);

    const result: FolderTone = {
      card,
      pocket,
      border: isAmoled
        ? "rgba(255, 255, 255, 0.09)"
        : "rgba(255, 255, 255, 0.08)",
      shadow: "rgba(0, 0, 0, 0.35)",
      iconContainer,
      icon,
      backFlap: mixHex(anchor, "#000000", isAmoled ? 0.24 : 0.2),
      frontPocket: mixHex(anchor, "#FFFFFF", isAmoled ? 0.06 : 0.08),
      paper: isAmoled ? "rgba(245, 242, 234, 0.88)" : "rgba(245, 242, 234, 0.9)",
      emblem: checkInk,
    };
    if (folderToneCache.size > 128) {
      folderToneCache.clear();
    }
    folderToneCache.set(cacheKey, result);
    return result;
  }

  // Light mode (#FFFFFF canvas) — restored original swatch-matched brightness
  // & saturation profile for backplate, frosted pocket, and icon badge.
  const card = mixHex(cardBgSeed, cardFgSeed, 0.16);
  const pocket = mixHex("#FFFFFF", cardBgSeed, 0.72);
  const iconContainer = mixHex(cardBgSeed, cardFgSeed, 0.06);
  const icon = cardFgSeed;

  const result: FolderTone = {
    card,
    pocket,
    border: "rgba(0, 0, 0, 0.06)",
    shadow: cardFgSeed,
    iconContainer,
    icon,
    backFlap: mixHex(anchor, "#000000", 0.16),
    frontPocket: anchor,
    paper: "#F5F2EA",
    emblem: checkInk,
  };
  if (folderToneCache.size > 128) {
    folderToneCache.clear();
  }
  folderToneCache.set(cacheKey, result);
  return result;
}
