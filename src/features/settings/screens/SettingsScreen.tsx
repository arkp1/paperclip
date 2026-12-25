import { Switch } from "@expo/ui/jetpack-compose";
import { semantics } from "@expo/ui/jetpack-compose/modifiers";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppDialog } from "@/shared/ui/AppDialog";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { styles as dialogStyles } from "@/styles/shared/ui/AppDialog.styles";
import {
  ColorSwatchGrid,
  type ColorSwatchOption,
} from "@/shared/ui/ColorSwatchGrid";
import { useFloatingNavigationInset } from "@/shared/ui/FloatingBottomNavigation";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { MaterialHost } from "@/shared/ui/MaterialHost";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { Screen } from "@/shared/ui/Screen";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { styles } from "@/styles/features/settings/SettingsScreen.styles";
import {
  accentOptions,
  accentSwatch,
  useTheme,
  type AccentKey,
} from "@/theme";
import type { ThemeMode } from "@/theme/ThemeProvider";
import { withPrivacyWriteLock } from "@/core/database/privacyWriteLock";
import { resetPrivateVault } from "@/core/database/privateVault";
import { resetLegacyPrivateDataInPublicDatabase } from "@/core/database/vaultTransfers";
import { lockPrivateSpace } from "@/core/security/privateSpaceSession";
import { getSetting, setSetting } from "@/core/preferences/appSettingsRepository";

const THEME_OPTIONS: { label: string; mode: ThemeMode }[] = [
  { label: "System", mode: "system" },
  { label: "Light", mode: "light" },
  { label: "Dark", mode: "dark" },
];

const THEME_SEGMENT_OPTIONS = THEME_OPTIONS.map((option) => ({
  value: option.mode,
  label: option.label,
  accessibilityLabel: `${option.label} theme`,
}));

const OPEN_LINK_OPTIONS = [
  { value: "reader" as const, label: "Reader", accessibilityLabel: "Open in reader" },
  { value: "browser" as const, label: "Browser", accessibilityLabel: "Open in browser" },
];

const ACCENT_SWATCH_OPTIONS: ColorSwatchOption<AccentKey>[] = accentOptions.map(
  (option) => ({
    key: option.key,
    color: accentSwatch(option.key),
    accessibilityLabel: `${option.label} accent`,
  })
);

