import { memo, useCallback, useMemo } from "react";
import { Text, View } from "react-native";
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
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import {
  CAPSULE_HEIGHT,
  CAPSULE_PADDING,
  DOCK_BOTTOM_GAP,
  DOCK_MIN_BOTTOM_INSET,
  getDockIslandSurfaceStyle,
  styles,
} from "@/styles/shared/ui/FloatingBottomNavigation.styles";
import { spacing, useTheme } from "@/theme";

const CONTENT_GAP_ABOVE_BAR = spacing[4];

/** Symmetrical M3E slot geometry: constant 206dp width on all pages (fits 360dp). */
const INACTIVE_WIDTH = 44;
const ACTIVE_EXTRA_WIDTH = 62;
const LABEL_MAX_WIDTH = 64;
const PAGE_COUNT = 3;
const PRESS_EASING = Easing.bezier(0.2, 0, 0, 1);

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
  return Math.max(bottomInset, DOCK_MIN_BOTTOM_INSET) + DOCK_BOTTOM_GAP;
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
 * Progress-driven M3 Expressive floating navigation pill. Symmetrical 56dp
 * outer capsule with 6dp padding and a 44dp expanding active indicator driven
 * directly by the pager's shared scroll progress on the UI thread.
 */
function MainTabBarComponent({
  activeIndex,
  onSelect,
  scrollProgress,
}: MainTabBarProps) {
  const { theme, isDark, amoled } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const surfaceStyle = useMemo(
    () => getDockIslandSurfaceStyle(colors, isDark, amoled),
    [amoled, colors, isDark]
  );

  const pillStyle = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(PAGE_COUNT - 1, scrollProgress.value));

    const w0 = INACTIVE_WIDTH + ACTIVE_EXTRA_WIDTH * Math.max(0, 1 - Math.abs(p));
    const w1 = INACTIVE_WIDTH + ACTIVE_EXTRA_WIDTH * Math.max(0, 1 - Math.abs(p - 1));
    const w2 = INACTIVE_WIDTH + ACTIVE_EXTRA_WIDTH * Math.max(0, 1 - Math.abs(p - 2));
    const x0 = CAPSULE_PADDING - 1;
    const x1 = x0 + w0;
    const x2 = x1 + w1;

    let fromX = x0;
    let toX = x0;
    let fromW = w0;
    let toW = w0;
    let fraction = 0;

    if (p <= 1) {
      fromX = x0;
      toX = x1;
      fromW = w0;
      toW = w1;
      fraction = p;
    } else {
      fromX = x1;
      toX = x2;
      fromW = w1;
      toW = w2;
      fraction = p - 1;
    }

    return {
      transform: [{ translateX: fromX + (toX - fromX) * fraction }],
      width: fromW + (toW - fromW) * fraction,
      opacity: 1,
    };
  });

  const handlePressTab = useCallback(
    (key: MainTabKey) => {
      haptics.selection();
      onSelect(key);
    },
    [onSelect]
  );

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { bottom: getBarBottomOffset(insets.bottom) }]}
    >
      <View style={[styles.capsule, surfaceStyle]}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.selectionPill,
            { backgroundColor: colors.accentContainer },
            pillStyle,
          ]}
        />

        {TABS.map((tab, index) => (
          <TabItem
            key={tab.key}
            tabKey={tab.key}
            index={index}
            label={tab.label}
            activeIcon={tab.activeIcon}
            inactiveIcon={tab.icon}
            isFocused={activeIndex === index}
            scrollProgress={scrollProgress}
            reduceMotion={reduceMotion}
            onSelect={handlePressTab}
          />
        ))}
      </View>
    </View>
  );
}

export const MainTabBar = memo(MainTabBarComponent);

type TabItemProps = {
  tabKey: MainTabKey;
  index: number;
  label: string;
  activeIcon: IconName;
  inactiveIcon: IconName;
  isFocused: boolean;
  scrollProgress: SharedValue<number>;
  reduceMotion: boolean;
  onSelect: (key: MainTabKey) => void;
};

const TabItem = memo(function TabItem({
  tabKey,
  index,
  label,
  activeIcon,
  inactiveIcon,
  isFocused,
  scrollProgress,
  reduceMotion,
  onSelect,
}: TabItemProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const pressScale = useSharedValue(1);

  const handlePress = useCallback(() => {
    onSelect(tabKey);
  }, [onSelect, tabKey]);

  const handlePressIn = useCallback(() => {
    if (!reduceMotion) {
      pressScale.value = withTiming(0.96, { duration: 100, easing: PRESS_EASING });
    }
  }, [pressScale, reduceMotion]);

  const handlePressOut = useCallback(() => {
    if (reduceMotion) {
      pressScale.value = 1;
      return;
    }
    pressScale.value = withTiming(1, { duration: 140, easing: PRESS_EASING });
  }, [pressScale, reduceMotion]);

  const widthStyle = useAnimatedStyle(() => ({
    width:
      INACTIVE_WIDTH +
      ACTIVE_EXTRA_WIDTH *
        Math.max(0, 1 - Math.abs(scrollProgress.value - index)),
    transform: [{ scale: reduceMotion ? 1 : pressScale.value }],
  }));

  const iconStyle = useAnimatedStyle(() => {
    const focus = Math.max(0, 1 - Math.abs(scrollProgress.value - index));
    return {
      opacity: 0.78 + focus * 0.22,
      transform: [{ scale: reduceMotion ? 1 : 1 + focus * 0.04 }],
    };
  });

  const iconProps = useAnimatedProps(() => {
    const focus = Math.max(0, 1 - Math.abs(scrollProgress.value - index));
    return {
      color: interpolateColor(
        focus,
        [0, 1],
        [colors.onSurfaceVariant, colors.onAccentContainer]
      ),
    };
  });

  const labelContainerStyle = useAnimatedStyle(() => {
    const focus = Math.max(0, 1 - Math.abs(scrollProgress.value - index));
    const opacity = Math.max(0, Math.min(1, (focus - 0.22) / 0.78));
    return {
      maxWidth: focus * LABEL_MAX_WIDTH,
      marginLeft: focus * 5,
      opacity,
      overflow: "hidden" as const,
    };
  });

  return (
    <Animated.View style={widthStyle}>
      <ExpressivePressable
        accessibilityRole="tab"
        accessibilityLabel={`${label} tab`}
        accessibilityState={{ selected: isFocused }}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        rippleVariant="circular"
        onContainerColor={isFocused ? colors.onAccentContainer : undefined}
        style={styles.item}
      >
        <Animated.View style={iconStyle}>
          <AnimatedIcon
            name={isFocused ? activeIcon : inactiveIcon}
            size={21}
            animatedProps={iconProps}
          />
        </Animated.View>

        <Animated.View style={labelContainerStyle}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[
              styles.itemLabelText,
              { color: colors.onAccentContainer },
            ]}
          >
            {label}
          </Text>
        </Animated.View>
      </ExpressivePressable>
    </Animated.View>
  );
});
