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
import { ScalePressable } from "@/shared/ui/ScalePressable";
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
export function MainTabBar({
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

    let x = CAPSULE_PADDING;
    const xs: number[] = [];
    const widths: number[] = [];

    for (let index = 0; index < PAGE_COUNT; index += 1) {
      const focus = Math.max(0, 1 - Math.abs(p - index));
      const width = INACTIVE_WIDTH + ACTIVE_EXTRA_WIDTH * focus;
      xs.push(x);
      widths.push(width);
      x += width + ITEM_GAP;
    }

    const fromIndex = Math.floor(p);
    const toIndex = Math.ceil(p);
    const fraction = p - fromIndex;

    const fromX = xs[fromIndex] ?? CAPSULE_PADDING;
    const toX = xs[toIndex] ?? fromX;
    const fromWidth = widths[fromIndex] ?? INACTIVE_WIDTH;
    const toWidth = widths[toIndex] ?? fromWidth;

    return {
      transform: [{ translateX: fromX + (toX - fromX) * fraction - 2 }],
      width: fromWidth + (toWidth - fromWidth) * fraction + 4,
      opacity: 1,
    };
  });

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
            index={index}
            label={tab.label}
            icon={{ active: tab.activeIcon, inactive: tab.icon }}
            isFocused={activeIndex === index}
            scrollProgress={scrollProgress}
            reduceMotion={reduceMotion}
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
  onPress: () => void;
};

function TabItem({
  index,
  label,
  icon,
  isFocused,
  scrollProgress,
  reduceMotion,
  onPress,
}: TabItemProps) {
  const { theme } = useTheme();
  const { colors } = theme;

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
      <ScalePressable
        accessibilityRole="tab"
        accessibilityLabel={`${label} tab`}
        accessibilityState={{ selected: isFocused }}
        onPress={onPress}
        scaleTo={0.94}
        style={[styles.item, { gap: 0 }]}
      >
        <Animated.View style={iconStyle}>
          <AnimatedIcon
            name={isFocused ? icon.active : icon.inactive}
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
      </ScalePressable>
    </Animated.View>
  );
}
