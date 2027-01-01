import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { Switch, type TextFieldRef } from "@expo/ui/jetpack-compose";
import { semantics } from "@expo/ui/jetpack-compose/modifiers";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FolderIconPicker } from "@/features/folders/components/FolderIconPicker";
import { PaperFolderIcon } from "@/features/folders/components/PaperFolderIcon";
import type { FolderIconKey } from "@/features/folders/folderIcons";
import { validateFolderName } from "@/features/folders/validation";
import { useKeyboardInset } from "@/shared/hooks/useKeyboardInset";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import {
  ColorSwatchGrid,
  type ColorSwatchOption,
} from "@/shared/ui/ColorSwatchGrid";
import { MaterialHost } from "@/shared/ui/MaterialHost";
import { TextField } from "@/shared/ui/TextField";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { haptics } from "@/shared/utils/haptics";
import {
  defaultFolderColorKey,
  folderColors,
  folderSwatches,
  motion,
  spacing,
  springs,
  useTheme,
  type FolderColorKey,
} from "@/theme";

type FolderNameSheetProps = {
  visible: boolean;
  onClose: () => void;
  onSubmit: (
    name: string,
    colorKey: FolderColorKey,
    isPrivate: boolean,
    iconKey: string | null
  ) => Promise<string | null>;
};

const COLOR_KEYS = Object.keys(folderColors) as FolderColorKey[];
const FOLDER_SWATCH_OPTIONS: ColorSwatchOption<FolderColorKey>[] = COLOR_KEYS.map(
  (key) => ({
    key,
    color: folderSwatches[key].background,
    checkColor: folderSwatches[key].foreground,
    accessibilityLabel: `${key} folder color`,
  })
);
const EXIT_EASE = Easing.out(Easing.cubic);
const ENTER_EASE = Easing.out(Easing.quad);

