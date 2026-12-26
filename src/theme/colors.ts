export type ColorScheme = {
  background: string;
  onBackground: string;
  surface: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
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
};

export const lightColors: ColorScheme = {
  background: "#FFFFFF",
  onBackground: "#282431",
  surface: "#FFFFFF",
  surfaceContainerLowest: "#FFFFFF",
  surfaceContainerLow: "#F7F7F7",
  surfaceContainer: "#F1F2F0",
  surfaceContainerHigh: "#E8EAE6",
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
  error: "#B8423A",
  onError: "#FFFFFF",
  errorContainer: "#F9E3E0",
  onErrorContainer: "#8A2B24",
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
};

export const darkColors: ColorScheme = {  background: "#252331",
  onBackground: "#F4F0FA",
  surface: "#252331",
  surfaceContainerLowest: "#201F2A",
  surfaceContainerLow: "#302D3E",
  surfaceContainer: "#343043",
  surfaceContainerHigh: "#3A3548",
  onSurface: "#F4F0FA",
  onSurfaceVariant: "#B9B3C4",
  outline: "#938C9F",
  outlineVariant: "#5A5470",
  primary: "#B9A8E2",
  onPrimary: "#30234F",
  primaryContainer: "#51466D",
  onPrimaryContainer: "#F2ECFF",
  accentContainer: "#51466D",
  onAccentContainer: "#F2ECFF",
  canvas: "#252331",
  secondary: "#A9CDB8",
  onSecondary: "#20372A",
  secondaryContainer: "#395B58",
  onSecondaryContainer: "#D7F2E3",
  tertiary: "#F0B6A3",
  onTertiary: "#482B22",
  tertiaryContainer: "#68464B",
  onTertiaryContainer: "#FFDED4",
  error: "#EC9C93",
  onError: "#4E1512",
  errorContainer: "#522C2D",
  onErrorContainer: "#FAD1CB",
  success: "#A9D5B5",
  warning: "#F1C66D",
  scrim: "rgba(0, 0, 0, 0.55)",
  popup: "#3A3548",
  popupBorder: "rgba(255, 255, 255, 0.08)",
  popupMuted: "#B9B3C4",
  inverseSurface: "#F4F0FA",
  inverseOnSurface: "#282431",
  inversePrimary: "#49378D",
  scrimSheet: "transparent",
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
  onSurface: "#F4F0FA",
  onSurfaceVariant: "#B9B3C4",
  outline: "#6F6975",
  outlineVariant: "rgba(255, 255, 255, 0.12)",
  scrim: "rgba(0, 0, 0, 0.7)",
  popup: "#1A1A1D",
  popupBorder: "rgba(255, 255, 255, 0.08)",
  popupMuted: "#B9B3C4",
  errorContainer: "#361E1F",
  onErrorContainer: "#FAD1CB",
  inverseSurface: "#F4F0FA",
  inverseOnSurface: "#282431",
  inversePrimary: "#49378D",
  scrimSheet: "transparent",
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
