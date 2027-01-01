import { memo } from "react";
import { ScrollView, View } from "react-native";

import { PaperFolderIcon } from "@/features/folders/components/PaperFolderIcon";
import type { Folder } from "@/features/folders/types";
import { AppDialog } from "@/shared/ui/AppDialog";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/features/folders/FolderPickerDialog.styles";
import {
  folderTone,
  pickFolderColorKey,
  useTheme,
  type FolderColorKey,
} from "@/theme";

type FolderPickerDialogProps = {
  visible: boolean;
  folders: Folder[];
  selectedFolderId: string | null;
  onSelect: (folderId: string | null) => void;
  onClose: () => void;
};

export function FolderPickerDialog({
  visible,
  folders,
  selectedFolderId,
  onSelect,
  onClose,
}: FolderPickerDialogProps) {
  return (
    <AppDialog
      visible={visible}
      presentation="bottom"
      onRequestClose={onClose}
      title="Save to folder"
      description="Choose where this link should live. Uncategorized is the default."
      actions={<Button label="Done" variant="tonal" onPress={onClose} />}
    >
      <FolderPickerContent
        folders={folders}
        selectedFolderId={selectedFolderId}
        onSelect={(folderId) => {
          onSelect(folderId);
          onClose();
        }}
      />
    </AppDialog>
  );
}

type FolderPickerContentProps = {
  folders: Folder[];
  selectedFolderId: string | null;
  onSelect: (folderId: string | null) => void;
};

export function FolderPickerContent({
  folders,
  selectedFolderId,
  onSelect,
}: FolderPickerContentProps) {
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
      <FolderRow
        title="Uncategorized"
        subtitle="No folder"
        colorKey="marigold"
        selected={selectedFolderId === null}
        onPress={() => onSelect(null)}
      />

      {folders.map((folder) => {
        const colorKey = folder.colorKey ?? pickFolderColorKey(folder.id);
        const isLocked = folder.isPrivate;

        return (
          <FolderRow
            key={folder.id}
            title={folder.name}
            subtitle={
              isLocked
                ? "Locked private folder"
                : `${folder.bookmarkCount ?? 0} saved`
            }
            colorKey={colorKey}
            iconKey={folder.iconKey}
            selected={selectedFolderId === folder.id}
            disabled={isLocked}
            onPress={() => {
              if (!isLocked) {
                onSelect(folder.id);
              }
            }}
          />
        );
      })}
    </ScrollView>
  );
}

type FolderRowProps = {
  title: string;
  subtitle: string;
  colorKey: FolderColorKey;
  iconKey?: string | null;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
};

const FolderRow = memo(function FolderRow({
  title,
  subtitle,
  colorKey,
  iconKey,
  selected,
  disabled = false,
  onPress,
}: FolderRowProps) {
  const { theme } = useTheme();
  const tone = folderTone(
    colorKey,
    theme.scheme,
    theme.colors.background,
    theme.colors.surfaceContainer
  );

  return (
    <ScalePressable
      accessibilityRole="radio"
      accessibilityLabel={`${title}. ${subtitle}.`}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      scaleTo={0.975}
      style={[
        styles.row,
        {
          borderColor: selected ? theme.colors.primary : tone.border,
          backgroundColor: selected
            ? theme.colors.primaryContainer
            : theme.colors.surfaceContainerLowest,
        },
        disabled ? styles.disabled : null,
      ]}
    >
      <PaperFolderIcon colorKey={colorKey} iconKey={iconKey} size={36} />

      <View style={styles.copy}>
        <AppText variant="titleSmall" style={{ fontWeight: "600" }}>
          {title}
        </AppText>
        <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
          {subtitle}
        </AppText>
      </View>

      <MaterialCommunityIcons
        name={disabled ? "lock-outline" : selected ? "radiobox-marked" : "radiobox-blank"}
        size={22}
        color={selected ? theme.colors.primary : theme.colors.onSurfaceVariant}
      />
    </ScalePressable>
  );
});

