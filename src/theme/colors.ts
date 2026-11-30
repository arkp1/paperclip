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
  background: "#F7F4EE",
  onBackground: "#282431",
  surface: "#FFFEFA",
  surfaceContainerLowest: "#FFFFFF",
  surfaceContainerLow: "#F0ECE5",
  surfaceContainer: "#EAE5DD",
  surfaceContainerHigh: "#E3DDD5",
  onSurface: "#282431",
  onSurfaceVariant: "#665F6C",
  outline: "#767079",
  outlineVariant: "#CFC8BE",
  primary: "#6853B8",
  onPrimary: "#FFFFFF",
  primaryContainer: "#E9E2FA",
  onPrimaryContainer: "#49378D",
  secondary: "#456B57",
  onSecondary: "#FFFFFF",
  secondaryContainer: "#C9DFD0",
  onSecondaryContainer: "#244A36",
  tertiary: "#9B594A",
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#F4C9B5",
  onTertiaryContainer: "#57352D",
  error: "#BA1A1A",
  onError: "#FFFFFF",
  errorContainer: "#FFDAD6",
  onErrorContainer: "#410002",
  success: "#356B4A",
  warning: "#805600",
  scrim: "rgba(24, 21, 31, 0.44)",
  popup: "#FFFEFA",
  popupBorder: "#CFC8BE",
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
  secondary: "#A9CDB8",
  onSecondary: "#20372A",
  secondaryContainer: "#395B58",
  onSecondaryContainer: "#D7F2E3",
  tertiary: "#F0B6A3",
  onTertiary: "#482B22",
  tertiaryContainer: "#68464B",
  onTertiaryContainer: "#FFDED4",
  error: "#FFB4AB",
  onError: "#690005",
  errorContainer: "#93000A",
  onErrorContainer: "#FFDAD6",
  success: "#A9D5B5",
  warning: "#F1C66D",
  scrim: "rgba(0, 0, 0, 0.55)",
  popup: "#3A3548",
  popupBorder: "#5A5470",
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
  surfaceContainerLowest: "#050505",
  surfaceContainerLow: "#0B0B0B",
  surfaceContainer: "#111111",
  surfaceContainerHigh: "#181818",
  onSurface: "#F4F0FA",
  onSurfaceVariant: "#B9B3C4",
  outline: "#6F6975",
  outlineVariant: "#3A3A3A",
  scrim: "rgba(0, 0, 0, 0.7)",
  popup: "#1A1A1A",
  popupBorder: "#3A3A3A",
  popupMuted: "#B9B3C4",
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
  sage: { background: "#C9D8CF", foreground: "#32493B" },
  peach: { background: "#F3DCD2", foreground: "#5C4038" },
  coral: { background: "#EAC5BD", foreground: "#5A2E26" },
  butter: { background: "#F4E7C7", foreground: "#5C4A20" },
  sky: { background: "#D8E8F0", foreground: "#2D4B5A" },
  blue: { background: "#C6D8E2", foreground: "#27424F" },
  lilac: { background: "#DDD4F0", foreground: "#453763" },
  rose: { background: "#F2D3DA", foreground: "#5A2933" },
  apricot: { background: "#F5D8C2", foreground: "#5A351C" },
  lemon: { background: "#F0E7B5", foreground: "#514913" },
  teal: { background: "#CFE5DF", foreground: "#214840" },
  periwinkle: { background: "#D9DFF2", foreground: "#303D64" },
  plum: { background: "#E6D2E8", foreground: "#4A2A50" },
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
