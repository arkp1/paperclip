import type { IconName } from "@/shared/ui/icons";

export type FolderIconKey =
  | "none"
  | "code"
  | "trophy"
  | "book"
  | "film"
  | "music"
  | "bulb"
  | "globe"
  | "heart"
  | "briefcase"
  | "star";

export type FolderIconOption = {
  key: FolderIconKey;
  label: string;
  icon: IconName | null;
};

/** Curated emblems for custom PaperFolderIcon front pockets. */
export const FOLDER_ICON_OPTIONS: readonly FolderIconOption[] = [
  { key: "none", label: "Plain", icon: null },
  { key: "code", label: "Code", icon: "code-tags" },
  { key: "trophy", label: "Sports", icon: "trophy-outline" },
  { key: "book", label: "Reading", icon: "book-open-variant" },
  { key: "film", label: "Film", icon: "filmstrip" },
  { key: "music", label: "Music", icon: "music-note-outline" },
  { key: "bulb", label: "Ideas", icon: "lightbulb-outline" },
  { key: "globe", label: "Web", icon: "web" },
  { key: "heart", label: "Favorites", icon: "heart-outline" },
  { key: "briefcase", label: "Work", icon: "briefcase-outline" },
  { key: "star", label: "Star", icon: "star-outline" },
];

const ICON_MAP: Record<FolderIconKey, IconName | null> = {
  none: null,
  code: "code-tags",
  trophy: "trophy-outline",
  book: "book-open-variant",
  film: "filmstrip",
  music: "music-note-outline",
  bulb: "lightbulb-outline",
  globe: "web",
  heart: "heart-outline",
  briefcase: "briefcase-outline",
  star: "star-outline",
};

export function isFolderIconKey(value: unknown): value is FolderIconKey {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(ICON_MAP, value)
  );
}

export function normalizeFolderIconKey(value: unknown): FolderIconKey {
  return isFolderIconKey(value) ? value : "none";
}

export function resolveFolderIconName(iconKey: string | null | undefined): IconName | null {
  if (!isFolderIconKey(iconKey)) {
    return null;
  }
  return ICON_MAP[iconKey];
}
