export type ColorScheme = {
  background: string;
  onBackground: string;
  surface: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  accentContainer: string;
  onAccentContainer: string;
  canvas: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  success: string;
  warning: string;
  scrim: string;
  popup: string;
  popupBorder: string;
  popupMuted: string;
  inverseSurface: string;
  inverseOnSurface: string;
  inversePrimary: string;
  scrimSheet: string;
  ripple: string;
  rippleOnAccent: string;
  rippleOnPrimary: string;
};

export const lightColors: ColorScheme = {
  background: "#FFFFFF",
  onBackground: "#282431",
  surface: "#FFFFFF",
  surfaceContainerLowest: "#FFFFFF",
  surfaceContainerLow: "#F7F7F7",
  surfaceContainer: "#F1F2F0",
  surfaceContainerHigh: "#E8EAE6",
  surfaceContainerHighest: "#DFE1DD",
  onSurface: "#282431",
  onSurfaceVariant: "#665F6C",
  outline: "#767079",
  outlineVariant: "#CFC8BE",
  primary: "#6853B8",
  onPrimary: "#FFFFFF",
  primaryContainer: "#E9E2FA",
  onPrimaryContainer: "#49378D",
  accentContainer: "#E9E2FA",
  onAccentContainer: "#49378D",
  canvas: "#FFFFFF",
  secondary: "#456B57",
  onSecondary: "#FFFFFF",
  secondaryContainer: "#C9DFD0",
  onSecondaryContainer: "#244A36",
  tertiary: "#9B594A",
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#F4C9B5",
  onTertiaryContainer: "#57352D",
  error: "#C62828",
  onError: "#FFFFFF",
  errorContainer: "#FCE8E8",
  onErrorContainer: "#C62828",
  success: "#356B4A",
  warning: "#805600",
  scrim: "rgba(24, 21, 31, 0.44)",
  popup: "#FFFEFA",
  popupBorder: "#E4DDD2",
  popupMuted: "#665F6C",
  inverseSurface: "#282431",
  inverseOnSurface: "#FFFEFA",
  inversePrimary: "#E9E2FA",
  scrimSheet: "transparent",
  ripple: "rgba(0, 0, 0, 0.08)",
  rippleOnAccent: "rgba(73, 55, 141, 0.14)",
  rippleOnPrimary: "rgba(255, 255, 255, 0.16)",
};

/**
 * Neutral Material 3 charcoal base ladder for non-AMOLED Dark mode.
 * `applyAccent` dynamically blends 3–4.5% of the active user accent color
 * into each surface step so no hardcoded purple cast remains.
 */
export const DARK_SURFACE_BASE = {
  surface: "#121314",
  surfaceContainerLowest: "#0E0F10",
  surfaceContainerLow: "#181A1C",
  surfaceContainer: "#1E2023",
  surfaceContainerHigh: "#26292D",
  surfaceContainerHighest: "#2F3338",
} as const;

export const darkColors: ColorScheme = {
  background: DARK_SURFACE_BASE.surface,
  onBackground: "#ECEEF0",
  surface: DARK_SURFACE_BASE.surface,
  surfaceContainerLowest: DARK_SURFACE_BASE.surfaceContainerLowest,
  surfaceContainerLow: DARK_SURFACE_BASE.surfaceContainerLow,
  surfaceContainer: DARK_SURFACE_BASE.surfaceContainer,
  surfaceContainerHigh: DARK_SURFACE_BASE.surfaceContainerHigh,
  surfaceContainerHighest: DARK_SURFACE_BASE.surfaceContainerHighest,
  onSurface: "#ECEEF0",
  onSurfaceVariant: "#B0B4BA",
  outline: "#8B8F96",
  outlineVariant: "#3C4047",
  primary: "#B9A8E2",
  onPrimary: "#30234F",
  primaryContainer: "#413D4D",
  onPrimaryContainer: "#F2ECFF",
  accentContainer: "#413D4D",
  onAccentContainer: "#F2ECFF",
  canvas: DARK_SURFACE_BASE.surface,
  secondary: "#A9CDB8",
  onSecondary: "#20372A",
  secondaryContainer: "#324947",
  onSecondaryContainer: "#D7F2E3",
  tertiary: "#F0B6A3",
  onTertiary: "#482B22",
  tertiaryContainer: "#563D40",
  onTertiaryContainer: "#FFDED4",
  error: "#FF5252",
  onError: "#FFFFFF",
  errorContainer: "#3D1C1E",
  onErrorContainer: "#FF5252",
  success: "#A9D5B5",
  warning: "#F1C66D",
  scrim: "rgba(0, 0, 0, 0.55)",
  popup: DARK_SURFACE_BASE.surfaceContainerHigh,
  popupBorder: "rgba(255, 255, 255, 0.08)",
  popupMuted: "#B0B4BA",
  inverseSurface: "#ECEEF0",
  inverseOnSurface: "#181A1C",
  inversePrimary: "#49378D",
  scrimSheet: "transparent",
  ripple: "rgba(255, 255, 255, 0.12)",
  rippleOnAccent: "rgba(242, 236, 255, 0.14)",
  rippleOnPrimary: "rgba(48, 35, 79, 0.14)",
};

