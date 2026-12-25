import { useEffect, useState } from "react";

import type { Folder } from "@/features/folders/types";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { OverflowMenu } from "@/shared/ui/OverflowMenu";
import { ActionRow } from "@/shared/ui/ActionRow";

type FolderActionsDialogProps = {
  folder: Folder | null;
  visible: boolean;
  anchor: MenuAnchor | null;
  onClose: () => void;
  onRename: () => void;
  onDelete: () => void;
  onTogglePrivacy: () => void;
};

/**
 * Anchored folder overflow menu. The anchor is the measured page position of
 * the three-dot trigger so the scale origin follows the actual button.
 */
export function FolderActionsDialog({
  folder,
  visible,
  anchor,
  onClose,
  onRename,
  onDelete,
  onTogglePrivacy,
}: FolderActionsDialogProps) {
  // Keep the last folder snapshot frozen while OverflowMenu animates out so
  // labels/icons never flip to defaults during exit.
  const [displayedFolder, setDisplayedFolder] = useState<Folder | null>(folder);
  useEffect(() => {
    if (folder) {
      setDisplayedFolder(folder);
    }
  }, [folder]);
  const activeFolder = folder ?? displayedFolder;

  return (
    <OverflowMenu
      visible={visible && folder !== null}
      anchor={anchor ?? { x: 24, y: 72 }}
      onClose={onClose}
    >
      <ActionRow
        icon={activeFolder?.isPrivate ? "lock-open-outline" : "lock-outline"}
        label={activeFolder?.isPrivate ? "Remove from private" : "Make private"}
        role="menuitem"
        onPress={onTogglePrivacy}
      />
      <ActionRow icon="pencil-outline" label="Edit name & color" role="menuitem" onPress={onRename} />
      <ActionRow
        icon="delete-outline"
        label="Delete folder"
        destructive
        role="menuitem"
        onPress={onDelete}
      />
    </OverflowMenu>
  );
}
