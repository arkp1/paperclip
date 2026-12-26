import { useEffect } from "react";
import { ScrollView, View } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import {
  readerFontFamily,
  readerPalette,
  type ReaderBackground,
  type ReaderFont,
  type ReaderPreferences,
  type ReaderAlign,
  type ReaderWidth,
} from "@/features/reader/hooks/useReaderPreferences";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppDialog } from "@/shared/ui/AppDialog";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { IconButton } from "@/shared/ui/IconButton";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { SegmentedListGroup } from "@/shared/ui/SegmentedList";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/features/reader/ReaderSettingsSheet.styles";
import { getSegmentedItemRadius, shapes, useTheme } from "@/theme";

type ReaderSettingsSheetProps = {
  visible: boolean;
  preferences: ReaderPreferences;
  onClose: () => void;
  onFontChange: (font: ReaderFont) => void;
  onFontSizeChange: (size: number) => void;
  onLineHeightChange: (lineHeight: number) => void;
  onParagraphSpacingChange: (spacing: number) => void;
  onWidthChange: (width: ReaderWidth) => void;
  onAlignChange: (align: ReaderAlign) => void;
  onBackgroundChange: (background: ReaderBackground) => void;
  onPaginateChange: (paginate: boolean) => void;
};

const FONTS: { key: ReaderFont; label: string }[] = [
  { key: "sans", label: "Sans" },
  { key: "serif", label: "Serif" },
  { key: "mono", label: "Mono" },
];

const BACKGROUNDS: { key: ReaderBackground; label: string }[] = [
  { key: "white", label: "White" },
  { key: "sepia", label: "Sepia" },
  { key: "grey", label: "Grey" },
  { key: "black", label: "Black" },
];

const WIDTHS: { key: ReaderWidth; label: string }[] = [
  { key: "narrow", label: "Narrow" },
  { key: "standard", label: "Standard" },
  { key: "wide", label: "Wide" },
];

const ALIGNS: { key: ReaderAlign; label: string }[] = [
  { key: "left", label: "Left" },
  { key: "justify", label: "Justify" },
];

const CHIP_SPRING = {
  damping: 22,
  stiffness: 280,
  mass: 0.7,
} as const;

const PILL_RADIUS = 22;

/**
 * Reader appearance controls rendered as an M3 Expressive bottom sheet.
 */
