export type Rgb = { r: number; g: number; b: number };

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function normalizeHex(hex: string): string {
  const trimmed = hex.trim().replace(/^#/, "");
  if (trimmed.length === 3) {
    return trimmed
      .split("")
      .map((part) => `${part}${part}`)
      .join("");
  }
  return trimmed.slice(0, 6);
}

/** Parses a `#RGB` or `#RRGGBB` hex string into normalized 0..1 RGB channels. */
export function parseHex(hex: string): Rgb {
  const full = normalizeHex(hex);
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { r: 0, g: 0, b: 0 };
  }
  return {
    r: Number.parseInt(full.slice(0, 2), 16) / 255,
    g: Number.parseInt(full.slice(2, 4), 16) / 255,
    b: Number.parseInt(full.slice(4, 6), 16) / 255,
  };
}

function toHexByte(value: number): string {
  return clampByte(value).toString(16).padStart(2, "0").toUpperCase();
}

/**
 * Linearly blends `baseHex` toward `tintHex` by `ratio` (clamped to `0..1`).
 * `ratio = 0` returns `baseHex`, `ratio = 1` returns `tintHex`.
 */
export function mixHex(baseHex: string, tintHex: string, ratio: number): string {
  const t = clamp01(ratio);
  const base = parseHex(baseHex);
  const tint = parseHex(tintHex);
  const r = (base.r * (1 - t) + tint.r * t) * 255;
  const g = (base.g * (1 - t) + tint.g * t) * 255;
  const b = (base.b * (1 - t) + tint.b * t) * 255;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/** Converts a `#RGB` / `#RRGGBB` hex color into an `rgba(r, g, b, a)` string. */
export function hexToRgba(hex: string, alpha: number): string {
  const full = normalizeHex(hex);
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(0, 0, 0, ${clamp01(alpha)})`;
  }
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha)})`;
}

/**
 * Returns true when `hex` is a near-pure black AMOLED background.
 */
export function isAmoledColor(hex: string): boolean {
  const { r, g, b } = parseHex(hex);
  return r < 0.04 && g < 0.04 && b < 0.04;
}

/**
 * Standard Material 3 Expressive ripple ink color for neutral surfaces vs
 * colored/accent containers.
 */
export function getSurfaceRippleColor(scheme: "light" | "dark"): string {
  return scheme === "dark"
    ? "rgba(255, 255, 255, 0.12)"
    : "rgba(0, 0, 0, 0.08)";
}

/**
 * Returns ~14% opacity ink color for ripples rendered over accent or primary
 * containers.
 */
export function getContainerRippleColor(
  onContainerHex: string,
  opacity = 0.14
): string {
  return hexToRgba(onContainerHex, opacity);
}

/** Computes approximate HSL lightness (0..1) for `#RRGGBB` strings. */
export function hexLightness(hex: string): number {
  const { r, g, b } = parseHex(hex);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}
