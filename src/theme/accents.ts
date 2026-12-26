import type { ColorScheme } from "./colors";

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

export function isAccentKey(value: unknown): value is AccentKey {
  return typeof value === "string" && value in accentPalettes;
}

export function applyAccent(
  colors: ColorScheme,
  accent: AccentKey,
  scheme: "light" | "dark"
): ColorScheme {
  const palette = accentPalettes[accent][scheme];
  const merged = { ...colors, ...palette };
  return {
    ...merged,
    accentContainer: merged.primaryContainer,
    onAccentContainer: merged.onPrimaryContainer,
  };
}

export function accentSwatch(accent: AccentKey): string {
  return (
    accentPalettes[accent].light.primaryContainer ??
    accentPalettes[accent].light.primary ??
    "#E7E0F5"
  );
}