export function ReaderSettingsSheet({
  visible,
  preferences,
  onClose,
  onFontChange,
  onFontSizeChange,
  onLineHeightChange,
  onParagraphSpacingChange,
  onWidthChange,
  onAlignChange,
  onBackgroundChange,
  onPaginateChange,
}: ReaderSettingsSheetProps) {
  const { theme } = useTheme();

  return (
    <AppDialog
      visible={visible}
      onRequestClose={onClose}
      presentation="bottom"
      title="Reading settings"
      description="Tune the page for comfortable reading."
      actions={<Button label="Done" variant="filled" onPress={onClose} />}
    >
      <ScrollView
        style={styles.sheetScroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Typeface
          </AppText>
          <View style={styles.optionRow}>
            {FONTS.map((option) => (
              <MorphingReaderChip
                key={option.key}
                label={option.label}
                accessibilityLabel={`${option.label} typeface`}
                selected={preferences.font === option.key}
                fontFamily={readerFontFamily(option.key)}
                onPress={() => onFontChange(option.key)}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Spacing
          </AppText>
          <SegmentedListGroup>
            <View
              style={[
                styles.stepperRow,
                { backgroundColor: theme.colors.surfaceContainer },
                getSegmentedItemRadius(0, 3),
              ]}
            >
              <AppText variant="bodyLarge">Text size</AppText>
              <View style={styles.stepperControls}>
                <IconButton
                  icon="minus"
                  label="Decrease text size"
                  onPress={() => onFontSizeChange(preferences.fontSize - 2)}
                  disabled={preferences.fontSize <= 14}
                />
                <AppText variant="titleMedium" style={styles.sizeValue}>
                  {preferences.fontSize}
                </AppText>
                <IconButton
                  icon="plus"
                  label="Increase text size"
                  onPress={() => onFontSizeChange(preferences.fontSize + 2)}
                  disabled={preferences.fontSize >= 28}
                />
              </View>
            </View>

            <View
              style={[
                styles.stepperRow,
                { backgroundColor: theme.colors.surfaceContainer },
                getSegmentedItemRadius(1, 3),
              ]}
            >
              <AppText variant="bodyLarge">Line height</AppText>
              <View style={styles.stepperControls}>
                <IconButton
                  icon="minus"
                  label="Decrease line height"
                  onPress={() => onLineHeightChange(preferences.lineHeight - 0.1)}
                  disabled={preferences.lineHeight <= 1.2}
                />
                <AppText variant="titleMedium" style={styles.sizeValue}>
                  {preferences.lineHeight.toFixed(1)}×
                </AppText>
                <IconButton
                  icon="plus"
                  label="Increase line height"
                  onPress={() => onLineHeightChange(preferences.lineHeight + 0.1)}
                  disabled={preferences.lineHeight >= 2.2}
                />
              </View>
            </View>

            <View
              style={[
                styles.stepperRow,
                { backgroundColor: theme.colors.surfaceContainer },
                getSegmentedItemRadius(2, 3),
              ]}
            >
              <AppText variant="bodyLarge">Paragraph spacing</AppText>
              <View style={styles.stepperControls}>
                <IconButton
                  icon="minus"
                  label="Decrease paragraph spacing"
                  onPress={() =>
                    onParagraphSpacingChange(preferences.paragraphSpacing - 2)
                  }
                  disabled={preferences.paragraphSpacing <= 8}
                />
                <AppText variant="titleMedium" style={styles.sizeValue}>
                  {preferences.paragraphSpacing}
                </AppText>
                <IconButton
                  icon="plus"
                  label="Increase paragraph spacing"
                  onPress={() =>
                    onParagraphSpacingChange(preferences.paragraphSpacing + 2)
                  }
                  disabled={preferences.paragraphSpacing >= 32}
                />
              </View>
            </View>
          </SegmentedListGroup>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Reading width
          </AppText>
          <View style={styles.optionRow}>
            {WIDTHS.map((option) => (
              <MorphingReaderChip
                key={option.key}
                label={option.label}
                accessibilityLabel={`${option.label} reading width`}
                selected={preferences.width === option.key}
                onPress={() => onWidthChange(option.key)}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Text alignment
          </AppText>
          <View style={styles.optionRow}>
            {ALIGNS.map((option) => (
              <MorphingReaderChip
                key={option.key}
                label={option.label}
                accessibilityLabel={`${option.label} text alignment`}
                selected={preferences.align === option.key}
                onPress={() => onAlignChange(option.key)}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Page color
          </AppText>
          <View style={styles.optionRow}>
            {BACKGROUNDS.map((option) => {
              const selected = preferences.background === option.key;
              const palette = readerPalette(option.key);
              return (
                <ScalePressable
                  key={option.key}
                  accessibilityRole="radio"
                  accessibilityLabel={`${option.label} page color`}
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    haptics.selection();
                    onBackgroundChange(option.key);
                  }}
                  scaleTo={0.94}
                  pressFeedback="scale"
                  style={[
                    styles.colourSwatchRing,
                    {
                      borderColor: selected
                        ? theme.colors.primary
                        : "transparent",
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.colourSwatch,
                      {
                        backgroundColor: palette.background,
                        borderColor: theme.colors.outlineVariant,
                        borderWidth: selected ? 0 : 1,
                      },
                    ]}
                  >
                    {selected ? (
                      <MaterialCommunityIcons
                        name="check"
                        size={18}
                        color={palette.text}
                      />
                    ) : null}
                  </View>
                </ScalePressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <AppText
            variant="eyebrow"
            color={theme.colors.primary}
            style={styles.eyebrow}
          >
            Pagination
          </AppText>
          <ScalePressable
            accessibilityRole="switch"
            accessibilityLabel="Pagination"
            accessibilityState={{ checked: preferences.paginate }}
            onPress={() => {
              haptics.selection();
              onPaginateChange(!preferences.paginate);
            }}
            pressFeedback="none"
            style={[
              styles.toggleCard,
              { backgroundColor: theme.colors.surfaceContainer },
            ]}
          >
            <AppText variant="bodyLarge">Horizontal pages</AppText>
            <ReaderToggle
              value={preferences.paginate}
              activeColor={theme.colors.primary}
              inactiveColor={theme.colors.surfaceContainerHigh}
              thumbColor={
                preferences.paginate
                  ? theme.colors.onPrimary
                  : theme.colors.onSurfaceVariant
              }
            />
          </ScalePressable>
        </View>
      </ScrollView>
    </AppDialog>
  );
}

function MorphingReaderChip({
  label,
  accessibilityLabel,
  selected,
  fontFamily,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  selected: boolean;
  fontFamily?: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const radius = useSharedValue<number>(
    selected ? shapes.chipSelectedRadius : PILL_RADIUS
  );

  useEffect(() => {
    const target = selected ? shapes.chipSelectedRadius : PILL_RADIUS;
    if (reduceMotion) {
      radius.value = withTiming(target, {
        duration: 100,
        easing: Easing.out(Easing.cubic),
      });
      return;
    }
    radius.value = withSpring(target, CHIP_SPRING);
  }, [radius, reduceMotion, selected]);

  const shapeStyle = useAnimatedStyle(() => ({
    borderRadius: radius.value,
  }));

  return (
    <Animated.View
      style={[
        styles.optionChipOuter,
        {
          backgroundColor: selected
            ? theme.colors.accentContainer
            : theme.colors.surfaceContainer,
        },
        shapeStyle,
      ]}
    >
      <ScalePressable
        accessibilityRole="radio"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: selected }}
        onPress={() => {
          haptics.selection();
          onPress();
        }}
        scaleTo={0.96}
        inkColor={
          selected
            ? theme.colors.onAccentContainer
            : theme.colors.onSurfaceVariant
        }
        style={styles.optionChipInner}
      >
        <AppText
          variant="labelLarge"
          color={
            selected
              ? theme.colors.onAccentContainer
              : theme.colors.onSurfaceVariant
          }
          style={[
            fontFamily ? { fontFamily } : null,
            { fontWeight: selected ? "700" : "500" },
          ]}
        >
          {label}
        </AppText>
      </ScalePressable>
    </Animated.View>
  );
}

/**
 * Sliding Material switch with a Reanimated thumb so the state change is
 * visible instead of snapping between positions.
 */
function ReaderToggle({
  value,
  activeColor,
  inactiveColor,
  thumbColor,
}: {
  value: boolean;
  activeColor: string;
  inactiveColor: string;
  thumbColor: string;
}) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = value ? 1 : 0;
      return;
    }
    progress.value = withTiming(value ? 1 : 0, {
      duration: 180,
      easing: Easing.bezier(0.2, 0, 0, 1),
    });
  }, [progress, reduceMotion, value]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * 20 }],
  }));
  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [inactiveColor, activeColor]
    ),
  }));

  return (
    <Animated.View style={[styles.toggle, trackStyle]}>
      <Animated.View
        style={[
          styles.toggleThumb,
          { backgroundColor: thumbColor },
          thumbStyle,
        ]}
      />
    </Animated.View>
  );
}