export const amoledColors: ColorScheme = {
  ...darkColors,
  background: "#000000",
  onBackground: "#F4F0FA",
  surface: "#0B0B0B",
  canvas: "#000000",
  surfaceContainerLowest: "#050505",
  surfaceContainerLow: "#0B0B0B",
  surfaceContainer: "#111111",
  surfaceContainerHigh: "#181818",
  surfaceContainerHighest: "#242428",
  onSurface: "#F4F0FA",
  onSurfaceVariant: "#B9B3C4",
  outline: "#6F6975",
  outlineVariant: "rgba(255, 255, 255, 0.12)",
  scrim: "rgba(0, 0, 0, 0.7)",
  popup: "#1A1A1D",
  popupBorder: "rgba(255, 255, 255, 0.08)",
  popupMuted: "#B9B3C4",
  secondaryContainer: "#395B58",
  tertiaryContainer: "#68464B",
  errorContainer: "#2E1416",
  onErrorContainer: "#FF5252",
  inverseSurface: "#F4F0FA",
  inverseOnSurface: "#282431",
  inversePrimary: "#49378D",
  scrimSheet: "transparent",
  ripple: "rgba(255, 255, 255, 0.12)",
  rippleOnAccent: "rgba(242, 236, 255, 0.14)",
  rippleOnPrimary: "rgba(48, 35, 79, 0.14)",
};

export const brandColors = {
  primary: "#6853B8",
  primaryDeep: "#49378D",
  ink: "#282431",
} as const;

/**
 * Folder identity colours — 12 perceptually distinct, curated hue families
 * arranged in 2×6 picker order (Row 1: warm → green → teal;
 * Row 2: cool → berry → earth/neutral).
 *
 * Each preset stores:
 * - `anchor`: rich mid-tone hex shown directly in swatch pickers & modal previews.
 * - `background`: calibrated Light mode tonal card backplate (~22% anchor in #FFFFFF).
 * - `foreground`: high-contrast darkened anchor ink for Light mode chips/icons.
 */
export const folderColors = {
  // Row 1 (Warm → Green → Teal)
  crimson: {
    anchor: "#E04856",
    background: "#F8D7DA",
    foreground: "#8A313C",
  },
  terracotta: {
    anchor: "#E87444",
    background: "#FAE0D6",
    foreground: "#8F4A32",
  },
  marigold: {
    anchor: "#E5A924",
    background: "#F9ECCF",
    foreground: "#8D691F",
  },
  olive: {
    anchor: "#7D9B38",
    background: "#E2E9D3",
    foreground: "#51612B",
  },
  emerald: {
    anchor: "#2EA66B",
    background: "#D1EBDE",
    foreground: "#236748",
  },
  teal: {
    anchor: "#1E9E9A",
    background: "#CEEAE9",
    foreground: "#1A6363",
  },
  // Row 2 (Cool → Berry → Earth/Neutral)
  cobalt: {
    anchor: "#3B82F6",
    background: "#D4E4FD",
    foreground: "#2B5399",
  },
  indigo: {
    anchor: "#5C66E0",
    background: "#DBDDF8",
    foreground: "#3E428C",
  },
  orchid: {
    anchor: "#A655D9",
    background: "#EBDAF7",
    foreground: "#693888",
  },
  rose: {
    anchor: "#E45497",
    background: "#F9D9E8",
    foreground: "#8D3862",
  },
  bronze: {
    anchor: "#A67249",
    background: "#EBE0D7",
    foreground: "#694934",
  },
  slate: {
    anchor: "#64748B",
    background: "#DDE0E5",
    foreground: "#424A5B",
  },
} as const;

/**
 * Circular swatch colors for the Create/Rename folder picker modals.
 * Displays each preset's rich anchor hex directly with high-contrast check ink
 * (`#111111` on `marigold` for WCAG readability; `#FFFFFF` on all others).
 */
export const folderSwatches = {
  crimson: { background: "#E04856", foreground: "#FFFFFF" },
  terracotta: { background: "#E87444", foreground: "#FFFFFF" },
  marigold: { background: "#E5A924", foreground: "#111111" },
  olive: { background: "#7D9B38", foreground: "#FFFFFF" },
  emerald: { background: "#2EA66B", foreground: "#FFFFFF" },
  teal: { background: "#1E9E9A", foreground: "#FFFFFF" },
  cobalt: { background: "#3B82F6", foreground: "#FFFFFF" },
  indigo: { background: "#5C66E0", foreground: "#FFFFFF" },
  orchid: { background: "#A655D9", foreground: "#FFFFFF" },
  rose: { background: "#E45497", foreground: "#FFFFFF" },
  bronze: { background: "#A67249", foreground: "#FFFFFF" },
  slate: { background: "#64748B", foreground: "#FFFFFF" },
} as const;

