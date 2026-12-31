import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomTabBarProps } from "expo-router/tabs";
import Animated, {
  Easing,
  LinearTransition,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";

import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { haptics } from "@/shared/utils/haptics";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import {
  CAPSULE_HEIGHT,
  DOCK_BOTTOM_GAP,
  DOCK_MIN_BOTTOM_INSET,
  getDockIslandSurfaceStyle,
  styles,
} from "@/styles/shared/ui/FloatingBottomNavigation.styles";
import { LIST_LAYOUT_DURATION } from "@/shared/motion/presets";
import { motion, spacing, useTheme } from "@/theme";

const CONTENT_GAP_ABOVE_BAR = spacing[4];

const icons: Record<string, { active: IconName; inactive: IconName }> = {
  index: { active: "home-variant", inactive: "home-variant-outline" },
  folders: { active: "folder", inactive: "folder-outline" },
  settings: { active: "cog", inactive: "cog-outline" },
};

const AnimatedIcon = Animated.createAnimatedComponent(MaterialCommunityIcons);

type TabLayout = { x: number; width: number };

export function getBarBottomOffset(bottomInset: number): number {
  return Math.max(bottomInset, DOCK_MIN_BOTTOM_INSET) + DOCK_BOTTOM_GAP;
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

const TAB_PILL_SPRING = {
  damping: 22,
  stiffness: 280,
  mass: 0.7,
} as const;

export function FloatingBottomNavigation({
  state,
  descriptors,
  emitter,
  navigateToTab,
}: BottomTabBarProps) {
  const { theme, isDark, amoled } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const [layouts, setLayouts] = useState<TabLayout[]>([]);
  const pillX = useSharedValue(0);
  const pillWidth = useSharedValue(0);
  const hasPositioned = useRef(false);
  const reduceMotion = useReducedMotion();

  const selectedLayout = layouts[state.index];
  const dragStartX = useRef(0);
  const dragStartWidth = useRef(0);
  const draggedX = useRef(0);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
    width: pillWidth.value,
  }));

  const animatePillTo = useCallback(
    (layout: TabLayout | null) => {
      if (!layout) {
        return;
      }

    if (reduceMotion) {
      pillX.value = layout.x;
      pillWidth.value = layout.width;
      return;
    }

    pillX.value = withSpring(layout.x, TAB_PILL_SPRING);
    pillWidth.value = withSpring(layout.width, TAB_PILL_SPRING);
    },
    [pillWidth, pillX, reduceMotion]
  );

  useEffect(() => {
    if (!selectedLayout) {
      return;
    }

    if (!hasPositioned.current) {
      pillX.value = selectedLayout.x;
      pillWidth.value = selectedLayout.width;
      hasPositioned.current = true;
      return;
    }

    animatePillTo(selectedLayout);
  }, [animatePillTo, pillWidth, pillX, selectedLayout]);

  const dragSelection = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .failOffsetY([-18, 18])
    .onBegin(() => {
      dragStartX.current = pillX.value;
      draggedX.current = pillX.value;
      dragStartWidth.current = pillWidth.value;
    })
    .onUpdate((event) => {
      if (layouts.length === 0) {
        return;
      }

      const first = layouts[0];
      const last = layouts[layouts.length - 1];
      const min = first?.x ?? 0;
      const max = last ? last.x + last.width - dragStartWidth.current : min;
      const next = Math.max(min, Math.min(max, dragStartX.current + event.translationX));

      draggedX.current = next;
      pillX.value = next;
    })
    .onEnd(() => {
      if (layouts.length === 0) {
        return;
      }

      const center = draggedX.current + dragStartWidth.current / 2;
      let closestIndex = state.index;
      let closestDistance = Number.MAX_SAFE_INTEGER;

      layouts.forEach((layout, index) => {
        if (!layout) {
          return;
        }
        const layoutCenter = layout.x + layout.width / 2;
        const distance = Math.abs(layoutCenter - center);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestIndex = index;
        }
      });

      const targetRoute = state.routes[closestIndex];
      if (!targetRoute) {
        return;
      }

      if (closestIndex !== state.index) {
        navigateToTab(targetRoute.key);
      } else {
        animatePillTo(selectedLayout);
      }
    });

  const handleItemLayout = useCallback((index: number, layout: TabLayout) => {
    // Account for the 1dp capsule border when positioning the absolute pill.
    const adjustedLayout: TabLayout = {
      x: Math.max(0, layout.x - 1),
      width: layout.width,
    };
    setLayouts((previous) => {
      const current = previous[index];
      if (
        current &&
        current.x === adjustedLayout.x &&
        current.width === adjustedLayout.width
      ) {
        return previous;
      }
      const next = [...previous];
      next[index] = adjustedLayout;
      return next;
    });
  }, []);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { bottom: getBarBottomOffset(insets.bottom) }]}
    >
      <GestureDetector gesture={dragSelection}>
        <View
          style={[
            styles.capsule,
            getDockIslandSurfaceStyle(colors, isDark, amoled),
          ]}
        >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.selectionPill,
            {
              backgroundColor: colors.accentContainer,
            },
            pillStyle,
          ]}
        />

        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const options = descriptors[route.key]?.options;
          const label =
            typeof options?.title === "string" ? options.title : route.name;

          const icon = icons[route.name] ?? icons.folders;

          return (
            <TabItem
              key={route.key}
              index={index}
              label={label}
              icon={icon}
              isFocused={isFocused}
              onLayout={handleItemLayout}
              onPress={() => {
                haptics.selection();
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });

                if (!isFocused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              }}
            />
          );
        })}
        </View>
      </GestureDetector>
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
      ? withTiming(isFocused ? 1 : 0, {
          duration: motion.reduceMotionFade,
          easing: Easing.out(Easing.cubic),
        })
      : withSpring(isFocused ? 1 : 0, TAB_PILL_SPRING);
  }, [isFocused, progress, reduceMotion]);

  const iconStyle = useAnimatedStyle(() => ({
    opacity: 0.72 + progress.value * 0.28,
    transform: [{ scale: reduceMotion ? 1 : 1 + progress.value * 0.05 }],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, progress.value)),
  }));
  const iconProps = useAnimatedProps(() => ({
    color: interpolateColor(
      progress.value,
      [0, 1],
      [colors.onSurfaceVariant, colors.onAccentContainer]
    ),
  }));

  return (
    <Animated.View
      layout={
        reduceMotion
          ? undefined
          : LinearTransition.duration(LIST_LAYOUT_DURATION).easing(
              Easing.out(Easing.cubic)
            )
      }
      onLayout={(event) => onLayout(index, event.nativeEvent.layout)}
      style={{ width: isFocused ? 106 : 44 }}
    >
      <ExpressivePressable
        accessibilityRole="tab"
        accessibilityLabel={`${label} tab`}
        accessibilityState={{ selected: isFocused }}
        onPress={onPress}
        rippleVariant="circular"
        onContainerColor={isFocused ? colors.onAccentContainer : undefined}
        style={[styles.item, { gap: isFocused ? 5 : 0 }]}
      >
        <Animated.View style={iconStyle}>
          <AnimatedIcon
            name={isFocused ? icon.active : icon.inactive}
            size={21}
            animatedProps={iconProps}
          />
        </Animated.View>

        {isFocused ? (
          <Animated.View style={labelStyle}>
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
        ) : null}
      </ExpressivePressable>
    </Animated.View>
  );
}
