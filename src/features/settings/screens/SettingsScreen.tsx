import { Switch } from "@expo/ui/jetpack-compose";
import { semantics } from "@expo/ui/jetpack-compose/modifiers";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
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
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { Screen } from "@/shared/ui/Screen";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { SegmentedListGroup } from "@/shared/ui/SegmentedList";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { styles } from "@/styles/features/settings/SettingsScreen.styles";
import {
  accentCheckColor,
  accentOptions,
  accentSwatch,
  getSegmentedItemRadius,
  useTheme,
  type AccentKey,
} from "@/theme";
import type { ThemeMode } from "@/theme/ThemeProvider";
import { withPrivacyWriteLock } from "@/core/database/privacyWriteLock";
import { resetPrivateVault } from "@/core/database/privateVault";
import { resetLegacyPrivateDataInPublicDatabase } from "@/core/database/vaultTransfers";
import { lockPrivateSpace } from "@/core/security/privateSpaceSession";
import { getSetting, setSetting } from "@/core/preferences/appSettingsRepository";
import {
  normalizeOpenMode,
  type LinkOpenMode,
} from "@/shared/utils/linkClassifier";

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

const OPEN_LINK_OPTIONS: {
  value: LinkOpenMode;
  label: string;
  accessibilityLabel: string;
}[] = [
  { value: "smart", label: "Smart", accessibilityLabel: "Open links smartly" },
  { value: "reader", label: "Reader", accessibilityLabel: "Open in reader" },
  { value: "browser", label: "Browser", accessibilityLabel: "Open in browser" },
];

const OPEN_LINK_HELPERS: Record<LinkOpenMode, string> = {
  smart:
    "Articles open in Reader; videos, posts, and web links open in your browser. Private links always stay in the protected Reader.",
  reader:
    "All links open in Reader when possible. Private links always stay in the protected Reader.",
  browser:
    "Public links open in your browser or native app. Private links always stay in the protected Reader.",
};

const ACCENT_SWATCH_OPTIONS: ColorSwatchOption<AccentKey>[] = accentOptions.map(
  (option) => ({
    key: option.key,
    color: accentSwatch(option.key),
    checkColor: accentCheckColor(option.key),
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
  const [openLinks, setOpenLinks] = useState<LinkOpenMode>("smart");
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
        setOpenLinks(normalizeOpenMode(value));
      })
      .catch(() => setOpenLinks("smart"));
  }, []);

  const surfaceFill = theme.colors.surfaceContainer;
  const badgeNeutralBg = theme.colors.surfaceContainerHigh;
  const badgeAccentBg = theme.colors.accentContainer;
  const badgeAccentFg = theme.colors.onAccentContainer;
  const destructiveTextColor = theme.colors.error;
  const destructiveRipple = isDark
    ? "rgba(255, 82, 82, 0.14)"
    : "rgba(198, 40, 40, 0.10)";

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
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Appearance
          </AppText>

          <SegmentedListGroup>
            <View
              style={[
                styles.segmentCard,
                styles.themeSection,
                { backgroundColor: surfaceFill },
                getSegmentedItemRadius(0, 4),
              ]}
            >
              <View style={styles.rowHeader}>
                <View
                  style={[styles.iconBadge, { backgroundColor: badgeAccentBg }]}
                >
                  <MaterialCommunityIcons
                    name="theme-light-dark"
                    size={20}
                    color={badgeAccentFg}
                  />
                </View>
                <View style={styles.themeCopy}>
                  <AppText variant="bodyLarge">Theme</AppText>
                  <AppText
                    variant="bodySmall"
                    color={theme.colors.onSurfaceVariant}
                  >
                    Light, dark, or follow the system.
                  </AppText>
                </View>
              </View>

              <SegmentedControl
                options={THEME_SEGMENT_OPTIONS}
                value={mode}
                onChange={setMode}
              />
            </View>

            <View
              style={[
                styles.segmentCard,
                styles.themeSection,
                { backgroundColor: surfaceFill },
                getSegmentedItemRadius(1, 4),
              ]}
            >
              <View style={styles.rowHeader}>
                <View
                  style={[styles.iconBadge, { backgroundColor: badgeAccentBg }]}
                >
                  <MaterialCommunityIcons
                    name="palette-outline"
                    size={20}
                    color={badgeAccentFg}
                  />
                </View>
                <View style={styles.themeCopy}>
                  <AppText variant="bodyLarge">Accent</AppText>
                  <AppText
                    variant="bodySmall"
                    color={theme.colors.onSurfaceVariant}
                  >
                    Pick an accent color.
                  </AppText>
                </View>
              </View>

              <ColorSwatchGrid
                options={ACCENT_SWATCH_OPTIONS}
                selectedKey={accent}
                onSelect={setAccent}
                swatchSize={36}
                selectedBorderColor={theme.colors.primary}
              />
            </View>

            <View
              style={[
                styles.segmentCard,
                styles.row,
                { backgroundColor: surfaceFill },
                getSegmentedItemRadius(2, 4),
              ]}
            >
              <View
                style={[styles.iconBadge, { backgroundColor: badgeNeutralBg }]}
              >
                <MaterialCommunityIcons
                  name="contrast-circle"
                  size={20}
                  color={theme.colors.onSurfaceVariant}
                />
              </View>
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

            <View
              style={[
                styles.segmentCard,
                styles.row,
                { backgroundColor: surfaceFill },
                getSegmentedItemRadius(3, 4),
              ]}
            >
              <View
                style={[styles.iconBadge, { backgroundColor: badgeNeutralBg }]}
              >
                <MaterialCommunityIcons
                  name="folder-outline"
                  size={20}
                  color={theme.colors.onSurfaceVariant}
                />
              </View>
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
          </SegmentedListGroup>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Reading
          </AppText>

          <SegmentedListGroup>
            <View
              style={[
                styles.segmentCard,
                styles.themeSection,
                { backgroundColor: surfaceFill },
                getSegmentedItemRadius(0, 1),
              ]}
            >
              <View style={styles.rowHeader}>
                <View
                  style={[styles.iconBadge, { backgroundColor: badgeAccentBg }]}
                >
                  <MaterialCommunityIcons
                    name="book-open-page-variant-outline"
                    size={20}
                    color={badgeAccentFg}
                  />
                </View>
                <View style={styles.themeCopy}>
                  <AppText variant="bodyLarge">Open links in</AppText>
                  <AppText
                    variant="bodySmall"
                    color={theme.colors.onSurfaceVariant}
                  >
                    Choose where saved links open.
                  </AppText>
                </View>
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

              <AppText
                variant="bodySmall"
                color={theme.colors.onSurfaceVariant}
                style={{ lineHeight: 18 }}
              >
                {OPEN_LINK_HELPERS[openLinks]}
              </AppText>
            </View>
          </SegmentedListGroup>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Privacy &amp; security
          </AppText>

          <SegmentedListGroup>
            <InfoNoteRow
              icon="shield-lock-outline"
              text="Locked folders: lock folders from their menu. Private data stays in a secured vault."
              radius={getSegmentedItemRadius(0, 2)}
            />
            <InfoNoteRow
              icon="lock-outline"
              text="Session lock: private folders lock when you leave the app."
              radius={getSegmentedItemRadius(1, 2)}
            />
          </SegmentedListGroup>

          <ExpressivePressable
            accessibilityRole="button"
            accessibilityLabel="Reset private vault"
            rippleVariant="circular"
            rippleColor={destructiveRipple}
            onPress={() => {
              setResetErrorMessage(null);
              setResetDialogPhase("confirm");
            }}
            style={[
              styles.destructiveButton,
              {
                backgroundColor: surfaceFill,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: isDark
                  ? "rgba(255, 255, 255, 0.08)"
                  : "rgba(0, 0, 0, 0.06)",
              },
            ]}
          >
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={18}
              color={destructiveTextColor}
            />
            <AppText
              variant="labelLarge"
              color={destructiveTextColor}
              style={{ fontWeight: "700" }}
            >
              Reset private vault
            </AppText>
          </ExpressivePressable>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Your data
          </AppText>

          <SegmentedListGroup>
            <ExpressivePressable
              onPress={() => router.push("/backup")}
              accessibilityRole="button"
              accessibilityLabel="Import and export. Back up or restore your public library."
              style={[
                styles.segmentCard,
                { backgroundColor: surfaceFill },
                getSegmentedItemRadius(0, 2),
              ]}
            >
              <InfoRow
                icon="database-outline"
                title="Import & export"
                description="Back up or restore your public library."
                action
              />
            </ExpressivePressable>

            <InfoNoteRow
              icon="information-outline"
              text="Local-first storage: your library stays on this device."
              radius={getSegmentedItemRadius(1, 2)}
            />
          </SegmentedListGroup>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            About
          </AppText>

          <SegmentedListGroup>
            <View
              style={[
                styles.segmentCard,
                { backgroundColor: surfaceFill },
                getSegmentedItemRadius(0, 1),
              ]}
            >
              <InfoRow
                icon="paperclip"
                title={`Paperclip ${version}`}
                description="A local-first library for links worth keeping."
                monochromeIcon
              />
            </View>
          </SegmentedListGroup>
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
  accent?: boolean;
  monochromeIcon?: boolean;
};

