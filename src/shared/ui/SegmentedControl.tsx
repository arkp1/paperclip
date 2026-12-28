import { useEffect } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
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
import { haptics } from "@/shared/utils/haptics";
import { shapes, useTheme } from "@/theme";

const MORPH_SPRING = {
  damping: 22,
  stiffness: 280,
  mass: 0.7,
} as const;

const PILL_RADIUS = 21;

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  accessibilityLabel?: string;
};

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * Material 3 Expressive shape-morphing pill selector:
 * - Unselected: full pill (`999px` / `21px`) on `surfaceContainerHigh`
 * - Selected: rounded square (`12px`) on `accentContainer` / `onAccentContainer`
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: SegmentedControlProps<T>) {
  return (
    <View style={[styles.group, style]}>
      {options.map((option) => (
        <MorphingPillSegment
          key={option.value}
          label={option.label}
          accessibilityLabel={option.accessibilityLabel ?? option.label}
          selected={option.value === value}
          onPress={() => {
            haptics.selection();
            onChange(option.value);
          }}
        />
      ))}
    </View>
  );
}

function MorphingPillSegment({
  label,
  accessibilityLabel,
  selected,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  selected: boolean;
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
    radius.value = withSpring(target, MORPH_SPRING);
  }, [radius, reduceMotion, selected]);

  const shapeStyle = useAnimatedStyle(() => ({
    borderRadius: radius.value,
  }));

  return (
    <Animated.View
      style={[
        styles.segmentOuter,
        {
          backgroundColor: selected
            ? theme.colors.accentContainer
            : theme.colors.surfaceContainerHigh,
        },
        shapeStyle,
      ]}
    >
      <ExpressivePressable
        accessibilityRole="radio"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: selected }}
        onPress={onPress}
        onContainerColor={
          selected ? theme.colors.onAccentContainer : undefined
        }
        style={[
          styles.segmentInner,
          { borderRadius: selected ? shapes.chipSelectedRadius : PILL_RADIUS },
        ]}
      >
        <AppText
          variant="labelLarge"
          numberOfLines={1}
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
  group: {
    width: "100%",
    flexDirection: "row",
    gap: 8,
  },
  segmentOuter: {
    flex: 1,
    minHeight: 42,
    overflow: "hidden",
  },
  segmentInner: {
    flex: 1,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    borderRadius: shapes.chipSelectedRadius,
  },
  label: {
    fontWeight: "500",
  },
  labelSelected: {
    fontWeight: "700",
  },
});