export function SettingsScreen() {
  const {
    theme,
    isDark,
    mode,
    setMode,
    accent,
    setAccent,
    amoled,
    setAmoled,
    folderTonal,
    setFolderTonal,
  } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomInset = useFloatingNavigationInset();
  const contentBottomPadding = Math.max(bottomInset + 24, insets.bottom + 120);
  const version = Constants.expoConfig?.version ?? "1.0.0";
  const [openLinks, setOpenLinks] = useState<"reader" | "browser">("reader");
  const [resetDialogPhase, setResetDialogPhase] = useState<
    "closed" | "confirm" | "done" | "error"
  >("closed");
  const [displayedResetPhase, setDisplayedResetPhase] = useState<
    "confirm" | "done" | "error"
  >("confirm");
  const [resetting, setResetting] = useState(false);
  const [resetErrorMessage, setResetErrorMessage] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (resetDialogPhase !== "closed") {
      setDisplayedResetPhase(resetDialogPhase);
    }
  }, [resetDialogPhase]);

  const handleCloseResetDialog = () => {
    if (resetting) {
      return;
    }
    setResetDialogPhase("closed");
  };

  const handleResetDialogDismiss = () => {
    setResetErrorMessage(null);
    setDisplayedResetPhase("confirm");
  };

  const handleConfirmVaultReset = async () => {
    if (resetting) {
      return;
    }
    setResetting(true);
    setResetErrorMessage(null);
    let resetError: unknown = null;

    try {
      await withPrivacyWriteLock(async () => {
        await resetPrivateVault();
      });
    } catch (error: unknown) {
      resetError = error;
      console.warn("[vault-reset] vault", error);
    } finally {
      lockPrivateSpace();
    }

    try {
      await resetLegacyPrivateDataInPublicDatabase();
    } catch (error: unknown) {
      if (!resetError) {
        resetError = error;
      }
      console.warn("[vault-reset] legacy", error);
    }

    setResetting(false);
    if (resetError) {
      setResetErrorMessage(
        __DEV__ && resetError instanceof Error
          ? `Some private data may remain. Retry the reset. ${resetError.message}`
          : "Some private data may remain. Retry the reset."
      );
      setResetDialogPhase("error");
      return;
    }

    setResetDialogPhase("done");
  };

  useEffect(() => {
    void getSetting("reader_open_links")
      .then((value) => {
        setOpenLinks(value === "browser" ? "browser" : "reader");
      })
      .catch(() => setOpenLinks("reader"));
  }, []);

  const isAmoled = amoled && isDark;
  const cardBorderColor = isAmoled
    ? "rgba(255, 255, 255, 0.11)"
    : theme.colors.outlineVariant;
  const dividerColor = isAmoled
    ? "rgba(255, 255, 255, 0.11)"
    : theme.colors.outlineVariant;
  const destructiveTextColor = isDark ? "#EC9C93" : "#B8423A";
  const destructiveBgColor = isDark
    ? "rgba(184, 66, 58, 0.16)"
    : "rgba(184, 66, 58, 0.09)";
  const destructiveBorderColor = isDark
    ? "rgba(236, 156, 147, 0.28)"
    : "rgba(184, 66, 58, 0.28)";

  return (
    <Screen>
      <TopAppBar title="Settings" icon="cog-outline" />

      <View style={styles.subtitle}>
        <AppText variant="bodyMedium" color={theme.colors.onSurfaceVariant}>
          Make Paperclip feel like yours.
        </AppText>
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: contentBottomPadding },
        ]}
      >
        <View style={styles.section}>
          <AppText variant="eyebrow" color={theme.colors.primary}>
            Appearance
          </AppText>

          <View style={[styles.group, { borderColor: cardBorderColor }]}>
            <View
              style={[
                styles.themeSection,
                styles.rowBorder,
                { borderBottomColor: dividerColor },
              ]}
            >
              <View style={styles.themeCopy}>
                <AppText variant="bodyLarge">Theme</AppText>
                <AppText
                  variant="bodySmall"
                  color={theme.colors.onSurfaceVariant}
                >
                  Light, dark, or follow the system.
                </AppText>
              </View>

              <SegmentedControl
                options={THEME_SEGMENT_OPTIONS}
                value={mode}
                onChange={setMode}
              />
            </View>

            <View
              style={[
                styles.themeSection,
                styles.rowBorder,
                { borderBottomColor: dividerColor },
              ]}
            >
              <View style={styles.themeCopy}>
                <AppText variant="bodyLarge">Accent</AppText>
                <AppText
                  variant="bodySmall"
                  color={theme.colors.onSurfaceVariant}
                >
                  Pick an accent color.
                </AppText>
              </View>

              <ColorSwatchGrid
                options={ACCENT_SWATCH_OPTIONS}
                selectedKey={accent}
                onSelect={setAccent}
                swatchSize={38}
              />
            </View>

            <View
              style={[
                styles.row,
                styles.rowBorder,
                { borderBottomColor: dividerColor },
              ]}
            >
              <View style={styles.rowCopy}>
                <AppText variant="bodyLarge">AMOLED black</AppText>
                <AppText
                  variant="bodySmall"
                  color={theme.colors.onSurfaceVariant}
                >
                  Use pure black in dark mode.
                </AppText>
              </View>
              <MaterialHost matchContents>
                <Switch
                  value={amoled}
                  onCheckedChange={setAmoled}
                  modifiers={[
                    semantics({
                      contentDescription: "AMOLED black background",
                    }),
                  ]}
                />
              </MaterialHost>
            </View>

            <View style={styles.row}>
              <View style={styles.rowCopy}>
                <AppText variant="bodyLarge">Folder accent</AppText>
                <AppText
                  variant="bodySmall"
                  color={theme.colors.onSurfaceVariant}
                >
                  Tint folder cards with their color.
                </AppText>
              </View>
              <MaterialHost matchContents>
                <Switch
                  value={folderTonal}
                  onCheckedChange={setFolderTonal}
                  modifiers={[
                    semantics({ contentDescription: "Tonal folder cards" }),
                  ]}
                />
              </MaterialHost>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <AppText variant="eyebrow" color={theme.colors.primary}>
            Reading
          </AppText>

          <View
            style={[
              styles.group,
              styles.themeSection,
              { borderColor: cardBorderColor },
            ]}
          >
            <View style={styles.themeCopy}>
              <AppText variant="bodyLarge">Open links in</AppText>
              <AppText
                variant="bodySmall"
                color={theme.colors.onSurfaceVariant}
              >
                Private links always use the protected reader.
              </AppText>
            </View>

            <SegmentedControl
              options={OPEN_LINK_OPTIONS}
              value={openLinks}
              onChange={(option) => {
                const previous = openLinks;
                setOpenLinks(option);
                void setSetting("reader_open_links", option).catch(() => {
                  setOpenLinks(previous);
                });
              }}
            />
          </View>
        </View>

        <View style={styles.section}>
          <AppText variant="eyebrow" color={theme.colors.primary}>
            Privacy &amp; security
          </AppText>

          <View style={styles.infoNotes}>
            <InfoNote
              icon="shield-lock-outline"
              text="Locked folders: lock folders from their menu. Private data stays in a secured vault."
            />
            <InfoNote
              icon="lock-outline"
              text="Session lock: private folders lock when you leave the app."
            />
          </View>

          <ScalePressable
            accessibilityRole="button"
            accessibilityLabel="Reset private vault"
            scaleTo={0.985}
            onPress={() => {
              setResetErrorMessage(null);
              setResetDialogPhase("confirm");
            }}
            style={[
              styles.destructiveButton,
              {
                backgroundColor: destructiveBgColor,
                borderColor: destructiveBorderColor,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={18}
              color={destructiveTextColor}
            />
            <AppText variant="labelLarge" color={destructiveTextColor}>
              Reset private vault
            </AppText>
          </ScalePressable>
        </View>

        <View style={styles.section}>
          <AppText variant="eyebrow" color={theme.colors.primary}>
            Your data
          </AppText>

          <View style={[styles.group, { borderColor: cardBorderColor }]}>
            <ScalePressable
              onPress={() => router.push("/backup")}
              scaleTo={0.99}
              accessibilityRole="button"
              accessibilityLabel="Import and export. Back up or restore your public library."
            >
              <InfoRow
                icon="database-outline"
                title="Import & export"
                description="Back up or restore your public library."
                action
              />
            </ScalePressable>
          </View>

          <InfoNote
            icon="information-outline"
            text="Local-first storage: your library stays on this device."
          />
        </View>

        <View style={styles.section}>
          <AppText variant="eyebrow" color={theme.colors.primary}>
            About
          </AppText>

          <View style={[styles.group, { borderColor: cardBorderColor }]}>
            <InfoRow
              icon="paperclip"
              title={`Paperclip ${version}`}
              description="A local-first library for links worth keeping."
            />
          </View>
        </View>
      </ScrollView>

      <AppDialog
        visible={resetDialogPhase !== "closed"}
        onDismiss={handleResetDialogDismiss}
        onRequestClose={handleCloseResetDialog}
        icon={
          displayedResetPhase === "done"
            ? "shield-check-outline"
            : "shield-alert-outline"
        }
        tone={displayedResetPhase === "done" ? "accent" : "destructive"}
        title={
          displayedResetPhase === "done"
            ? "Private vault reset"
            : displayedResetPhase === "error"
              ? "Reset incomplete"
              : "Reset private vault?"
        }
        description={
          displayedResetPhase === "done"
            ? "The encrypted private vault and legacy private data were removed."
            : displayedResetPhase === "error"
              ? (resetErrorMessage ??
                "Some private data may remain. Retry the reset.")
              : "This permanently deletes every private folder, saved link, article, annotation, and preview. Public data is not affected."
        }
        actions={
          displayedResetPhase === "confirm" || displayedResetPhase === "error" ? (
            <View style={dialogStyles.actionsRow}>
              <View style={dialogStyles.actionCell}>
                <Button
                  label="Cancel"
                  variant="subtle"
                  disabled={resetting}
                  onPress={handleCloseResetDialog}
                />
              </View>
              <View style={dialogStyles.actionCell}>
                <Button
                  label={displayedResetPhase === "error" ? "Retry" : "Reset vault"}
                  variant="destructive"
                  loading={resetting}
                  disabled={resetting}
                  onPress={() => {
                    void handleConfirmVaultReset();
                  }}
                />
              </View>
            </View>
          ) : (
            <Button
              label="Done"
              variant="filled"
              onPress={handleCloseResetDialog}
            />
          )
        }
      />
    </Screen>
  );
}

type InfoRowProps = {
  icon: IconName;
  title: string;
  description: string;
  action?: boolean;
};

function InfoRow({ icon, title, description, action = false }: InfoRowProps) {
  const { theme } = useTheme();

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${title}. ${description}`}
    >
      <MaterialCommunityIcons
        name={icon}
        size={22}
        color={action ? theme.colors.primary : theme.colors.onSurfaceVariant}
      />
      <View style={styles.rowCopy}>
        <AppText variant="bodyLarge">{title}</AppText>
        <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
          {description}
        </AppText>
      </View>
      {action ? (
        <MaterialCommunityIcons
          name="chevron-right"
          size={22}
          color={theme.colors.primary}
        />
      ) : null}
    </View>
  );
}

type InfoNoteProps = {
  icon: IconName;
  text: string;
};

function InfoNote({ icon, text }: InfoNoteProps) {
  const { theme } = useTheme();

  return (
    <View style={styles.infoNoteRow}>
      <MaterialCommunityIcons
        name={icon}
        size={15}
        color={theme.colors.onSurfaceVariant}
        style={styles.infoNoteIcon}
      />
      <AppText
        variant="bodySmall"
        color={theme.colors.onSurfaceVariant}
        style={styles.infoNoteText}
      >
        {text}
      </AppText>
    </View>
  );
}
