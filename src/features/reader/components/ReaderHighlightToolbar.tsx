import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutUp } from "react-native-reanimated";

import type { ReaderBackground } from "@/features/reader/hooks/useReaderPreferences";
import {
  annotationTints,
  highlightTints,
  type HighlightColor,
} from "@/features/reader/services/annotationService";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { spacing } from "@/theme";

type ReaderHighlightToolbarProps = {
  background: ReaderBackground;
  top: number;
  activeColor: HighlightColor;
  isFullParagraph: boolean;
  wordCount: number;
  copied: boolean;
  reduceMotion: boolean;
  onSelectColor: (color: HighlightColor) => void;
  onHighlight: () => void;
  onCopy: () => void;
  onSelectParagraph: () => void;
  onDismiss: () => void;
};

const COLORS = Object.keys(highlightTints) as HighlightColor[];

type ToolbarPalette = {
  surface: string;
  border: string;
  divider: string;
  text: string;
  muted: string;
  secondaryBg: string;
  secondaryBorder: string;
  shadowOpacity: number;
  elevation: number;
  activeTextOnTint: string;
};

function getToolbarPalette(background: ReaderBackground): ToolbarPalette {
  switch (background) {
    case "black":
      return {
        surface: "#1E1F1D",
        border: "#343632",
        divider: "#2F312D",
        text: "#F2F1EC",
        muted: "#A8A69E",
        secondaryBg: "#282A27",
        secondaryBorder: "#3D403B",
        shadowOpacity: 0.45,
        elevation: 12,
        activeTextOnTint: "#F7F6F2",
      };
    case "grey":
      return {
        surface: "#2A2A2D",
        border: "#424247",
        divider: "#3A3A3F",
        text: "#F1EFEA",
        muted: "#B6B2AA",
        secondaryBg: "#343439",
        secondaryBorder: "#4A4A52",
        shadowOpacity: 0.38,
        elevation: 12,
        activeTextOnTint: "#F7F6F2",
      };
    case "sepia":
      return {
        surface: "#FBF5EA",
        border: "#D9CEBA",
        divider: "#E4DAC7",
        text: "#2E251B",
        muted: "#6E6151",
        secondaryBg: "#F2E9D8",
        secondaryBorder: "#D9CEBA",
        shadowOpacity: 0.18,
        elevation: 10,
        activeTextOnTint: "#231B12",
      };
    case "white":
    default:
      return {
        surface: "#FFFFFF",
        border: "#DDD9D1",
        divider: "#E8E4DC",
        text: "#1D1B18",
        muted: "#645E56",
        secondaryBg: "#F3F1EC",
        secondaryBorder: "#DDD9D1",
        shadowOpacity: 0.16,
        elevation: 10,
        activeTextOnTint: "#1D1B18",
      };
  }
}

/**
 * Elevated floating action bar for reader partial-text selection.
 * Uses explicit high-contrast surfaces across White, Sepia, Grey, and AMOLED Black.
 */
export function ReaderHighlightToolbar({
  background,
  top,
  activeColor,
  isFullParagraph,
  wordCount,
  copied,
  reduceMotion,
  onSelectColor,
  onHighlight,
  onCopy,
  onSelectParagraph,
  onDismiss,
}: ReaderHighlightToolbarProps) {
  const isDark = background === "grey" || background === "black";
  const palette = getToolbarPalette(background);
  const tints = annotationTints(isDark);
  const activeTint = tints[activeColor];

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(130)}
      exiting={reduceMotion ? undefined : FadeOutUp.duration(100)}
      style={[
        styles.container,
        {
          top,
          backgroundColor: palette.surface,
          borderColor: palette.border,
          shadowOpacity: palette.shadowOpacity,
          elevation: palette.elevation,
        },
      ]}
      accessibilityRole="toolbar"
      accessibilityLabel="Text selection actions"
    >
      <View style={styles.primaryRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Highlight selected text in ${activeColor}`}
          onPress={onHighlight}
          style={({ pressed }) => [
            styles.highlightButton,
            {
              backgroundColor: activeTint.background,
              borderColor: activeTint.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <MaterialCommunityIcons
            name="marker"
            size={15}
            color={palette.activeTextOnTint}
          />
          <Text
            style={[
              styles.highlightButtonLabel,
              { color: palette.activeTextOnTint },
            ]}
          >
            Highlight
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copied ? "Copied selected text" : "Copy selected text"}
          onPress={onCopy}
          style={({ pressed }) => [
            styles.secondaryButton,
            {
              backgroundColor: palette.secondaryBg,
              borderColor: palette.secondaryBorder,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={copied ? "check" : "content-copy"}
            size={15}
            color={palette.text}
          />
          <Text style={[styles.secondaryButtonLabel, { color: palette.text }]}>
            {copied ? "Copied" : "Copy"}
          </Text>
        </Pressable>

        <View
          style={[styles.separator, { backgroundColor: palette.divider }]}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss selection"
          hitSlop={6}
          onPress={onDismiss}
          style={({ pressed }) => [
            styles.closeButton,
            {
              backgroundColor: pressed ? palette.secondaryBg : "transparent",
            },
          ]}
        >
          <MaterialCommunityIcons
            name="close"
            size={18}
            color={palette.muted}
          />
        </Pressable>
      </View>

      <View style={[styles.horizontalDivider, { backgroundColor: palette.divider }]} />

      <View style={styles.secondaryRow}>
        <View style={styles.dotsRow}>
          {COLORS.map((key) => {
            const selected = key === activeColor;
            const swatch = highlightTints[key];
            return (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={`${key} highlight color`}
                accessibilityState={{ checked: selected }}
                hitSlop={4}
                onPress={() => onSelectColor(key)}
                style={[
                  styles.dotRing,
                  {
                    borderColor: selected ? palette.text : "transparent",
                  },
                ]}
              >
                <View
                  style={[
                    styles.dotFill,
                    {
                      backgroundColor: swatch.background,
                      borderColor: swatch.border,
                    },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        <View
          style={[styles.separatorSmall, { backgroundColor: palette.divider }]}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Select entire paragraph"
          onPress={onSelectParagraph}
          style={({ pressed }) => [
            styles.scopeButton,
            {
              backgroundColor: isFullParagraph
                ? palette.secondaryBg
                : "transparent",
              borderColor: isFullParagraph
                ? palette.secondaryBorder
                : palette.border,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <Text
            style={[
              styles.scopeLabel,
              { color: isFullParagraph ? palette.text : palette.muted },
            ]}
          >
            {isFullParagraph ? "Full paragraph" : "Select paragraph"}
          </Text>
        </Pressable>

        <Text
          style={[styles.hintText, { color: palette.muted }]}
          numberOfLines={1}
        >
          {wordCount === 1 ? "1 word" : `${wordCount} words`}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    alignSelf: "center",
    zIndex: 40,
    maxWidth: "94%",
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: spacing[2],
    paddingVertical: 7,
    shadowColor: "#000000",
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    gap: 6,
  },
  primaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  highlightButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  highlightButtonLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
  },
  secondaryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  secondaryButtonLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
  },
  separator: {
    width: 1,
    height: 22,
    marginHorizontal: 2,
  },
  separatorSmall: {
    width: 1,
    height: 16,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  horizontalDivider: {
    height: StyleSheet.hairlineWidth,
  },
  secondaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  dotRing: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  dotFill: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
  },
  scopeButton: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  scopeLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
  },
  hintText: {
    fontSize: 11,
    lineHeight: 14,
    marginLeft: "auto",
  },
});
