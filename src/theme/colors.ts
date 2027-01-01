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
 * Folder identity colours. These are decorative accents, never semantic status
 * colours, and each pair is chosen so the label stays readable on the tint.
 */
export const folderColors = {
  lavender: { background: "#E4DCF3", foreground: "#4A3E6B" },
  mint: { background: "#D8E8DD", foreground: "#2F4D3A" },
  peach: { background: "#F3DCD2", foreground: "#5C4038" },
  butter: { background: "#F4E7C7", foreground: "#5C4A20" },
  sky: { background: "#D8E8F0", foreground: "#2D4B5A" },
  rose: { background: "#F2D3DA", foreground: "#5A2933" },
  teal: { background: "#CFE5DF", foreground: "#214840" },
  olive: { background: "#DDE2C5", foreground: "#3D4624" },
  denim: { background: "#C9D4E6", foreground: "#293B55" },
  stone: { background: "#E1DEDA", foreground: "#403B36" },
} as const;

/**
 * Slightly brighter, softly saturated circular swatch colors for the folder
 * create/edit picker sheets without changing the actual folder card tones.
 */
export const folderSwatches = {
  lavender: { background: "#DDD0F7", foreground: "#4A3E6B" },
  mint: { background: "#C5EBD4", foreground: "#22533A" },
  peach: { background: "#F8D1C0", foreground: "#663420" },
  butter: { background: "#F9E6A6", foreground: "#5F4810" },
  sky: { background: "#C3E4F7", foreground: "#1E4B66" },
  rose: { background: "#F8C9D5", foreground: "#672034" },
  teal: { background: "#BDE9DF", foreground: "#164F45" },
  olive: { background: "#DBE8AD", foreground: "#3D4B16" },
  denim: { background: "#C0D3F2", foreground: "#223B64" },
  stone: { background: "#DFD9D0", foreground: "#413A33" },
} as const;

export type FolderColorKey = keyof typeof folderColors;

export const defaultFolderColorKey: FolderColorKey = "lavender";

const folderColorKeys = Object.keys(folderColors) as FolderColorKey[];

export function isFolderColorKey(value: unknown): value is FolderColorKey {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(folderColors, value)
  );
}

/** Stable accent for a folder that has no colour assigned yet. */
export function pickFolderColorKey(seed: string): FolderColorKey {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 1_000_003;
  }
  return folderColorKeys[hash % folderColorKeys.length] ?? defaultFolderColorKey;
}
