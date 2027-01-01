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

  if (scheme === "dark") {
    const darkSurface = surfaceContainer ?? DARK_SURFACE_BASE.surfaceContainer;
    const backBase = isAmoled ? "#0D0E10" : darkSurface;
    const pocketBase = isAmoled ? "#0B0C0E" : mixHex(darkSurface, "#000000", 0.14);
    const chipBase = isAmoled ? "#121316" : mixHex(darkSurface, "#FFFFFF", 0.04);

    // Rich, jewel-toned dark backplate (~34% anchor) with calm frosted pocket (~20%).
    const card = mixHex(backBase, anchor, 0.34);
    const pocket = mixHex(pocketBase, anchor, 0.2);
    const iconContainer = mixHex(chipBase, anchor, 0.28);
    const icon = mixHex(anchor, "#FFFFFF", isAmoled ? 0.45 : 0.42);

    const result: FolderTone = {
      card,
      pocket,
      border: isAmoled
        ? "rgba(255, 255, 255, 0.10)"
        : "rgba(255, 255, 255, 0.08)",
      shadow: "rgba(0, 0, 0, 0.38)",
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

  // Light mode (#FFFFFF canvas) — rich, saturated backplate & pocket matching
  // the previous vivid folder brightness profile (no pale wash-out).
  const cardBgSeed = mixHex("#FFFFFF", anchor, 0.36);
  const cardFgSeed = mixHex(anchor, "#141118", 0.52);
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
