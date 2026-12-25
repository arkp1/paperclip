import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import {
  FOLDER_ICON_OPTIONS,
  type FolderIconKey,
  type FolderIconOption,
} from "@/features/folders/folderIcons";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { spacing, useTheme } from "@/theme";

const ICON_TIMING = { duration: 115, easing: Easing.out(Easing.cubic) };

type FolderIconPickerProps = {
  selectedKey: FolderIconKey;
  onSelect: (key: FolderIconKey) => void;
};

/**
 * Compact single-row horizontal scroll strip for choosing a folder pocket emblem.
 * Uses the same crisp 115ms non-bouncy timing as color swatches.
 */
export function FolderIconPicker({
  selectedKey,
  onSelect,
}: FolderIconPickerProps) {
  const reduceMotion = useReducedMotion();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.row}
    >
      {FOLDER_ICON_OPTIONS.map((option) => (
        <IconChip
          key={option.key}
          option={option}
          selected={option.key === selectedKey}
          reduceMotion={reduceMotion}
          onSelect={onSelect}
        />
      ))}
    </ScrollView>
  );
}

function IconChip({
  option,
  selected,
  reduceMotion,
  onSelect,
}: {
  option: FolderIconOption;
  selected: boolean;
  reduceMotion: boolean;
  onSelect: (key: FolderIconKey) => void;
}) {
  const { theme, isDark, amoled } = useTheme();
  const scale = useSharedValue(selected ? (reduceMotion ? 1 : 1.05) : 1);
  const prevRef = useRef(selected);

  useEffect(() => {
    if (prevRef.current === selected) {
      return;
    }
    prevRef.current = selected;
    cancelAnimation(scale);
    if (reduceMotion) {
      scale.value = 1;
      return;
    }
    scale.value = withTiming(selected ? 1.05 : 1, ICON_TIMING);
  }, [reduceMotion, scale, selected]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const unselectedBg = isDark
    ? amoled
      ? "#18181B"
      : "#2F2B3D"
    : theme.colors.surfaceContainerLow;
  const unselectedBorder = isDark
    ? "rgba(255, 255, 255, 0.1)"
    : "rgba(0, 0, 0, 0.08)";

  return (
    <Animated.View style={animStyle}>
      <ScalePressable
        accessibilityRole="radio"
        accessibilityLabel={`${option.label} folder icon`}
        accessibilityState={{ checked: selected }}
        onPress={() => {
          haptics.selection();
          onSelect(option.key);
        }}
        scaleTo={0.93}
        style={[
          styles.chip,
          {
            backgroundColor: selected
              ? theme.colors.primaryContainer
              : unselectedBg,
            borderColor: selected ? theme.colors.primary : unselectedBorder,
          },
        ]}
      >
        <MaterialCommunityIcons
          name={option.icon ?? "minus"}
          size={19}
          color={
            selected
              ? theme.colors.onPrimaryContainer
              : theme.colors.onSurfaceVariant
          }
        />
      </ScalePressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    paddingVertical: 2,
    paddingRight: spacing[2],
  },
  chip: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
