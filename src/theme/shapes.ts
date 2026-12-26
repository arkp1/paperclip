/** Shape scale from the Paperclip design system. */
export const shapes = {
  extraSmall: 4,
  small: 8,
  medium: 12,
  large: 16,
  extraLarge: 20,
  menu: 16,
  menuItem: 12,
  sheet: 28,
  snackbar: 16,
  dialog: 28,
  input: 999,
  inputMultiline: 24,
  full: 999,
  // Material 3 Expressive tokens
  heroRadius: 28,
  cardRadius: 22,
  groupOuterRadius: 22,
  groupInnerRadius: 6,
  groupGap: 2,
  chipSelectedRadius: 12,
  pillRadius: 999,
  fabRadius: 18,
} as const;

export type ShapeToken = keyof typeof shapes;
