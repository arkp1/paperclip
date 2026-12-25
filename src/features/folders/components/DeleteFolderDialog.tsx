import { useEffect, useState } from "react";
import { View } from "react-native";

import { PaperFolderIcon } from "@/features/folders/components/PaperFolderIcon";
import { describeFolderError } from "@/features/folders/errors";
import type { Folder, FolderDeleteStrategy } from "@/features/folders/types";
import { AppDialog } from "@/shared/ui/AppDialog";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/features/folders/DeleteFolderDialog.styles";
import { styles as dialogStyles } from "@/styles/shared/ui/AppDialog.styles";
import { useTheme } from "@/theme";

type DeleteFolderDialogProps = {
  folder: Folder | null;
  visible: boolean;
  allowKeepBookmarks?: boolean;
  onClose: () => void;
  onConfirm: (strategy: FolderDeleteStrategy) => Promise<void>;
};

export function DeleteFolderDialog({
  folder,
  visible,
  allowKeepBookmarks = true,
  onClose,
  onConfirm,
}: DeleteFolderDialogProps) {
  const { theme, isDark, amoled } = useTheme();
  const [pendingStrategy, setPendingStrategy] = useState<FolderDeleteStrategy | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Keep the last folder rendered while the dialog animates out.
  const [displayedFolder, setDisplayedFolder] = useState<Folder | null>(folder);

  useEffect(() => {
    if (folder) {
      setDisplayedFolder(folder);
    }
  }, [folder]);

  const activeFolder = folder ?? displayedFolder;
  if (!activeFolder) {
    return null;
  }

  const hasBookmarks =
    activeFolder.bookmarkCount === null || activeFolder.bookmarkCount > 0;

  const run = async (strategy: FolderDeleteStrategy) => {
    setPendingStrategy(strategy);
    setError(null);
    if (strategy === "deleteBookmarks" || !hasBookmarks) {
      haptics.warning();
    } else {
      haptics.light();
    }

    try {
      await onConfirm(strategy);
      onClose();
    } catch (confirmError) {
      setError(describeFolderError(confirmError));
    } finally {
      setPendingStrategy(null);
    }
  };

  return (
    <AppDialog
      visible={visible}
      onRequestClose={() => {
        if (!pendingStrategy) {
          onClose();
        }
      }}
      icon="delete-outline"
      tone="destructive"
      title={`Delete “${activeFolder.name}”?`}
      description={
        hasBookmarks
          ? allowKeepBookmarks
            ? activeFolder.isPrivate
              ? "Links can stay private. Choose whether to keep them in a private folder or delete them with this folder."
              : "Choose what happens to the links in this folder. Nothing is deleted until you confirm."
            : "This folder and its links cannot be preserved by this action."
          : "This folder is empty. Deleting it cannot be undone."
      }
      contextBadge={
        <View
          style={[
            dialogStyles.contextBadge,
            {
              backgroundColor: isDark
                ? amoled
                  ? "rgba(255, 255, 255, 0.06)"
                  : "rgba(255, 255, 255, 0.07)"
                : theme.colors.surfaceContainerLow,
              borderColor: isDark
                ? "rgba(255, 255, 255, 0.1)"
                : "rgba(0, 0, 0, 0.08)",
            },
          ]}
        >
          <PaperFolderIcon
            colorKey={activeFolder.colorKey}
            iconKey={activeFolder.iconKey}
            size={20}
          />
          <AppText variant="labelLarge" numberOfLines={1} style={{ flexShrink: 1 }}>
            {activeFolder.name}
          </AppText>
          {activeFolder.bookmarkCount !== null ? (
            <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
              {`· ${activeFolder.bookmarkCount} saved`}
            </AppText>
          ) : null}
        </View>
      }
      actions={
        hasBookmarks ? (
          <>
            {allowKeepBookmarks ? (
              <View style={styles.option}>
                <Button
                  label={
                    activeFolder.isPrivate
                      ? "Keep links in Private"
                      : "Move links to Uncategorized"
                  }
                  variant="tonal"
                  onPress={() => {
                    void run("keepBookmarks");
                  }}
                  loading={pendingStrategy === "keepBookmarks"}
                  disabled={pendingStrategy !== null}
                />
                <AppText
                  variant="bodySmall"
                  color={theme.colors.onSurfaceVariant}
                  style={styles.optionHint}
                >
                  {activeFolder.isPrivate
                    ? "Every saved link stays private in “Private kept links”."
                    : "Recommended: every saved link is kept."}
                </AppText>
              </View>
            ) : null}

            <View style={styles.option}>
              <Button
                label="Delete folder and its links"
                variant="destructive"
                onPress={() => {
                  void run("deleteBookmarks");
                }}
                loading={pendingStrategy === "deleteBookmarks"}
                disabled={pendingStrategy !== null}
              />
              <AppText
                variant="bodySmall"
                color={theme.colors.onSurfaceVariant}
                style={styles.optionHint}
              >
                This permanently deletes the folder’s saved links.
              </AppText>
            </View>

            {error ? (
              <AppText
                variant="bodySmall"
                color={theme.colors.error}
                accessibilityLiveRegion="polite"
                style={styles.optionHint}
              >
                {error}
              </AppText>
            ) : null}

            <Button
              label="Cancel"
              variant="subtle"
              onPress={onClose}
              disabled={pendingStrategy !== null}
            />
          </>
        ) : (
          <>
            {error ? (
              <AppText
                variant="bodySmall"
                color={theme.colors.error}
                accessibilityLiveRegion="polite"
                style={styles.optionHint}
              >
                {error}
              </AppText>
            ) : null}
            <View style={dialogStyles.actionsRow}>
              <View style={dialogStyles.actionCell}>
                <Button
                  label="Cancel"
                  variant="subtle"
                  onPress={onClose}
                  disabled={pendingStrategy !== null}
                />
              </View>
              <View style={dialogStyles.actionCell}>
                <Button
                  label="Delete"
                  variant="destructive"
                  onPress={() => {
                    void run("keepBookmarks");
                  }}
                  loading={pendingStrategy === "keepBookmarks"}
                  disabled={pendingStrategy !== null}
                />
              </View>
            </View>
          </>
        )
      }
    />
  );
}
