import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeInDown, FadeOutDown } from "react-native-reanimated";

import type { ReaderBackground } from "@/features/reader/hooks/useReaderPreferences";
import {
  annotationTints,
  highlightSwatches,
  highlightTints,
  type HighlightColor,
} from "@/features/reader/services/annotationService";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";

type ReaderHighlightToolbarProps = {
  mode: "selection" | "edit";
  background: ReaderBackground;
  activeColor: HighlightColor;
  copied: boolean;
  reduceMotion: boolean;
  onSelectColor: (color: HighlightColor) => void;
  onHighlight?: () => void;
  onCopy: () => void;
  onEditNote?: () => void;
  onRemove?: () => void;
  onDismiss: () => void;
};

const COLORS = Object.keys(highlightTints) as HighlightColor[];

type DockedPalette = {
  surface: string;
  border: string;
  divider: string;
  text: string;
  muted: string;
  buttonBg: string;
  buttonBorder: string;
  danger: string;
  dangerBg: string;
  activeTextOnTint: string;
};

function getDockedPalette(background: ReaderBackground): DockedPalette {
  switch (background) {
    case "black":
      return {
        surface: "#121210",
        border: "#2A2B27",
        divider: "#2A2B27",
        text: "#E8E5DD",
        muted: "rgba(232,229,221,0.62)",
        buttonBg: "#1F201D",
        buttonBorder: "#343631",
        danger: "#FF5252",
        dangerBg: "rgba(255, 82, 82, 0.14)",
        activeTextOnTint: "#F7F6F2",
      };
    case "grey":
      return {
        surface: "#242527",
        border: "#3A3B3F",
        divider: "#3A3B3F",
        text: "#ECE9E4",
        muted: "#B9B4AD",
        buttonBg: "#313337",
        buttonBorder: "#45474D",
        danger: "#FF5252",
        dangerBg: "rgba(255, 82, 82, 0.14)",
        activeTextOnTint: "#F7F6F2",
      };
    case "sepia":
      return {
        surface: "#ECE2CC",
        border: "#D5C8AD",
        divider: "#D5C8AD",
        text: "#3B3023",
        muted: "#6E5E4A",
        buttonBg: "#F7F0E2",
        buttonBorder: "#D2C4A8",
        danger: "#C62828",
        dangerBg: "rgba(198, 40, 40, 0.10)",
        activeTextOnTint: "#231B12",
      };
    case "white":
    default:
      return {
        surface: "#F6F4EF",
        border: "#E1DCD2",
        divider: "#E1DCD2",
        text: "#1B1B1B",
        muted: "#5D5A57",
        buttonBg: "#FFFFFF",
        buttonBorder: "#DCD6CC",
        danger: "#C62828",
        dangerBg: "rgba(198, 40, 40, 0.10)",
        activeTextOnTint: "#1B1916",
      };
  }
}

/**
 * Docked bottom highlight toolbar rendered outside the WebView so taps respond
 * immediately without competing with Android's floating text selection menu.
 * Supports both new-selection creation and existing-highlight editing.
 */
