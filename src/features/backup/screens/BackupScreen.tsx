import { useState } from "react";
import { useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { formatExportError } from "@/features/backup/services/backupFormat";
import {
  applyBackup,
  exportLibraryBackup,
  pickBackupFile,
  type BackupSummary,
  type PickedBackup,
} from "@/features/backup/services/backupService";
import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";
import { navigateBack } from "@/shared/navigation/navigateBack";
import { AppDialog } from "@/shared/ui/AppDialog";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { Screen } from "@/shared/ui/Screen";
import { SegmentedListGroup } from "@/shared/ui/SegmentedList";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/features/backup/BackupScreen.styles";
import { getSegmentedItemRadius, useTheme } from "@/theme";

export function BackupScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const audioInset = useReaderAudioInset();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState<PickedBackup | null>(null);

  const handleExport = async () => {
    setBusy(true);
    setStatus(null);

    try {
      const summary = await exportLibraryBackup();
      setStatus(
        summary
          ? `Exported ${summary.bookmarks} links and ${summary.folders} folders.`
          : "Export cancelled."
      );
    } catch (error) {
      console.warn("[backup-export]", error);
      setStatus(formatExportError(error));
    } finally {
      setBusy(false);
    }
  };

  const handlePickImport = async () => {
    setBusy(true);
    setStatus(null);

    try {
      const picked = await pickBackupFile();
      if (picked) {
        setPending(picked);
      }
    } catch (error) {
      console.warn("Could not read the backup file.", error);
      setStatus(
        error instanceof Error ? error.message : "This backup could not be read."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pending) {
      return;
    }

    setBusy(true);
    try {
      const summary = await applyBackup(pending.document);
      setPending(null);
      setStatus(formatImportSummary(summary));
    } catch (error) {
      console.warn("Could not import the backup.", error);
      setStatus("Import failed. Your existing library was not replaced.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <TopAppBar
        title="Import & export"
        icon="database-outline"
        onBack={() => navigateBack(router)}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: audioInset + insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <SegmentedListGroup>
          <View
            style={[
              styles.heroCard,
              { backgroundColor: theme.colors.accentContainer },
              getSegmentedItemRadius(0, 2),
            ]}
          >
            <View style={styles.heroHeader}>
              <View
                style={[
                  styles.heroBadge,
                  { backgroundColor: theme.colors.surface },
                ]}
              >
                <MaterialCommunityIcons
                  name="shield-check-outline"
                  size={24}
                  color={theme.colors.onAccentContainer}
                />
              </View>
              <View style={styles.heroCopy}>
                <AppText
                  variant="titleMedium"
                  color={theme.colors.onAccentContainer}
                  style={{ fontWeight: "700" }}
                >
                  Public library only
                </AppText>
                <AppText
                  variant="bodySmall"
                  color={theme.colors.onAccentContainer}
                >
                  Locked folders and their links are excluded.
                </AppText>
              </View>
            </View>
            <AppText
              variant="bodySmall"
              color={theme.colors.onAccentContainer}
              style={{ lineHeight: 19 }}
            >
              A versioned JSON backup includes folders, links, notes, favorites,
              highlights, and cached preview images.
            </AppText>
          </View>

          <View
            style={[
              styles.infoRow,
              { backgroundColor: theme.colors.surfaceContainer },
              getSegmentedItemRadius(1, 2),
            ]}
          >
            <View
              style={[
                styles.infoBadge,
                { backgroundColor: theme.colors.surfaceContainerHigh },
              ]}
            >
              <MaterialCommunityIcons
                name="database-sync-outline"
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
            </View>
            <AppText
              variant="bodySmall"
              color={theme.colors.onSurfaceVariant}
              style={styles.infoText}
            >
              Import merges by ID: existing links and folder-name conflicts are
              skipped, and new links without a matching folder go to
              Uncategorized. Your library is changed only after the whole file
              validates.
            </AppText>
          </View>
        </SegmentedListGroup>

        <View style={styles.actions}>
          <Button
            label={busy ? "Working…" : "Export backup"}
            onPress={() => {
              void handleExport();
            }}
            loading={busy}
            disabled={busy}
          />
          <Button
            label="Import backup"
            variant="tonal"
            onPress={() => {
              void handlePickImport();
            }}
            disabled={busy}
          />
        </View>

        {status ? (
          <View
            style={[
              styles.statusCard,
              { backgroundColor: theme.colors.surfaceContainerHigh },
            ]}
            accessibilityLiveRegion="polite"
          >
            <MaterialCommunityIcons
              name="information-outline"
              size={20}
              color={theme.colors.primary}
            />
            <AppText
              variant="bodyMedium"
              color={theme.colors.onSurface}
              style={styles.statusText}
            >
              {status}
            </AppText>
          </View>
        ) : null}
      </ScrollView>

      <AppDialog
        visible={pending !== null}
        onRequestClose={() => setPending(null)}
        icon="database-import-outline"
        tone="accent"
        title="Import this backup?"
        description={
          pending
            ? `${pending.counts.bookmarks} links, ${pending.counts.folders} folders, and ${pending.counts.images} preview images will be merged.`
            : undefined
        }
        actions={
          <>
            <Button
              label="Import"
              onPress={() => {
                void handleConfirmImport();
              }}
              loading={busy}
              disabled={busy}
            />
            <Button
              label="Cancel"
              variant="subtle"
              onPress={() => setPending(null)}
              disabled={busy}
            />
          </>
        }
      />
    </Screen>
  );
}

function formatImportSummary(summary: BackupSummary): string {
  return `Imported ${summary.bookmarks} links, ${summary.folders} folders, and ${summary.images} preview images.`;
}
