import { useCallback, useEffect, useRef } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import type { BookmarkViewMode } from "@/features/bookmarks/types";
import { AppText } from "@/shared/ui/AppText";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { styles } from "@/styles/features/bookmarks/BookmarkViewSelector.styles";
import { useTheme } from "@/theme";

const OPTION_SIZE = 40;
const OPTION_GAP = 4;
const OPTION_STEP = OPTION_SIZE + OPTION_GAP;
const MAX_INDEX = 2;

const VIEW_OPTIONS: { icon: IconName; label: string; mode: BookmarkViewMode }[] = [
  { mode: "list", icon: "format-list-bulleted", label: "List layout" },
  { mode: "grid", icon: "view-grid-outline", label: "Grid layout" },
  { mode: "cards", icon: "view-agenda-outline", label: "Cards layout" },
];

type BookmarkViewSelectorProps = {
  viewMode: BookmarkViewMode;
  onChange: (mode: BookmarkViewMode) => void;
  summary?: string;
};

export function BookmarkViewSelector({
  viewMode,
  onChange,
  summary,
}: BookmarkViewSelectorProps) {
  const { theme, isDark, amoled } = useTheme();
  const selectedIndex = Math.max(
    0,
    VIEW_OPTIONS.findIndex((option) => option.mode === viewMode)
  );
  const indicatorX = useSharedValue(selectedIndex * OPTION_STEP);
  const reduceMotion = useReducedMotion();
  const dragStartX = useRef(selectedIndex * OPTION_STEP);
  const draggedX = useRef(selectedIndex * OPTION_STEP);
  const committedMode = useRef(viewMode);

  const animateIndicator = useCallback(
    (index: number) => {
      const target = index * OPTION_STEP;

      if (reduceMotion) {
        indicatorX.value = target;
        return;
      }

      indicatorX.value = withSpring(target, {
        damping: 20,
        stiffness: 320,
        mass: 0.5,
      });
    },
    [indicatorX, reduceMotion]
  );

  useEffect(() => {
    animateIndicator(selectedIndex);
    committedMode.current = viewMode;
  }, [animateIndicator, selectedIndex, viewMode]);

  const requestMode = useCallback(
    (mode: BookmarkViewMode, index: number) => {
      if (committedMode.current === mode) {
        return;
      }
      committedMode.current = mode;
      animateIndicator(index);
      onChange(mode);
    },
    [animateIndicator, onChange]
  );

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
  }));

  const dragSelection = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .failOffsetY([-16, 16])
    .onBegin(() => {
      dragStartX.current = indicatorX.value;
      draggedX.current = indicatorX.value;
    })
    .onUpdate((event) => {
      const next = Math.max(
        0,
        Math.min(MAX_INDEX * OPTION_STEP, dragStartX.current + event.translationX)
      );
      draggedX.current = next;
      indicatorX.value = next;
    })
    .onEnd(() => {
      const nextIndex = Math.max(
        0,
        Math.min(MAX_INDEX, Math.round(draggedX.current / OPTION_STEP))
      );

      if (nextIndex !== selectedIndex) {
        requestMode(VIEW_OPTIONS[nextIndex].mode, nextIndex);
      } else {
        animateIndicator(selectedIndex);
      }
    });

  return (
    <View style={[styles.container, !summary && styles.containerEnd]}>
      {summary ? (
        <AppText
          variant="bodyMedium"
          color={theme.colors.onSurfaceVariant}
          numberOfLines={1}
          ellipsizeMode="tail"
          style={styles.summary}
        >
          {summary}
        </AppText>
      ) : null}

      <GestureDetector gesture={dragSelection}>
        <View
          style={[
            styles.group,
            {
              backgroundColor: theme.colors.surface,
              borderColor:
                amoled && isDark
                  ? "rgba(255, 255, 255, 0.11)"
                  : theme.colors.outlineVariant,
            },
          ]}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.indicator,
              { backgroundColor: theme.colors.primaryContainer },
              indicatorStyle,
            ]}
          />

          {VIEW_OPTIONS.map((option) => {
            const isSelected = viewMode === option.mode;

            return (
              <ScalePressable
                key={option.mode}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ checked: isSelected }}
                hitSlop={4}
                onPressIn={() =>
                  requestMode(option.mode, VIEW_OPTIONS.indexOf(option))
                }
                onPress={() =>
                  requestMode(option.mode, VIEW_OPTIONS.indexOf(option))
                }
                scaleTo={0.92}
                style={styles.option}
              >
                <MaterialCommunityIcons
                  name={option.icon}
                  size={20}
                  color={
                    isSelected
                      ? theme.colors.onPrimaryContainer
                      : theme.colors.onSurfaceVariant
                  }
                />
              </ScalePressable>
            );
          })}
        </View>
      </GestureDetector>
    </View>
  );
}