export type FolderColorKey = keyof typeof folderColors;

export const defaultFolderColorKey: FolderColorKey = "orchid";

export const folderColorKeys = Object.keys(folderColors) as FolderColorKey[];

/**
 * Backwards-compatibility lookup mapping retired preset IDs and legacy pastel
 * hex strings (card backgrounds, foregrounds, and old swatches) to the closest
 * new curated hue family — zero SQLite migration required.
 */
const LEGACY_FOLDER_COLOR_KEY_MAP: Record<string, FolderColorKey> = {
  lavender: "orchid",
  mint: "emerald",
  peach: "terracotta",
  butter: "marigold",
  sky: "cobalt",
  rose: "rose",
  teal: "teal",
  olive: "olive",
  denim: "indigo",
  stone: "slate",
};

const LEGACY_FOLDER_HEX_MAP: Record<string, FolderColorKey> = {
  // Old lavender -> orchid
  "#e4dcf3": "orchid",
  "#4a3e6b": "orchid",
  "#ddd0f7": "orchid",
  // Old mint -> emerald
  "#d8e8dd": "emerald",
  "#2f4d3a": "emerald",
  "#c5ebd4": "emerald",
  "#22533a": "emerald",
  // Old peach -> terracotta
  "#f3dcd2": "terracotta",
  "#5c4038": "terracotta",
  "#f8d1c0": "terracotta",
  "#663420": "terracotta",
  // Old butter -> marigold
  "#f4e7c7": "marigold",
  "#5c4a20": "marigold",
  "#f9e6a6": "marigold",
  "#5f4810": "marigold",
  // Old sky -> cobalt
  "#d8e8f0": "cobalt",
  "#2d4b5a": "cobalt",
  "#c3e4f7": "cobalt",
  "#1e4b66": "cobalt",
  // Old rose -> rose
  "#f2d3da": "rose",
  "#5a2933": "rose",
  "#f8c9d5": "rose",
  "#672034": "rose",
  // Old teal -> teal
  "#cfe5df": "teal",
  "#214840": "teal",
  "#bde9df": "teal",
  "#164f45": "teal",
  // Old olive -> olive
  "#dde2c5": "olive",
  "#3d4624": "olive",
  "#dbe8ad": "olive",
  "#3d4b16": "olive",
  // Old denim -> indigo
  "#c9d4e6": "indigo",
  "#293b55": "indigo",
  "#c0d3f2": "indigo",
  "#223b64": "indigo",
  // Old stone -> slate
  "#e1deda": "slate",
  "#403b36": "slate",
  "#dfd9d0": "slate",
  "#413a33": "slate",
};

function expandShortHex(hex: string): string | null {
  const cleaned = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^#[0-9a-f]{3}$/.test(cleaned)) {
    return `#${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}${cleaned[3]}${cleaned[3]}`;
  }
  return null;
}

function findNearestFolderColorKey(hex: string): FolderColorKey {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);

  let bestKey: FolderColorKey = defaultFolderColorKey;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const key of folderColorKeys) {
    const anchor = folderColors[key].anchor;
    const ar = Number.parseInt(anchor.slice(1, 3), 16);
    const ag = Number.parseInt(anchor.slice(3, 5), 16);
    const ab = Number.parseInt(anchor.slice(5, 7), 16);
    const dist = (r - ar) ** 2 + (g - ag) ** 2 + (b - ab) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      bestKey = key;
    }
  }
  return bestKey;
}

export function isFolderColorKey(value: unknown): value is FolderColorKey {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(folderColors, value)
  );
}

/**
 * Resolves a persisted folder color value (current preset ID, legacy preset
 * ID, or legacy/arbitrary hex string) to one of the 12 current curated
 * `FolderColorKey` presets. Returns `null` for null/empty/unrecognized tokens
 * so callers can fall back cleanly via `pickFolderColorKey` or default.
 */
export function resolveFolderColorKey(value: unknown): FolderColorKey | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (isFolderColorKey(trimmed)) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(LEGACY_FOLDER_COLOR_KEY_MAP, lower)) {
    return LEGACY_FOLDER_COLOR_KEY_MAP[lower];
  }
  const hex = expandShortHex(lower);
  if (hex) {
    if (Object.prototype.hasOwnProperty.call(LEGACY_FOLDER_HEX_MAP, hex)) {
      return LEGACY_FOLDER_HEX_MAP[hex];
    }
    return findNearestFolderColorKey(hex);
  }
  return null;
}

/** Stable accent for a folder that has no colour assigned yet. */
export function pickFolderColorKey(seed: string): FolderColorKey {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 1_000_003;
  }
  return folderColorKeys[hash % folderColorKeys.length] ?? defaultFolderColorKey;
}