function InfoRow({
  icon,
  title,
  description,
  action = false,
  accent = false,
  monochromeIcon = false,
}: InfoRowProps) {
  const { theme, isDark } = useTheme();
  const useAccent = (action || accent) && !monochromeIcon;
  const iconColor = monochromeIcon
    ? isDark
      ? "#FFFFFF"
      : "#111111"
    : useAccent
      ? theme.colors.onAccentContainer
      : theme.colors.onSurfaceVariant;

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${title}. ${description}`}
    >
      <View
        style={[
          styles.iconBadge,
          {
            backgroundColor: useAccent
              ? theme.colors.accentContainer
              : theme.colors.surfaceContainerHigh,
          },
        ]}
      >
        <MaterialCommunityIcons
          name={icon}
          size={20}
          color={iconColor}
        />
      </View>
      <View style={styles.rowCopy}>
        <AppText
          variant="bodyLarge"
          style={action ? { fontVariant: ["tabular-nums"] } : undefined}
        >
          {title}
        </AppText>
        <AppText
          variant="bodySmall"
          color={theme.colors.onSurfaceVariant}
          style={{ fontVariant: ["tabular-nums"] }}
        >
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

type InfoNoteRowProps = {
  icon: IconName;
  text: string;
  radius: ReturnType<typeof getSegmentedItemRadius>;
};

function InfoNoteRow({ icon, text, radius }: InfoNoteRowProps) {
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.segmentCard,
        styles.row,
        { backgroundColor: theme.colors.surfaceContainer },
        radius,
      ]}
    >
      <View
        style={[
          styles.noteBadge,
          { backgroundColor: theme.colors.surfaceContainerHigh },
        ]}
      >
        <MaterialCommunityIcons
          name={icon}
          size={16}
          color={theme.colors.onSurfaceVariant}
        />
      </View>
      <AppText
        variant="bodySmall"
        color={theme.colors.onSurfaceVariant}
        style={styles.noteText}
      >
        {text}
      </AppText>
    </View>
  );
}
