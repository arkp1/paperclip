import { DARK_SURFACE_BASE, type ColorScheme } from "./colors";
import { getContainerRippleColor, getSurfaceRippleColor, mixHex } from "./colorMath";

export type AccentKey =
  | "violet"
  | "coral"
  | "moss"
  | "ocean"
  | "amber"
  | "black";

type AccentPalette = {
  light: Partial<ColorScheme>;
  dark: Partial<ColorScheme>;
};

export const accentOptions: {
  key: AccentKey;
  label: string;
}[] = [
  { key: "violet", label: "Violet" },
  { key: "coral", label: "Coral" },
  { key: "moss", label: "Moss" },
  { key: "ocean", label: "Ocean" },
  { key: "amber", label: "Amber" },
  { key: "black", label: "Black" },
];

const accentPalettes: Record<AccentKey, AccentPalette> = {
  violet: {
    light: {
      primary: "#7663A8",
      onPrimary: "#FFFFFF",
      primaryContainer: "#E7E0F5",
      onPrimaryContainer: "#44356D",
    },
    dark: {
      primary: "#C9BDE5",
      onPrimary: "#30234F",
      primaryContainer: "#4A4160",
      onPrimaryContainer: "#EFE9FA",
    },
  },
  coral: {
    light: {
      primary: "#A8574B",
      onPrimary: "#FFFFFF",
      primaryContainer: "#F9DDD7",
      onPrimaryContainer: "#4A1710",
    },
    dark: {
      primary: "#E6B4AA",
      onPrimary: "#4A211B",
      primaryContainer: "#5E3A34",
      onPrimaryContainer: "#F7DED8",
    },
  },
  moss: {
    light: {
      primary: "#55745E",
      onPrimary: "#FFFFFF",
      primaryContainer: "#D6E9D9",
      onPrimaryContainer: "#1B3322",
    },
    dark: {
      primary: "#B5CEBC",
      onPrimary: "#14351F",
      primaryContainer: "#35503E",
      onPrimaryContainer: "#DCEFE1",
    },
  },
  ocean: {
    light: {
      primary: "#4E7180",
      onPrimary: "#FFFFFF",
      primaryContainer: "#D5E8EE",
      onPrimaryContainer: "#18343D",
    },
    dark: {
      primary: "#A9C7D2",
      onPrimary: "#17343D",
      primaryContainer: "#2E4B55",
      onPrimaryContainer: "#DCEEF4",
    },
  },
  amber: {
    light: {
      primary: "#7F6934",
      onPrimary: "#FFFFFF",
      primaryContainer: "#F2E5BE",
      onPrimaryContainer: "#33280B",
    },
    dark: {
      primary: "#DCC795",
      onPrimary: "#3B2F0C",
      primaryContainer: "#55482E",
      onPrimaryContainer: "#F5E8C3",
    },
  },
  black: {
    light: {
      primary: "#2E2A31",
      onPrimary: "#FFFFFF",
      primaryContainer: "#E9E6EA",
      onPrimaryContainer: "#1E1B22",
    },
    dark: {
      primary: "#D8D2DE",
      onPrimary: "#201D24",
      primaryContainer: "#47424C",
      onPrimaryContainer: "#F2EEF4",
    },
  },
};

const accentSwatches: Record<AccentKey, string> = {
  violet: "#9E8FD4",
  coral: "#DF8676",
  moss: "#63AE86",
  ocean: "#5A9EC0",
  amber: "#DAA94B",
  black: "#3B3640",
};

const accentCheckColors: Record<AccentKey, string> = {
  violet: "#1F1B24",
  coral: "#1F1B24",
  moss: "#1F1B24",
  ocean: "#1F1B24",
  amber: "#1F1B24",
  black: "#FFFFFF",
};

export function accentCheckColor(key: AccentKey): string {
  return accentCheckColors[key];
}

export function isAccentKey(value: unknown): value is AccentKey {
  return typeof value === "string" && value in accentPalettes;
}

/**
 * Generates the non-AMOLED Dark mode neutral charcoal surface ladder blended
 * with subtle 3–4.5% tint of the active accent color.
 */
export function buildTintedDarkSurfaces(accentPrimary: string) {
  const surface = mixHex(DARK_SURFACE_BASE.surface, accentPrimary, 0.03);
  const surfaceContainerLowest = mixHex(
    DARK_SURFACE_BASE.surfaceContainerLowest,
    accentPrimary,
    0.03
  );
  const surfaceContainerLow = mixHex(
    DARK_SURFACE_BASE.surfaceContainerLow,
    accentPrimary,
    0.035
  );
  const surfaceContainer = mixHex(
    DARK_SURFACE_BASE.surfaceContainer,
    accentPrimary,
    0.04
  );
  const surfaceContainerHigh = mixHex(
    DARK_SURFACE_BASE.surfaceContainerHigh,
    accentPrimary,
    0.045
  );
  const surfaceContainerHighest = mixHex(
    DARK_SURFACE_BASE.surfaceContainerHighest,
    accentPrimary,
    0.045
  );

  return {
    background: surface,
    canvas: surface,
    surface,
    surfaceContainerLowest,
    surfaceContainerLow,
    surfaceContainer,
    surfaceContainerHigh,
    surfaceContainerHighest,
    popup: surfaceContainerHigh,
    outlineVariant: mixHex("#3C4047", accentPrimary, 0.06),
  };
}

export function applyAccent(
  colors: ColorScheme,
  accent: AccentKey,
  scheme: "light" | "dark",
  amoled = false
): ColorScheme {
  const palette = accentPalettes[accent][scheme];
  const merged = { ...colors, ...palette };

  const tintedSurfaces =
    scheme === "dark" && !amoled
      ? buildTintedDarkSurfaces(merged.primary)
      : null;

  const finalColors: ColorScheme = tintedSurfaces
    ? { ...merged, ...tintedSurfaces }
    : merged;

  return {
    ...finalColors,
    accentContainer: finalColors.primaryContainer,
    onAccentContainer: finalColors.onPrimaryContainer,
    ripple: getSurfaceRippleColor(scheme),
    rippleOnAccent: getContainerRippleColor(finalColors.onPrimaryContainer, 0.14),
    rippleOnPrimary: getContainerRippleColor(finalColors.onPrimary, 0.14),
  };
}

export function accentSwatch(accent: AccentKey): string {
  return accentSwatches[accent] ?? "#9E8FD4";
}
