import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  LinearTransition,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";

import { AppText } from "@/shared/ui/AppText";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { haptics } from "@/shared/utils/haptics";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import {
  CAPSULE_HEIGHT,
  styles,
} from "@/styles/shared/ui/FloatingBottomNavigation.styles";
import { spacing, useTheme } from "@/theme";

const CAPSULE_BOTTOM_GAP = spacing[5];
const MIN_BOTTOM_INSET = spacing[4];
const CONTENT_GAP_ABOVE_BAR = spacing[4];

export type MainTabKey = "index" | "folders" | "settings";

const TABS: {
  key: MainTabKey;
  label: string;
  icon: IconName;
  activeIcon: IconName;
}[] = [
  {
    key: "index",
    label: "Home",
    icon: "home-variant-outline",
    activeIcon: "home-variant",
  },
  {
    key: "folders",
    label: "Folders",
    icon: "folder-outline",
    activeIcon: "folder",
  },
  {
    key: "settings",
    label: "Settings",
    icon: "cog-outline",
    activeIcon: "cog",
  },
];

const AnimatedIcon = Animated.createAnimatedComponent(MaterialCommunityIcons);

type TabLayout = { x: number; width: number };

export function getBarBottomOffset(bottomInset: number): number {
  return Math.max(bottomInset, MIN_BOTTOM_INSET) + CAPSULE_BOTTOM_GAP;
}

/**
 * Scrollable screens reserve this much space so the floating capsule never
 * covers the last row or an action.
 */
export function useFloatingNavigationInset(): number {
  const insets = useSafeAreaInsets();
  const playerInset = useReaderAudioInset();
  return (
    getBarBottomOffset(insets.bottom) +
    CAPSULE_HEIGHT +
    CONTENT_GAP_ABOVE_BAR +
    playerInset
  );
}

type FloatingBottomNavigationProps = {
  activeIndex: number;
  onSelect: (key: MainTabKey) => void;
  /** Continuous pager position in the range 0..2. */
  scrollProgress: SharedValue<number>;
};

export function FloatingBottomNavigation({
  activeIndex,
  onSelect,
  scrollProgress,
}: FloatingBottomNavigationProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const [layouts, setLayouts] = useState<TabLayout[]>([]);
  const layoutsRef = useRef<TabLayout[]>([]);

  const pillStyle = useAnimatedStyle(() => {
    const current = layoutsRef.current;
    if (current.length === 0) {
      return { left: 0, width: 0 };
    }
    const progress = Math.max(0, Math.min(TABS.length - 1, scrollProgress.value));
    const from = current[Math.floor(progress)] ?? current[0];
    const to = current[Math.ceil(progress)] ?? from;
    const fraction = progress - Math.floor(progress);
    const x = from.x + (to.x - from.x) * fraction;
    const width = from.width + (to.width - from.width) * fraction;
    return { left: x - 2, width: width + 4 };
  });

  const handleItemLayout = useCallback((index: number, layout: TabLayout) => {
    setLayouts((previous) => {
      const current = previous[index];
      if (current && current.x === layout.x && current.width === layout.width) {
        return previous;
      }
      const next = [...previous];
      next[index] = layout;
      layoutsRef.current = next;
      return next;
    });
  }, []);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { bottom: getBarBottomOffset(insets.bottom) }]}
    >
      <View
        style={[
          styles.capsule,
          {
            backgroundColor: colors.surface,
            borderColor: colors.outlineVariant,
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.selectionPill,
            { backgroundColor: colors.primaryContainer },
            pillStyle,
          ]}
        />

        {TABS.map((tab, index) => (
          <TabItem
            key={tab.key}
            index={index}
            label={tab.label}
            icon={{ active: tab.activeIcon, inactive: tab.icon }}
            isFocused={activeIndex === index}
            onLayout={handleItemLayout}
            onPress={() => {
              haptics.selection();
              onSelect(tab.key);
            }}
          />
        ))}
      </View>
    </View>
  );
}

type TabItemProps = {
  index: number;
  label: string;
  icon: { active: IconName; inactive: IconName };
  isFocused: boolean;
  onPress: () => void;
  onLayout: (index: number, layout: TabLayout) => void;
};

function TabItem({
  index,
  label,
  icon,
  isFocused,
  onPress,
  onLayout,
}: TabItemProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const progress = useSharedValue(isFocused ? 1 : 0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    progress.value = reduceMotion
      ? isFocused
        ? 1
        : 0
      : withTiming(isFocused ? 1 : 0, {
          duration: 160,
          easing: Easing.bezier(0.2, 0, 0, 1),
        });
  }, [isFocused, progress, reduceMotion]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + progress.value * 0.05 }],
  }));
  const iconProps = useAnimatedProps(() => ({
    color: interpolateColor(
      progress.value,
      [0, 1],
      [colors.onSurfaceVariant, colors.onPrimaryContainer]
    ),
  }));

  return (
    <Animated.View
      layout={LinearTransition.duration(200).easing(
        Easing.bezier(0.2, 0, 0, 1)
      )}
      onLayout={(event) => onLayout(index, event.nativeEvent.layout)}
      style={{ width: isFocused ? 96 : 48 }}
    >
      <ScalePressable
        accessibilityRole="tab"
        accessibilityLabel={`${label} tab`}
        accessibilityState={{ selected: isFocused }}
        onPress={onPress}
        scaleTo={0.96}
        style={styles.item}
      >
        <Animated.View style={iconStyle}>
          <AnimatedIcon
            name={isFocused ? icon.active : icon.inactive}
            size={isFocused ? 23 : 22}
            animatedProps={iconProps}
          />
        </Animated.View>

        {isFocused ? (
          <AppText
            variant="labelMedium"
            color={colors.onPrimaryContainer}
            numberOfLines={1}
            style={styles.itemLabelText}
          >
            {label}
          </AppText>
        ) : null}
      </ScalePressable>
    </Animated.View>
  );
}
