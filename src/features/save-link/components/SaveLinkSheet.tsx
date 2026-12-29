import { useCallback, useEffect, useRef, useState } from "react";
import {
  BackHandler,
  Dimensions,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SaveLinkScreen } from "@/features/save-link/screens/SaveLinkScreen";
import {
  getSheetBorderStyle,
  getSheetHandleColor,
  getSheetRadiusStyle,
  getSheetSurfaceColor,
  SHEET_HANDLE_HEIGHT,
  SHEET_HANDLE_RADIUS,
  SHEET_HANDLE_WIDTH,
  SHEET_HEADER_HEIGHT,
} from "@/features/save-link/components/sheetChrome";
import { useKeyboardInset } from "@/shared/hooks/useKeyboardInset";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { motion, springs, useTheme } from "@/theme";

type SaveLinkSheetProps = {
  visible: boolean;
  onClose: () => void;
  onSaved: (folderId: string | null) => void;
};

const SHEET_EASING = Easing.bezier(0.2, 0, 0, 1);
const EXIT_EASE = Easing.out(Easing.cubic);
const ENTER_EASE = Easing.out(Easing.quad);
const SNAP_MS = 220;

export function SaveLinkSheet({
  visible,
  onClose,
  onSaved,
}: SaveLinkSheetProps) {
  const { theme, isDark, amoled } = useTheme();
  const insets = useSafeAreaInsets();
  const height = Dimensions.get("screen").height;
  const {
    keyboardOpen,
    keyboardInset,
    containerHeight,
    onContainerLayout,
  } = useKeyboardInset();
  const reduceMotion = useReducedMotion();
  const hostHeight = containerHeight > 0 ? containerHeight : height;
  const expandedHeight = Math.max(320, hostHeight - insets.top - 12);
  const collapsedHeight = Math.min(
    expandedHeight,
    Math.max(420, Math.round(hostHeight * 0.78))
  );

  const [mounted, setMounted] = useState(visible);
  const visibleRef = useRef(visible);
  const mountedRef = useRef(mounted);
  const enterFrameRef = useRef<number | null>(null);
  const closeFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  visibleRef.current = visible;
  mountedRef.current = mounted;

  const handleClose = useCallback(() => {
    dismissKeyboard();
    onClose();
  }, [onClose]);

  const sheetHeight = useSharedValue(collapsedHeight);
  const translateY = useSharedValue(collapsedHeight);
  const backdropProgress = useSharedValue(0);
  const sheetOpacity = useSharedValue(1);
  const expanded = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const animatedKeyboardInset = useSharedValue(0);

  useEffect(() => {
    animatedKeyboardInset.value = reduceMotion
      ? keyboardInset
      : withTiming(keyboardInset, { duration: 180, easing: SHEET_EASING });
    if (visibleRef.current && keyboardOpen) {
      expanded.value = 1;
      sheetHeight.value = reduceMotion
        ? expandedHeight
        : withSpring(expandedHeight, springs.sheetEnter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animatedKeyboardInset, expandedHeight, keyboardInset, keyboardOpen, reduceMotion]);

  const clearTimers = useCallback(() => {
    if (enterFrameRef.current !== null) {
      cancelAnimationFrame(enterFrameRef.current);
      enterFrameRef.current = null;
    }
    if (closeFallbackRef.current) {
      clearTimeout(closeFallbackRef.current);
      closeFallbackRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (visible) {
      clearTimers();
      dismissKeyboard();

      expanded.value = 0;
      sheetHeight.value = collapsedHeight;
      translateY.value = reduceMotion ? 0 : collapsedHeight;
      sheetOpacity.value = reduceMotion ? 0 : 1;
      backdropProgress.value = 0;

      setMounted(true);

      // Start the enter spring on the next frame after SaveLinkScreen mounts
      // so the first rendered frame paints at the closed position without jank.
      enterFrameRef.current = requestAnimationFrame(() => {
        enterFrameRef.current = null;
        if (!visibleRef.current) {
          return;
        }
        if (reduceMotion) {
          backdropProgress.value = withTiming(1, {
            duration: motion.reduceMotionFade,
            easing: ENTER_EASE,
          });
          sheetOpacity.value = withTiming(1, {
            duration: motion.reduceMotionFade,
            easing: ENTER_EASE,
          });
          return;
        }
        backdropProgress.value = withTiming(1, {
          duration: motion.dialogScrimIn,
          easing: ENTER_EASE,
        });
        translateY.value = withSpring(0, springs.sheetEnter);
      });
      return;
    }

    clearTimers();
    dismissKeyboard();

    if (!mountedRef.current) {
      return;
    }

    const exitDuration = reduceMotion
      ? motion.reduceMotionFade
      : motion.sheetOut;

    backdropProgress.value = withTiming(0, {
      duration: exitDuration,
      easing: EXIT_EASE,
    });

    if (reduceMotion) {
      sheetOpacity.value = withTiming(
        0,
        { duration: exitDuration, easing: EXIT_EASE },
        (finished) => {
          if (finished && !visibleRef.current) {
            runOnJS(setMounted)(false);
          }
        }
      );
    } else {
      const targetHeight =
        expanded.value === 1 ? expandedHeight : sheetHeight.value;
      translateY.value = withTiming(
        Math.max(targetHeight, collapsedHeight),
        { duration: exitDuration, easing: EXIT_EASE },
        (finished) => {
          if (finished && !visibleRef.current) {
            runOnJS(setMounted)(false);
          }
        }
      );
    }

    // The overlay must never outlive the close animation and keep
    // intercepting touches if a spring callback is interrupted.
    closeFallbackRef.current = setTimeout(() => {
      if (!visibleRef.current) {
        setMounted(false);
      }
    }, exitDuration + 120);
    // Visibility drives the sheet lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, sheetOpacity.value)),
    height: Math.min(sheetHeight.value, expandedHeight),
    maxHeight: expandedHeight,
    paddingBottom: animatedKeyboardInset.value,
    transform: [{ translateY: translateY.value }],
  }));

  const backdropStyle = useAnimatedStyle(() => {
    const travel = Math.max(1, collapsedHeight);
    const dragFactor = Math.max(
      0,
      Math.min(1, 1 - Math.max(0, translateY.value) / travel)
    );
    const baseOpacity = Math.max(0, Math.min(1, backdropProgress.value));
    return {
      opacity: baseOpacity * dragFactor * 0.52,
    };
  });

  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      dragStart.value = sheetHeight.value;
    })
    .onUpdate((event) => {
      const rawHeight = dragStart.value - event.translationY;
      if (rawHeight > expandedHeight) {
        // Gentle rubber-band resistance if pulled upward past expanded height.
        const over = rawHeight - expandedHeight;
        sheetHeight.value = expandedHeight;
        translateY.value = -(over / (1 + over / 90));
      } else if (rawHeight < collapsedHeight && expanded.value === 0) {
        sheetHeight.value = collapsedHeight;
        translateY.value = Math.max(0, collapsedHeight - rawHeight);
      } else {
        translateY.value = 0;
        sheetHeight.value = Math.max(collapsedHeight, rawHeight);
      }
    })
    .onEnd((event) => {
      const midpoint = (collapsedHeight + expandedHeight) / 2;
      const effectiveHeight = sheetHeight.value - translateY.value;
      const collapseFromExpanded =
        expanded.value === 1 &&
        (event.velocityY > 300 || effectiveHeight < expandedHeight - 80);
      const shouldExpand =
        expanded.value === 0 &&
        (event.velocityY < -500 || effectiveHeight > midpoint);
      const shouldDismiss =
        expanded.value === 0 &&
        (event.velocityY > 850 || translateY.value > 96);

      if (shouldDismiss) {
        runOnJS(handleClose)();
        return;
      }

      if (reduceMotion) {
        translateY.value = 0;
        if (expanded.value === 1) {
          if (collapseFromExpanded) {
            expanded.value = 0;
          }
          sheetHeight.value = expanded.value ? expandedHeight : collapsedHeight;
          return;
        }
        expanded.value = shouldExpand ? 1 : 0;
        sheetHeight.value = expanded.value ? expandedHeight : collapsedHeight;
        return;
      }

      translateY.value = withSpring(0, springs.sheetSnap);

      if (collapseFromExpanded) {
        expanded.value = 0;
        sheetHeight.value = withTiming(collapsedHeight, {
          duration: SNAP_MS,
          easing: SHEET_EASING,
        });
        return;
      }

      if (expanded.value === 1) {
        sheetHeight.value = withTiming(expandedHeight, {
          duration: SNAP_MS,
          easing: SHEET_EASING,
        });
        return;
      }

      if (shouldExpand) {
        expanded.value = 1;
        sheetHeight.value = withTiming(expandedHeight, {
          duration: SNAP_MS,
          easing: SHEET_EASING,
        });
        return;
      }

      expanded.value = 0;
      sheetHeight.value = withTiming(collapsedHeight, {
        duration: SNAP_MS,
        easing: SHEET_EASING,
      });
    });

  useEffect(() => {
    if (!mounted) {
      return;
    }
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (expanded.value === 1) {
          expanded.value = 0;
          sheetHeight.value = reduceMotion
            ? collapsedHeight
            : withTiming(collapsedHeight, {
                duration: SNAP_MS,
                easing: SHEET_EASING,
              });
        } else {
          handleClose();
        }
        return true;
      }
    );
    return () => subscription.remove();
  }, [collapsedHeight, expanded, handleClose, mounted, reduceMotion, sheetHeight]);

  if (!mounted) {
    return null;
  }

  return (
    <View
      style={styles.root}
      pointerEvents={visible ? "auto" : "none"}
      onLayout={onContainerLayout}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: theme.colors.scrim },
          backdropStyle,
        ]}
      />
      <Pressable
        accessibilityLabel="Dismiss save sheet"
        onPress={() => {
          if (expanded.value === 1) {
            expanded.value = 0;
            sheetHeight.value = reduceMotion
              ? collapsedHeight
              : withTiming(collapsedHeight, {
                  duration: SNAP_MS,
                  easing: SHEET_EASING,
                });
          } else {
            handleClose();
          }
        }}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View
        accessibilityViewIsModal
        needsOffscreenAlphaCompositing={reduceMotion}
        renderToHardwareTextureAndroid={reduceMotion}
        style={[
          styles.sheet,
          {
            height: expandedHeight,
            backgroundColor: getSheetSurfaceColor(theme, isDark),
            ...getSheetBorderStyle(isDark, amoled),
            ...getSheetRadiusStyle(theme),
          },
          sheetStyle,
        ]}
      >
          <View style={styles.header}>
            <GestureDetector gesture={drag}>
              <View collapsable={false} style={styles.dragArea}>
                <View
                  style={[
                    styles.handle,
                    { backgroundColor: getSheetHandleColor(isDark) },
                  ]}
                />
              </View>
            </GestureDetector>
          </View>
          <View style={styles.content}>
            <SaveLinkScreen
              embedded
              active={visible}
              onSaved={onSaved}
              onRequestClose={handleClose}
            />
          </View>
        </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 100,
    elevation: 100,
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    overflow: "hidden",
    elevation: 20,
  },
  header: {
    height: SHEET_HEADER_HEIGHT,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
  },
  dragArea: {
    flex: 1,
    height: SHEET_HEADER_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  handle: {
    width: SHEET_HANDLE_WIDTH,
    height: SHEET_HANDLE_HEIGHT,
    borderRadius: SHEET_HANDLE_RADIUS,
    backgroundColor: "rgba(128, 120, 138, 0.45)",
  },
  content: {
    flex: 1,
  },
});
