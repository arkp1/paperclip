import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/shared/ui/AppDialog.styles";
import { motion, spacing, springs, useTheme } from "@/theme";

export type DialogTone = "default" | "accent" | "destructive";

const DialogVisibleContext = createContext(true);

/**
 * Reports whether the enclosing `AppDialog` is actively open (`false` while
 * the dialog is running its exit animation).
 */
export function useDialogVisible(): boolean {
  return useContext(DialogVisibleContext);
}

type AppDialogProps = {
  visible: boolean;
  onRequestClose: () => void;
  onShow?: () => void;
  onDismiss?: () => void;
  title?: string;
  description?: string;
  icon?: IconName;
  /** Optional custom node rendered in place of the standard icon halo badge. */
  headerIcon?: ReactNode;
  tone?: DialogTone;
  contextBadge?: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
  presentation?: "center" | "bottom";
};

const EXIT_EASE = Easing.out(Easing.cubic);
const SCRIM_ENTER_EASE = Easing.out(Easing.quad);

export function AppDialog({
  visible,
  onRequestClose,
  onShow,
  onDismiss,
  title,
  description,
  icon,
  headerIcon,
  tone = "default",
  contextBadge,
  children,
  actions,
  presentation = "center",
}: AppDialogProps) {
  const { theme, isDark, amoled } = useTheme();
  const { colors, shapes } = theme;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const isBottom = presentation === "bottom";
  const [measuredSheetHeight, setMeasuredSheetHeight] = useState(0);
  const bottomTravel = Math.max(
    460,
    Dimensions.get("screen").height,
    measuredSheetHeight
  );
  const closedTranslateY = isBottom ? bottomTravel : 16;
  const closedScale = isBottom ? 1 : 0.92;

  const scrimOpacity = useSharedValue(0);
  const cardOpacity = useSharedValue(isBottom ? 1 : 0);
  const cardScale = useSharedValue(closedScale);
  const cardTranslateY = useSharedValue(closedTranslateY);

  const [mounted, setMounted] = useState(visible);
  const visibleRef = useRef(visible);
  const mountedRef = useRef(mounted);
  const visibleShared = useSharedValue(visible);
  const closeTokenShared = useSharedValue(0);
  const closeTokenRef = useRef(0);
  const enterStartedRef = useRef(false);
  const enterFrameRef = useRef<number | null>(null);
  const enterFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toneRef = useRef<DialogTone>(tone);
  const onDismissRef = useRef(onDismiss);

  type DialogSnapshot = {
    title?: string;
    description?: string;
    icon?: IconName;
    headerIcon?: ReactNode;
    tone: DialogTone;
    contextBadge?: ReactNode;
    children?: ReactNode;
    actions: ReactNode;
  };
  const liveSnapshot: DialogSnapshot = {
    title,
    description,
    icon,
    headerIcon,
    tone,
    contextBadge,
    children,
    actions,
  };
  const snapshotRef = useRef<DialogSnapshot | null>(visible ? liveSnapshot : null);
  if (visible) {
    snapshotRef.current = liveSnapshot;
  }
  const display = visible ? liveSnapshot : (snapshotRef.current ?? liveSnapshot);

  visibleRef.current = visible;
  mountedRef.current = mounted;
  toneRef.current = display.tone;
  onDismissRef.current = onDismiss;

  const finishClose = useCallback((token: number) => {
    if (visibleRef.current || closeTokenRef.current !== token) {
      return;
    }
    if (closeFallbackRef.current) {
      clearTimeout(closeFallbackRef.current);
      closeFallbackRef.current = null;
    }
    if (mountedRef.current) {
      mountedRef.current = false;
      setMounted(false);
      snapshotRef.current = null;
      onDismissRef.current?.();
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (enterFrameRef.current !== null) {
      cancelAnimationFrame(enterFrameRef.current);
      enterFrameRef.current = null;
    }
    if (enterFallbackRef.current) {
      clearTimeout(enterFallbackRef.current);
      enterFallbackRef.current = null;
    }
    if (closeFallbackRef.current) {
      clearTimeout(closeFallbackRef.current);
      closeFallbackRef.current = null;
    }
  }, []);

  const startEnterAnimation = useCallback(() => {
    if (!visibleRef.current || enterStartedRef.current) {
      return;
    }
    enterStartedRef.current = true;
    if (enterFrameRef.current !== null) {
      cancelAnimationFrame(enterFrameRef.current);
      enterFrameRef.current = null;
    }
    if (enterFallbackRef.current) {
      clearTimeout(enterFallbackRef.current);
      enterFallbackRef.current = null;
    }

    if (toneRef.current === "destructive") {
      haptics.warning();
    }

    if (reduceMotion) {
      cardScale.value = 1;
      cardTranslateY.value = 0;
      scrimOpacity.value = withTiming(1, {
        duration: motion.reduceMotionFade,
        easing: SCRIM_ENTER_EASE,
      });
      cardOpacity.value = withTiming(1, {
        duration: motion.reduceMotionFade,
        easing: SCRIM_ENTER_EASE,
      });
      return;
    }

    scrimOpacity.value = withTiming(1, {
      duration: motion.dialogScrimIn,
      easing: SCRIM_ENTER_EASE,
    });
    if (isBottom) {
      // Keep bottom-sheet surfaces fully opaque so child SVGs, borders, and
      // icons never bleed through during open/close transitions.
      cardOpacity.value = 1;
      cardScale.value = 1;
      cardTranslateY.value = withSpring(0, springs.sheetEnter);
    } else {
      cardOpacity.value = withTiming(1, {
        duration: motion.dialogScrimIn,
        easing: SCRIM_ENTER_EASE,
      });
      cardScale.value = withSpring(1, springs.dialogEnter);
      cardTranslateY.value = withSpring(0, springs.dialogEnter);
    }
  }, [cardOpacity, cardScale, cardTranslateY, isBottom, reduceMotion, scrimOpacity]);

  const handleModalShow = useCallback(() => {
    if (visibleRef.current) {
      // Wait one frame after Android attaches the Modal window so frame 0
      // paints in the closed state before the spring begins.
      enterFrameRef.current = requestAnimationFrame(() => {
        enterFrameRef.current = null;
        startEnterAnimation();
      });
    }
    onShow?.();
  }, [onShow, startEnterAnimation]);

  const handleRequestClose = useCallback(() => {
    dismissKeyboard();
    onRequestClose();
  }, [onRequestClose]);

  useEffect(() => {
    if (visible) {
      clearTimers();
      closeTokenRef.current += 1;
      closeTokenShared.value = closeTokenRef.current;
      visibleShared.value = true;
      enterStartedRef.current = false;
      // Clear any stale MainActivity input focus before presenting the Modal.
      dismissKeyboard();

      // Cancel any in-flight exit animation so its completion worklet cannot
      // race with this new open cycle and leave the Modal stuck hidden.
      cancelAnimation(scrimOpacity);
      cancelAnimation(cardOpacity);
      cancelAnimation(cardScale);
      cancelAnimation(cardTranslateY);

      // Always initialize in the closed state before the Modal window mounts.
      scrimOpacity.value = 0;
      cardOpacity.value = isBottom && !reduceMotion ? 1 : 0;
      cardScale.value = reduceMotion ? 1 : closedScale;
      cardTranslateY.value = reduceMotion ? 0 : closedTranslateY;

      const wasAlreadyMounted = mountedRef.current;
      mountedRef.current = true;
      setMounted(true);

      if (wasAlreadyMounted) {
        // Android will not re-fire onShow when the Modal window stayed mounted.
        enterFrameRef.current = requestAnimationFrame(() => {
          enterFrameRef.current = null;
          startEnterAnimation();
        });
      }

      // Fallback in case onShow is delayed or skipped on a given platform build.
      enterFallbackRef.current = setTimeout(() => {
        enterFallbackRef.current = null;
        startEnterAnimation();
      }, 64);
      return;
    }

    // Blur and dismiss before exit animation so Android FocusFinder cannot
    // transfer focus into a field while the Modal fades out.
    dismissKeyboard();
    clearTimers();
    enterStartedRef.current = false;
    visibleShared.value = false;

    if (!mountedRef.current) {
      return;
    }

    const token = closeTokenRef.current + 1;
    closeTokenRef.current = token;
    closeTokenShared.value = token;

    const exitDuration = reduceMotion
      ? motion.reduceMotionFade
      : isBottom
        ? motion.sheetOut
        : motion.dialogOut;

    cancelAnimation(scrimOpacity);
    cancelAnimation(cardOpacity);
    cancelAnimation(cardScale);
    cancelAnimation(cardTranslateY);

    scrimOpacity.value = withTiming(0, {
      duration: exitDuration,
      easing: EXIT_EASE,
    });

    if (reduceMotion) {
      cardScale.value = 1;
      cardTranslateY.value = 0;
      cardOpacity.value = withTiming(
        0,
        { duration: exitDuration, easing: EXIT_EASE },
        (finished) => {
          if (
            finished &&
            !visibleShared.value &&
            closeTokenShared.value === token
          ) {
            runOnJS(finishClose)(token);
          }
        }
      );
    } else if (isBottom) {
      cardOpacity.value = 1;
      cardScale.value = 1;
      cardTranslateY.value = withTiming(
        closedTranslateY,
        { duration: exitDuration, easing: EXIT_EASE },
        (finished) => {
          if (
            finished &&
            !visibleShared.value &&
            closeTokenShared.value === token
          ) {
            runOnJS(finishClose)(token);
          }
        }
      );
    } else {
      cardScale.value = withTiming(0.96, {
        duration: exitDuration,
        easing: EXIT_EASE,
      });
      cardTranslateY.value = withTiming(10, {
        duration: exitDuration,
        easing: EXIT_EASE,
      });
      cardOpacity.value = withTiming(
        0,
        { duration: exitDuration, easing: EXIT_EASE },
        (finished) => {
          if (
            finished &&
            !visibleShared.value &&
            closeTokenShared.value === token
          ) {
            runOnJS(finishClose)(token);
          }
        }
      );
    }

    closeFallbackRef.current = setTimeout(() => {
      finishClose(token);
    }, exitDuration + 100);
  }, [
    cardOpacity,
    cardScale,
    cardTranslateY,
    clearTimers,
    closeTokenShared,
    closedScale,
    closedTranslateY,
    finishClose,
    isBottom,
    reduceMotion,
    scrimOpacity,
    startEnterAnimation,
    visible,
    visibleShared,
  ]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, scrimOpacity.value)),
  }));

  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, cardOpacity.value)),
    transform: [
      { translateY: cardTranslateY.value },
      { scale: cardScale.value },
    ],
  }));

  const badgeColors =
    display.tone === "destructive"
      ? {
          halo: isDark
            ? amoled
              ? "rgba(236, 156, 147, 0.14)"
              : "rgba(236, 156, 147, 0.16)"
            : "rgba(184, 66, 58, 0.12)",
          background: colors.errorContainer,
          foreground: colors.onErrorContainer,
        }
      : display.tone === "accent"
        ? {
            halo: isDark
              ? amoled
                ? "rgba(185, 168, 226, 0.14)"
                : "rgba(185, 168, 226, 0.18)"
              : "rgba(104, 83, 184, 0.12)",
            background: colors.primaryContainer,
            foreground: colors.onPrimaryContainer,
          }
        : {
            halo: isDark
              ? "rgba(255, 255, 255, 0.08)"
              : "rgba(40, 36, 49, 0.07)",
            background: isDark
              ? amoled
                ? "#2A2A2E"
                : colors.surfaceContainerHighest
              : colors.surfaceContainer,
            foreground: colors.onSurfaceVariant,
          };

  const resolvedIcon: IconName | undefined = display.headerIcon
    ? undefined
    : (display.icon ??
      (display.tone === "destructive" ? "alert-circle-outline" : undefined));

  const shadowColor = isDark ? "#000000" : "#1F1B24";
  const shadowOpacity = isDark ? (amoled ? 0 : 0.42) : 0.16;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
      onShow={handleModalShow}
      onRequestClose={handleRequestClose}
    >
      <DialogVisibleContext.Provider value={visible}>
        <KeyboardAvoidingView behavior="padding" style={styles.flex}>
          <View style={styles.flex} pointerEvents={visible ? "auto" : "none"}>
            <Animated.View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colors.scrim },
                scrimStyle,
              ]}
            />
            <Pressable
              accessibilityLabel="Close dialog"
              onPress={handleRequestClose}
              style={StyleSheet.absoluteFill}
            />
            <View
              pointerEvents="box-none"
              style={[
                presentation === "bottom"
                  ? styles.backdropBottom
                  : styles.backdrop,
                presentation === "bottom"
                  ? { paddingTop: Math.max(insets.top, spacing[6]) }
                  : {
                      paddingTop: Math.max(insets.top, spacing[6]),
                      paddingBottom: Math.max(insets.bottom, spacing[6]),
                    },
              ]}
            >
              <Animated.View
                needsOffscreenAlphaCompositing={!isBottom || reduceMotion}
                renderToHardwareTextureAndroid={!isBottom || reduceMotion}
                onLayout={
                  isBottom
                    ? (event) => {
                        const nextHeight = Math.ceil(
                          event.nativeEvent.layout.height
                        );
                        if (nextHeight > measuredSheetHeight) {
                          setMeasuredSheetHeight(nextHeight);
                        }
                      }
                    : undefined
                }
                style={[
                  styles.card,
                  isBottom ? styles.sheetCard : null,
                  {
                    backgroundColor: colors.surfaceContainerHigh,
                    borderColor:
                      amoled && isDark
                        ? "rgba(255, 255, 255, 0.1)"
                        : "transparent",
                    borderWidth:
                      presentation === "bottom"
                        ? 0
                        : amoled && isDark
                          ? 1
                          : 0,
                    borderTopWidth:
                      presentation === "bottom" && amoled && isDark ? 1 : undefined,
                    borderTopLeftRadius:
                      presentation === "bottom" ? shapes.sheet : shapes.dialog,
                    borderTopRightRadius:
                      presentation === "bottom" ? shapes.sheet : shapes.dialog,
                    borderBottomLeftRadius:
                      presentation === "bottom" ? 0 : shapes.dialog,
                    borderBottomRightRadius:
                      presentation === "bottom" ? 0 : shapes.dialog,
                    paddingBottom:
                      presentation === "bottom"
                        ? Math.max(insets.bottom + spacing[2], spacing[5])
                        : spacing[5],
                    shadowColor,
                    shadowOpacity,
                    elevation: amoled ? 8 : 18,
                  },
                  cardStyle,
                ]}
                accessibilityViewIsModal
              >
                {presentation === "bottom" ? (
                  <View
                    style={styles.handleRow}
                    accessible={false}
                    importantForAccessibility="no-hide-descendants"
                  >
                    <View
                      style={[
                        styles.handle,
                        {
                          backgroundColor: isDark
                            ? "rgba(255, 255, 255, 0.24)"
                            : "rgba(40, 36, 49, 0.22)",
                        },
                      ]}
                    />
                  </View>
                ) : null}
                {display.headerIcon || resolvedIcon || display.title || display.description ? (
                  <View style={styles.header}>
                    {display.headerIcon ? (
                      <View style={{ marginBottom: spacing[1] }}>{display.headerIcon}</View>
                    ) : resolvedIcon ? (
                      <View
                        style={[
                          styles.iconHalo,
                          { backgroundColor: badgeColors.halo },
                        ]}
                        accessible={false}
                        importantForAccessibility="no-hide-descendants"
                      >
                        <View
                          style={[
                            styles.iconBadge,
                            { backgroundColor: badgeColors.background },
                          ]}
                        >
                          <MaterialCommunityIcons
                            name={resolvedIcon}
                            size={22}
                            color={badgeColors.foreground}
                          />
                        </View>
                      </View>
                    ) : null}
                    {display.title ? (
                      <AppText
                        variant="titleLarge"
                        style={styles.title}
                        accessibilityRole="header"
                      >
                        {display.title}
                      </AppText>
                    ) : null}
                    {display.description ? (
                      <AppText
                        variant="bodyMedium"
                        color={colors.popupMuted}
                        style={styles.description}
                      >
                        {display.description}
                      </AppText>
                    ) : null}
                    {display.contextBadge ? (
                      <View style={styles.contextBadgeWrap}>{display.contextBadge}</View>
                    ) : null}
                  </View>
                ) : null}

                {display.children ? <View style={styles.body}>{display.children}</View> : null}

                <View style={styles.actions}>{display.actions}</View>
              </Animated.View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </DialogVisibleContext.Provider>
    </Modal>
  );
}
