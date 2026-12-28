import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { shapes, spacing, useTheme } from "@/theme";

type ExpressiveFilterChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

const CHIP_SPRING = {
  damping: 22,
  stiffness: 280,
  mass: 0.7,
} as const;

/**
 * Shared M3 Expressive shape-morphing filter chip matching Phase 1 Home:
 * - Unselected: full pill (`999px` / `20px`) on `surfaceContainerLow`
 * - Selected: rounded square (`12px`) on `accentContainer` with checkmark
 */
export function ExpressiveFilterChip({
  label,
  selected,
  onPress,
}: ExpressiveFilterChipProps) {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const radius = useSharedValue<number>(
    selected ? shapes.chipSelectedRadius : 20
  );

  useEffect(() => {
    const target = selected ? shapes.chipSelectedRadius : 20;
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
        styles.chipOuter,
        {
          backgroundColor: selected
            ? theme.colors.accentContainer
            : theme.colors.surfaceContainerLow,
        },
        shapeStyle,
      ]}
    >
      <ExpressivePressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${label} filter`}
        onPress={() => {
          haptics.selection();
          onPress();
        }}
        onContainerColor={
          selected ? theme.colors.onAccentContainer : undefined
        }
        style={[
          styles.chipInner,
          { borderRadius: selected ? shapes.chipSelectedRadius : 20 },
        ]}
      >
        {selected ? (
          <MaterialCommunityIcons
            name="check"
            size={15}
            color={theme.colors.onAccentContainer}
          />
        ) : null}
        <AppText
          variant="labelLarge"
          color={
            selected
              ? theme.colors.onAccentContainer
              : theme.colors.onSurfaceVariant
          }
          style={selected ? styles.labelSelected : styles.label}
        >
          {label}
        </AppText>
      </ExpressivePressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chipOuter: {
    height: 36,
    overflow: "hidden",
  },
  chipInner: {
    height: 36,
    paddingHorizontal: spacing[4],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: shapes.chipSelectedRadius,
  },
  label: {
    fontWeight: "500",
  },
  labelSelected: {
    fontWeight: "700",
  },
});