export function FolderNameSheet({
  visible,
  onClose,
  onSubmit,
}: FolderNameSheetProps) {
  const { theme, isDark, amoled } = useTheme();
  const insets = useSafeAreaInsets();
  const height = Dimensions.get("screen").height;
  const reduceMotion = useReducedMotion();
  const sheetTravel = Math.max(520, height * 0.8);

  const offset = useSharedValue(sheetTravel);
  const backdropProgress = useSharedValue(0);
  const sheetOpacity = useSharedValue(1);
  const dragStart = useSharedValue(0);

  const [mounted, setMounted] = useState(visible);
  const [openSession, setOpenSession] = useState(0);
  const visibleRef = useRef(visible);
  const mountedRef = useRef(mounted);
  const visibleShared = useSharedValue(visible);
  const closeTokenShared = useSharedValue(0);
  const closeTokenRef = useRef(0);
  const enterStartedRef = useRef(false);
  const enterFrameRef = useRef<number | null>(null);
  const enterFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<TextFieldRef>(null);

  const [name, setName] = useState("");
  const [colorKey, setColorKey] = useState<FolderColorKey>(
    defaultFolderColorKey
  );
  const [iconKey, setIconKey] = useState<FolderIconKey>("none");
  const [isPrivate, setIsPrivate] = useState(false);
  const previewScale = useSharedValue(1);
  const prevSelectionRef = useRef(`${colorKey}:${iconKey}`);

  useEffect(() => {
    const key = `${colorKey}:${iconKey}`;
    if (prevSelectionRef.current === key) {
      return;
    }
    prevSelectionRef.current = key;
    if (reduceMotion) {
      previewScale.value = 1;
      return;
    }
    cancelAnimation(previewScale);
    previewScale.value = withSequence(
      withTiming(1.05, { duration: 60, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 115, easing: Easing.out(Easing.cubic) })
    );
  }, [colorKey, iconKey, previewScale, reduceMotion]);

  const previewStyle = useAnimatedStyle(() => ({
    transform: [{ scale: previewScale.value }],
  }));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(submitting);
  visibleRef.current = visible;
  mountedRef.current = mounted;
  submittingRef.current = submitting;

  const cancelPendingTimers = useCallback(() => {
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    if (submitCloseTimerRef.current) {
      clearTimeout(submitCloseTimerRef.current);
      submitCloseTimerRef.current = null;
    }
  }, []);

  const clearMotionTimers = useCallback(() => {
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

  const {
    keyboardOpen,
    keyboardInset,
    containerHeight,
    onContainerLayout,
  } = useKeyboardInset();
  const hostHeight = containerHeight > 0 ? containerHeight : height;
  const maxSheetHeight = Math.max(320, hostHeight - insets.top - 16);
  const bottomPadding =
    keyboardInset +
    (keyboardOpen
      ? spacing[2]
      : Math.max(insets.bottom + spacing[2], spacing[4]));

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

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

    if (reduceMotion) {
      offset.value = 0;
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

    sheetOpacity.value = 1;
    backdropProgress.value = withTiming(1, {
      duration: motion.dialogScrimIn,
      easing: ENTER_EASE,
    });
    offset.value = withSpring(0, springs.sheetEnter);
  }, [backdropProgress, offset, reduceMotion, sheetOpacity]);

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
      // Reset transient form flags only after the exit animation unmounts.
      setError(null);
      setSubmitting(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      clearMotionTimers();
      closeTokenRef.current += 1;
      closeTokenShared.value = closeTokenRef.current;
      visibleShared.value = true;
      enterStartedRef.current = false;
      cancelPendingTimers();
      dismissKeyboard();
      setOpenSession((session) => session + 1);

      cancelAnimation(offset);
      cancelAnimation(backdropProgress);
      cancelAnimation(sheetOpacity);

      // Initialize closed state BEFORE mounting the Modal window.
      offset.value = reduceMotion ? 0 : sheetTravel;
      sheetOpacity.value = reduceMotion ? 0 : 1;
      backdropProgress.value = 0;

      mountedRef.current = true;
      setMounted(true);
      setName("");
      setColorKey(defaultFolderColorKey);
      setIconKey("none");
      setIsPrivate(false);
      setError(null);
      setSubmitting(false);

      enterFallbackRef.current = setTimeout(() => {
        enterFallbackRef.current = null;
        startEnterAnimation();
      }, 64);
      return;
    }

    clearMotionTimers();
    enterStartedRef.current = false;
    visibleShared.value = false;
    cancelPendingTimers();
    dismissKeyboard(inputRef.current);

    if (!mountedRef.current) {
      return;
    }

    const token = closeTokenRef.current + 1;
    closeTokenRef.current = token;
    closeTokenShared.value = token;

    const exitDuration = reduceMotion
      ? motion.reduceMotionFade
      : motion.sheetOut;

    cancelAnimation(offset);
    cancelAnimation(backdropProgress);
    cancelAnimation(sheetOpacity);

    backdropProgress.value = withTiming(0, {
      duration: exitDuration,
      easing: EXIT_EASE,
    });

    if (reduceMotion) {
      sheetOpacity.value = withTiming(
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
    } else {
      offset.value = withTiming(
        sheetTravel,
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

    // If the animation is interrupted or its callback is dropped, the Modal
    // must still unmount instead of staying mounted behind the app.
    closeFallbackRef.current = setTimeout(() => {
      finishClose(token);
    }, exitDuration + 100);
    // Visibility drives the sheet lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(
    () => () => {
      cancelPendingTimers();
      clearMotionTimers();
    },
    [cancelPendingTimers, clearMotionTimers]
  );

  const handleModalShow = useCallback(() => {
    if (!visibleRef.current) {
      return;
    }
    enterFrameRef.current = requestAnimationFrame(() => {
      enterFrameRef.current = null;
      startEnterAnimation();
    });
    if (submittingRef.current) {
      return;
    }
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
    }
    focusTimerRef.current = setTimeout(() => {
      focusTimerRef.current = null;
      if (!visibleRef.current || submittingRef.current) {
        return;
      }
      inputRef.current?.focus().catch(() => undefined);
    }, 140);
  }, [startEnterAnimation]);

  const handleClose = useCallback(() => {
    if (submittingRef.current) {
      return;
    }
    cancelPendingTimers();
    dismissKeyboard(inputRef.current);
    onClose();
  }, [cancelPendingTimers, onClose]);

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, sheetOpacity.value)),
    transform: [{ translateY: offset.value }],
  }));

  const backdropStyle = useAnimatedStyle(() => {
    const dragFactor = Math.max(0, Math.min(1, 1 - Math.max(0, offset.value) / sheetTravel));
    const baseOpacity = Math.max(0, Math.min(1, backdropProgress.value));
    return {
      opacity: baseOpacity * dragFactor * 0.44,
    };
  });

  const drag = Gesture.Pan()
    .enabled(!submitting)
    .minDistance(0)
    .onBegin(() => {
      dragStart.value = offset.value;
    })
    .onUpdate((event) => {
      const raw = dragStart.value + event.translationY;
      offset.value = raw >= 0 ? raw : raw / (1 + Math.abs(raw) / 90);
    })
    .onEnd((event) => {
      if (submittingRef.current) {
        offset.value = withSpring(0, springs.sheetSnap);
        return;
      }
      if (offset.value > 96 || event.velocityY > 850) {
        runOnJS(handleClose)();
        return;
      }
      offset.value = withSpring(0, springs.sheetSnap);
    });

  const handleCreate = async () => {
    if (submitting) {
      return;
    }
    const validation = validateFolderName(name);
    if (!validation.valid) {
      setError(validation.message);
      return;
    }
    setError(null);
    setSubmitting(true);
    cancelPendingTimers();
    try {
      const message = await onSubmit(
        validation.name,
        colorKey,
        isPrivate,
        iconKey === "none" ? null : iconKey
      );
      if (message) {
        setError(message);
        setSubmitting(false);
        return;
      }
      haptics.light();
      dismissKeyboard(inputRef.current);
      submitCloseTimerRef.current = setTimeout(() => {
        submitCloseTimerRef.current = null;
        if (visibleRef.current) {
          dismissKeyboard(inputRef.current);
          onClose();
        }
      }, 120);
    } catch {
      setError("Something went wrong while saving the folder.");
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onShow={handleModalShow}
      onRequestClose={handleClose}
    >
      <GestureHandlerRootView style={styles.flex}>
        <View
          style={styles.flex}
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
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
          accessibilityLabel="Dismiss create folder"
        />
        <Animated.View
          needsOffscreenAlphaCompositing={reduceMotion}
          renderToHardwareTextureAndroid={reduceMotion}
          style={[
            styles.sheet,
            {
              maxHeight: maxSheetHeight,
              paddingBottom: bottomPadding,
              backgroundColor: theme.colors.surfaceContainerHigh,
              borderColor:
                amoled && isDark
                  ? "rgba(255, 255, 255, 0.1)"
                  : "transparent",
              borderTopWidth: amoled && isDark ? 1 : 0,
              borderTopLeftRadius: theme.shapes.sheet,
              borderTopRightRadius: theme.shapes.sheet,
            },
            sheetStyle,
          ]}
        >
          <GestureDetector gesture={drag}>
            <View collapsable={false} style={styles.handleHit}>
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
          </GestureDetector>
          <ScrollView
            style={styles.scroller}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing[3] }}>
              <Animated.View style={previewStyle}>
                <PaperFolderIcon
                  colorKey={colorKey}
                  iconKey={iconKey === "none" ? null : iconKey}
                  size={52}
                />
              </Animated.View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="titleLarge" style={{ fontWeight: "700" }}>
                  New folder
                </AppText>
                <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
                  Give it a short name, color, and icon.
                </AppText>
              </View>
            </View>

            <TextField
              key={`folder-sheet-${openSession}`}
              inputRef={inputRef}
              label="Folder name"
              value={name}
              onChangeText={(value) => {
                setName(value);
                if (error) {
                  setError(null);
                }
              }}
              placeholder="For example, Reading list"
              containerColor={theme.colors.surfaceContainerHigh}
              maxLength={40}
              error={error}
              editable={visible && !submitting}
              onSubmitEditing={() => {
                void handleCreate();
              }}
            />

            <View style={styles.colorSection}>
              <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
                Folder color
              </AppText>
              <ColorSwatchGrid
                options={FOLDER_SWATCH_OPTIONS}
                selectedKey={colorKey}
                onSelect={setColorKey}
                columns={6}
                swatchSize={40}
                gap={spacing[2]}
              />
            </View>

            <View style={styles.colorSection}>
              <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
                Folder icon
              </AppText>
              <FolderIconPicker
                selectedKey={iconKey}
                onSelect={setIconKey}
                bleedHorizontal={spacing[5]}
              />
            </View>

            <View
              style={[
                styles.privateRow,
                { backgroundColor: theme.colors.surfaceContainer },
              ]}
            >
              <View style={styles.privateCopy}>
                <AppText variant="bodyLarge">Private folder</AppText>
                <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
                  Locked behind biometrics or your device PIN.
                </AppText>
              </View>
              <MaterialHost matchContents>
                <Switch
                  value={isPrivate}
                  onCheckedChange={setIsPrivate}
                  modifiers={[
                    semantics({
                      contentDescription: "Create as private folder",
                    }),
                  ]}
                />
              </MaterialHost>
            </View>

            <View style={styles.actions}>
              <Button
                label="Create folder"
                onPress={() => {
                  void handleCreate();
                }}
                loading={submitting}
                disabled={submitting || name.trim().length === 0}
              />
              <Button
                label="Cancel"
                variant="subtle"
                onPress={handleClose}
                disabled={submitting}
              />
            </View>
          </ScrollView>
        </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    width: "100%",
    borderTopWidth: 1,
    paddingTop: spacing[2],
    overflow: "hidden",
  },
  handleHit: {
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    height: 44,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(128, 120, 138, 0.45)",
  },
  content: {
    paddingHorizontal: spacing[5],
    paddingBottom: spacing[2],
    gap: spacing[4],
  },
  scroller: {
    flexShrink: 1,
  },
  colorSection: {
    gap: spacing[2],
  },
  privateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    borderRadius: 22,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  privateCopy: {
    flex: 1,
    gap: 2,
  },
  actions: {
    gap: 10,
  },
});