export function ReaderHighlightToolbar({
  mode,
  background,
  activeColor,
  copied,
  reduceMotion,
  onSelectColor,
  onHighlight,
  onCopy,
  onEditNote,
  onRemove,
  onDismiss,
}: ReaderHighlightToolbarProps) {
  const isDark = background === "grey" || background === "black";
  const palette = getDockedPalette(background);
  const tints = annotationTints(isDark);
  const activeTint = tints[activeColor];

  return (
    <Animated.View
      entering={
        reduceMotion
          ? undefined
          : FadeInDown.duration(130).easing(Easing.out(Easing.cubic))
      }
      exiting={
        reduceMotion
          ? undefined
          : FadeOutDown.duration(130).easing(Easing.out(Easing.cubic))
      }
      style={[
        styles.container,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
        },
      ]}
      accessibilityRole="toolbar"
      accessibilityLabel={
        mode === "edit" ? "Edit highlight actions" : "Text selection actions"
      }
    >
      <View style={styles.row}>
        <View style={styles.swatches}>
          {COLORS.map((key) => {
            const selected = key === activeColor;
            const swatch = highlightSwatches[key];
            return (
              <ExpressivePressable
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={`${key} highlight color`}
                accessibilityState={{ checked: selected }}
                hitSlop={6}
                onPress={() => onSelectColor(key)}
                rippleVariant="circular"
                rippleColor={palette.text}
                style={styles.swatchTarget}
              >
                <View
                  style={[
                    styles.swatchRing,
                    {
                      borderColor: selected ? palette.text : "transparent",
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.swatchDot,
                      {
                        backgroundColor: swatch.background,
                        borderColor: swatch.border,
                      },
                    ]}
                  />
                </View>
              </ExpressivePressable>
            );
          })}
        </View>

        <View
          style={[styles.divider, { backgroundColor: palette.divider }]}
        />

        <View style={styles.actions}>
          {mode === "selection" ? (
            <ExpressivePressable
              accessibilityRole="button"
              accessibilityLabel={`Highlight selected text in ${activeColor}`}
              hitSlop={4}
              onPress={onHighlight}
              rippleVariant="circular"
              onContainerColor={palette.activeTextOnTint}
              style={[
                styles.primaryButton,
                {
                  backgroundColor: activeTint.background,
                  borderColor: activeTint.border,
                },
              ]}
            >
              <MaterialCommunityIcons
                name="marker"
                size={16}
                color={palette.activeTextOnTint}
              />
              <Text
                style={[
                  styles.primaryLabel,
                  { color: palette.activeTextOnTint },
                ]}
              >
                Highlight
              </Text>
            </ExpressivePressable>
          ) : null}

          <ExpressivePressable
            accessibilityRole="button"
            accessibilityLabel={copied ? "Copied text" : "Copy text"}
            hitSlop={4}
            onPress={onCopy}
            rippleVariant="circular"
            onContainerColor={palette.text}
            style={[
              styles.iconAction,
              {
                backgroundColor: palette.buttonBg,
                borderColor: palette.buttonBorder,
              },
            ]}
          >
            <MaterialCommunityIcons
              name={copied ? "check" : "content-copy"}
              size={18}
              color={palette.text}
            />
          </ExpressivePressable>

          {mode === "edit" && onEditNote ? (
            <ExpressivePressable
              accessibilityRole="button"
              accessibilityLabel="Edit highlight note"
              hitSlop={4}
              onPress={onEditNote}
              rippleVariant="circular"
              onContainerColor={palette.text}
              style={[
                styles.iconAction,
                {
                  backgroundColor: palette.buttonBg,
                  borderColor: palette.buttonBorder,
                },
              ]}
            >
              <MaterialCommunityIcons
                name="note-text-outline"
                size={18}
                color={palette.text}
              />
            </ExpressivePressable>
          ) : null}

          {mode === "edit" && onRemove ? (
            <ExpressivePressable
              accessibilityRole="button"
              accessibilityLabel="Remove highlight"
              hitSlop={4}
              onPress={onRemove}
              rippleVariant="circular"
              rippleColor={palette.dangerBg}
              style={[
                styles.iconAction,
                {
                  backgroundColor: palette.buttonBg,
                  borderColor: palette.buttonBorder,
                },
              ]}
            >
              <MaterialCommunityIcons
                name="trash-can-outline"
                size={18}
                color={palette.danger}
              />
            </ExpressivePressable>
          ) : null}

          <ExpressivePressable
            accessibilityRole="button"
            accessibilityLabel="Close highlight bar"
            hitSlop={4}
            onPress={onDismiss}
            rippleVariant="circular"
            onContainerColor={palette.text}
            style={styles.closeButton}
          >
            <MaterialCommunityIcons
              name="close"
              size={20}
              color={palette.muted}
            />
          </ExpressivePressable>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    minHeight: 48,
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
  },
  swatches: {
    flexDirection: "row",
    alignItems: "center",
  },
  swatchTarget: {
    width: 32,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchRing: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.75,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
  },
  divider: {
    width: 1,
    height: 22,
    marginHorizontal: 4,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  primaryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  primaryLabel: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "600",
  },
  iconAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});
