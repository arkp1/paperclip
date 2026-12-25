import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { haptics } from "@/shared/utils/haptics";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import {
  CAPSULE_HEIGHT,
  styles,
} from "@/styles/shared/ui/FloatingBottomNavigation.styles";
import { motion, spacing, useTheme } from "@/theme";

const CAPSULE_BOTTOM_GAP = spacing[5];
const MIN_BOTTOM_INSET = spacing[4];
const CONTENT_GAP_ABOVE_BAR = spacing[4];

/** Matches the capsule's horizontal padding and inter-item gap. */
const CAPSULE_PADDING = spacing[1];
const ITEM_GAP = spacing[1];
const INACTIVE_WIDTH = 48;
const ACTIVE_EXTRA_WIDTH = 48;
const PAGE_COUNT = 3;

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

export function getBarBottomOffset(bottomInset: number): number {
  return Math.max(bottomInset, MIN_BOTTOM_INSET) + CAPSULE_BOTTOM_GAP;
}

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

type MainTabBarProps = {
  activeIndex: number;
  onSelect: (key: MainTabKey) => void;
  /** Continuous pager position in the range 0..2. */
  scrollProgress: SharedValue<number>;
};

/**
 * Progress-driven floating navigation. Item widths, icon colours and the
 * selection pill all read the same shared progress value as the page row, so
 * the indicator moves continuously with the finger instead of snapping.
 */
type TabLayout = { x: number; width: number };

export function MainTabBar({
  activeIndex,
  onSelect,
  scrollProgress,
}: MainTabBarProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [measuredSlots, setMeasuredSlots] = useState<TabLayout[]>([]);
  const hasMeasuredRef = useRef(false);

  const handleTabLayout = useCallback((index: number, layout: TabLayout) => {
    setMeasuredSlots((previous) => {
      const current = previous[index];
      if (
        current &&
        Math.abs(current.x - layout.x) < 0.5 &&
        Math.abs(current.width - layout.width) < 0.5
      ) {
        return previous;
      }
      const next = [...previous];
      next[index] = layout;
      if (!hasMeasuredRef.current && next.filter(Boolean).length === PAGE_COUNT) {
        hasMeasuredRef.current = true;
      }
      return next;
    });
  }, []);

  const pillStyle = useAnimatedStyle(() => {
    const p = Math.max(
      0,
      Math.min(PAGE_COUNT - 1, scrollProgress.value)
    );
    const fromIndex = Math.floor(p);
    const toIndex = Math.ceil(p);
    const fraction = p - fromIndex;

    let x = CAPSULE_PADDING;
    let fromX = CAPSULE_PADDING;
    let fromWidth = INACTIVE_WIDTH;
    let toX = CAPSULE_PADDING;
    let toWidth = INACTIVE_WIDTH;

    for (let index = 0; index < PAGE_COUNT; index += 1) {
      const width =
        INACTIVE_WIDTH +
        ACTIVE_EXTRA_WIDTH * Math.max(0, 1 - Math.abs(p - index));
      if (index === fromIndex) {
        fromX = x;
        fromWidth = width;
      }
      if (index === toIndex) {
        toX = x;
        toWidth = width;
      }
      x += width + ITEM_GAP;
    }

    const fallbackX = fromX + (toX - fromX) * fraction - 2;
    const fallbackWidth = fromWidth + (toWidth - fromWidth) * fraction + 4;
    const fromSlot = measuredSlots[fromIndex];
    const settled = fraction === 0 && fromIndex === activeIndex && Boolean(fromSlot);

    return {
      transform: [{ translateX: settled && fromSlot ? fromSlot.x - 2 : fallbackX }],
      width: settled && fromSlot ? fromSlot.width + 4 : fallbackWidth,
      opacity: 1,
    };
  }, [activeIndex, measuredSlots]);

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
            scrollProgress={scrollProgress}
            reduceMotion={reduceMotion}
            onLayout={handleTabLayout}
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
  scrollProgress: SharedValue<number>;
  reduceMotion: boolean;
  onLayout: (index: number, layout: TabLayout) => void;
  onPress: () => void;
};

function TabItem({
  index,
  label,
  icon,
  isFocused,
  scrollProgress,
  reduceMotion,
  onLayout,
  onPress,
}: TabItemProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const labelOpacity = useSharedValue(isFocused ? 1 : 0);

  useEffect(() => {
    labelOpacity.value = withTiming(isFocused ? 1 : 0, {
      duration: reduceMotion ? motion.reduceMotionFade : 150,
      easing: Easing.out(Easing.cubic),
    });
  }, [isFocused, labelOpacity, reduceMotion]);

  const widthStyle = useAnimatedStyle(() => ({
    width:
      INACTIVE_WIDTH +
      ACTIVE_EXTRA_WIDTH *
        Math.max(0, 1 - Math.abs(scrollProgress.value - index)),
  }));

  const iconStyle = useAnimatedStyle(() => {
    const focus = Math.max(
      0,
      1 - Math.abs(scrollProgress.value - index)
    );
    return {
      opacity: 0.72 + focus * 0.28,
      transform: [{ scale: reduceMotion ? 1 : 1 + focus * 0.05 }],
    };
  });

  const iconProps = useAnimatedProps(() => {
    const focus = Math.max(
      0,
      1 - Math.abs(scrollProgress.value - index)
    );
    return {
      color: interpolateColor(
        focus,
        [0, 1],
        [colors.onSurfaceVariant, colors.onPrimaryContainer]
      ),
    };
  });

  const labelStyle = useAnimatedStyle(() => {
    const focus = Math.max(
      0,
      1 - Math.abs(scrollProgress.value - index)
    );
    return {
      opacity: Math.max(0, Math.min(1, Math.max(focus, labelOpacity.value * focus))),
    };
  });

  return (
    <Animated.View
      style={widthStyle}
      onLayout={(event) => onLayout(index, event.nativeEvent.layout)}
    >
      <ScalePressable
        accessibilityRole="tab"
        accessibilityLabel={`${label} tab`}
        accessibilityState={{ selected: isFocused }}
        onPress={onPress}
        scaleTo={0.94}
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
          <Animated.View style={labelStyle}>
            <AppText
              variant="labelMedium"
              color={colors.onPrimaryContainer}
              numberOfLines={1}
              style={styles.itemLabelText}
            >
              {label}
            </AppText>
          </Animated.View>
        ) : null}
      </ScalePressable>
    </Animated.View>
  );
}
