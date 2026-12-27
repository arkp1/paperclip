import { memo, useCallback } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";

import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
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

/** Matches the capsule's horizontal padding and inter-item gap. */
const CAPSULE_PADDING = spacing[1];
const ITEM_GAP = spacing[1];
const INACTIVE_WIDTH = 48;
const ACTIVE_EXTRA_WIDTH = 52;
const LABEL_MAX_WIDTH = 62;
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
function MainTabBarComponent({
  activeIndex,
  onSelect,
  scrollProgress,
}: MainTabBarProps) {
  const { theme, isDark, amoled } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const pillStyle = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(PAGE_COUNT - 1, scrollProgress.value));

    // Scalar math (no array allocations per frame on the UI thread).
    const w0 = INACTIVE_WIDTH + ACTIVE_EXTRA_WIDTH * Math.max(0, 1 - Math.abs(p));
    const w1 = INACTIVE_WIDTH + ACTIVE_EXTRA_WIDTH * Math.max(0, 1 - Math.abs(p - 1));
    const w2 = INACTIVE_WIDTH + ACTIVE_EXTRA_WIDTH * Math.max(0, 1 - Math.abs(p - 2));
    const x0 = CAPSULE_PADDING;
    const x1 = x0 + w0 + ITEM_GAP;
    const x2 = x1 + w1 + ITEM_GAP;

    let fromX: number = x0;
    let toX: number = x0;
    let fromW: number = w0;
    let toW: number = w0;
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
      transform: [{ translateX: fromX + (toX - fromX) * fraction - 2 }],
      width: fromW + (toW - fromW) * fraction + 4,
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
      <View
        style={[
          styles.capsule,
          {
            backgroundColor: colors.surfaceContainerHigh,
            borderWidth: isDark ? 0.5 : 0,
            borderColor: amoled
              ? "rgba(255, 255, 255, 0.12)"
              : "rgba(255, 255, 255, 0.08)",
            shadowOpacity: isDark ? 0 : 0.12,
            elevation: isDark ? (amoled ? 0 : 2) : 6,
          },
        ]}
      >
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
  const handlePress = useCallback(() => {
    onSelect(tabKey);
  }, [onSelect, tabKey]);

  const widthStyle = useAnimatedStyle(() => ({
    width:
      INACTIVE_WIDTH +
      ACTIVE_EXTRA_WIDTH *
        Math.max(0, 1 - Math.abs(scrollProgress.value - index)),
  }));

  const iconStyle = useAnimatedStyle(() => {
    const focus = Math.max(0, 1 - Math.abs(scrollProgress.value - index));
    return {
      opacity: 0.72 + focus * 0.28,
      transform: [{ scale: reduceMotion ? 1 : 1 + focus * 0.05 }],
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
    const opacity = Math.max(0, Math.min(1, (focus - 0.18) / 0.82));
    return {
      maxWidth: focus * LABEL_MAX_WIDTH,
      marginLeft: focus * 4,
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
        rippleVariant="circular"
        onContainerColor={isFocused ? colors.onAccentContainer : undefined}
        style={[styles.item, { gap: 0 }]}
      >
        <Animated.View style={iconStyle}>
          <AnimatedIcon
            name={isFocused ? activeIcon : inactiveIcon}
            size={isFocused ? 23 : 22}
            animatedProps={iconProps}
          />
        </Animated.View>

        <Animated.View style={labelContainerStyle}>
          <AppText
            variant="labelMedium"
            color={colors.onAccentContainer}
            numberOfLines={1}
            style={styles.itemLabelText}
          >
            {label}
          </AppText>
        </Animated.View>
      </ExpressivePressable>
    </Animated.View>
  );
});
