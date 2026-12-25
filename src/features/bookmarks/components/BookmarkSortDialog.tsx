import type { BookmarkSortMode } from "@/features/bookmarks/types";
import { ActionRow } from "@/shared/ui/ActionRow";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { OverflowMenu } from "@/shared/ui/OverflowMenu";

import type { IconName } from "@/shared/ui/icons";

const SORT_OPTIONS: {
  icon: IconName;
  label: string;
  shortLabel: string;
  mode: BookmarkSortMode;
}[] = [
  {
    mode: "recent",
    icon: "sort-clock-descending-outline",
    label: "Newest first",
    shortLabel: "Newest",
  },
  {
    mode: "oldest",
    icon: "sort-clock-ascending-outline",
    label: "Oldest first",
    shortLabel: "Oldest",
  },
  {
    mode: "title",
    icon: "sort-alphabetical-ascending",
    label: "Title A–Z",
    shortLabel: "A–Z",
  },
];

export function formatBookmarkSortLabel(mode: BookmarkSortMode): string {
  return SORT_OPTIONS.find((option) => option.mode === mode)?.shortLabel ?? "Newest";
}

type BookmarkSortDialogProps = {
  visible: boolean;
  sortMode: BookmarkSortMode;
  anchor: MenuAnchor | null;
  onChange: (mode: BookmarkSortMode) => void;
  onClose: () => void;
};

/**
 * Anchored sort menu with the same Reanimated scale/fade motion as the
 * three-dot overflow menus.
 */
export function BookmarkSortDialog({
  visible,
  sortMode,
  anchor,
  onChange,
  onClose,
}: BookmarkSortDialogProps) {
  return (
    <OverflowMenu
      visible={visible}
      anchor={anchor ?? { x: 24, y: 72 }}
      onClose={onClose}
    >
      {SORT_OPTIONS.map((option) => (
        <ActionRow
          key={option.mode}
          icon={option.icon}
          label={option.label}
          role="menuitem"
          selected={sortMode === option.mode}
          onPress={() => {
            onChange(option.mode);
            onClose();
          }}
        />
      ))}
    </OverflowMenu>
  );
}
