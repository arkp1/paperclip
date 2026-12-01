import { useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { Switch } from "@expo/ui/jetpack-compose";
import { semantics } from "@expo/ui/jetpack-compose/modifiers";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { validateFolderName } from "@/features/folders/validation";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { MaterialHost } from "@/shared/ui/MaterialHost";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { TextField } from "@/shared/ui/TextField";
import type { TextFieldRef } from "@expo/ui/jetpack-compose";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { spacing, useTheme } from "@/theme";
import {
  defaultFolderColorKey,
  folderColors,
  type FolderColorKey,
} from "@/theme";

type FolderNameSheetProps = {
  visible: boolean;
  onClose: () => void;
  onSubmit: (
    name: string,
    colorKey: FolderColorKey,
    isPrivate: boolean
  ) => Promise<string | null>;
};

const COLOR_KEYS = Object.keys(folderColors) as FolderColorKey[];
const OPEN_MS = 280;
const CLOSE_MS = 220;
const EASE = Easing.bezier(0.2, 0, 0, 1);

export function FolderNameSheet({
  visible,
  onClose,
  onSubmit,
}: FolderNameSheetProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const height = Dimensions.get("screen").height;
  const reduceMotion = useReducedMotion();
  const sheetTravel = Math.max(520, height * 0.8);
  const offset = useSharedValue(sheetTravel);
  const dragStart = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);
  const visibleRef = useRef(visible);
  const [name, setName] = useState("");
  const [colorKey, setColorKey] = useState<FolderColorKey>(
    defaultFolderColorKey
  );
  const [isPrivate, setIsPrivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const inputRef = useRef<TextFieldRef>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (focusTimer.current) {
        clearTimeout(focusTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setName("");
      setColorKey(defaultFolderColorKey);
      setIsPrivate(false);
      setError(null);
      setSubmitting(false);
      if (focusTimer.current) {
        clearTimeout(focusTimer.current);
      }
      // Focus only after the entrance has settled; auto-focusing during the
      // spring causes the keyboard and sheet to fight over layout.
      focusTimer.current = setTimeout(
        () => {
          void inputRef.current?.focus();
        },
        reduceMotion ? 0 : 300
      );
      if (reduceMotion) {
        offset.value = 0;
      } else {
        offset.value = sheetTravel;
        offset.value = withSpring(0, {
          damping: 27,
          stiffness: 260,
          mass: 0.9,
          overshootClamping: true,
        });
      }
      return;
    }
    if (!mounted) {
      return;
    }
    if (focusTimer.current) {
      clearTimeout(focusTimer.current);
      focusTimer.current = null;
    }
    Keyboard.dismiss();
    if (reduceMotion) {
      offset.value = sheetTravel;
      setMounted(false);
      return;
    }
    offset.value = withTiming(
      sheetTravel,
      { duration: CLOSE_MS, easing: EASE },
      (finished) => {
        if (finished && !visibleRef.current) {
          runOnJS(setMounted)(false);
        }
      }
    );
    // Visibility drives the sheet lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const sheetStyle = useAnimatedStyle(() => {
    const progress = Math.max(
      0,
      Math.min(1, 1 - offset.value / sheetTravel)
    );
    return {
      transform: [
        { translateY: offset.value },
        { scale: 0.985 + progress * 0.015 },
      ],
    };
  });
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - offset.value / sheetTravel) * 0.44,
  }));

  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      dragStart.value = offset.value;
    })
    .onUpdate((event) => {
      offset.value = Math.max(0, dragStart.value + event.translationY);
    })
    .onEnd((event) => {
      if (offset.value > 96 || event.velocityY > 850) {
        runOnJS(onClose)();
        return;
      }
      offset.value = withSpring(0, {
        damping: 28,
        stiffness: 300,
        overshootClamping: true,
      });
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
    try {
      const message = await onSubmit(validation.name, colorKey, isPrivate);
      if (message) {
        setError(message);
        setSubmitting(false);
        return;
      }
      Keyboard.dismiss();
      setTimeout(onClose, 120);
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
      onRequestClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
    >
      <GestureHandlerRootView style={styles.flex}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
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
          onPress={() => {
            if (!submitting) {
              onClose();
            }
          }}
          accessibilityLabel="Dismiss create folder"
        />
        <Animated.View
          style={[
            styles.sheet,
            {
              maxHeight: Math.max(
                320,
                height - insets.top - keyboardHeight - 16
              ),
              paddingBottom: Math.max(insets.bottom, spacing[3]),
              backgroundColor: theme.colors.popup,
              borderColor: theme.colors.popupBorder,
              borderTopLeftRadius: theme.shapes.sheet,
              borderTopRightRadius: theme.shapes.sheet,
            },
            sheetStyle,
          ]}
        >
          <GestureDetector gesture={drag}>
            <View collapsable={false} style={styles.handleHit}>
              <View style={styles.handle} />
            </View>
          </GestureDetector>
          <ScrollView
            style={styles.scroller}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            <AppText variant="titleLarge">New folder</AppText>
            <AppText variant="bodySmall" color={theme.colors.popupMuted}>
              Give it a short name and a colour.
            </AppText>

            <TextField
              key={mounted ? "folder-sheet-open" : "folder-sheet-closed"}
              label="Folder name"
              value={name}
              onChangeText={(value) => {
                setName(value);
                if (error) {
                  setError(null);
                }
              }}
              placeholder="For example, Reading list"
              autoFocus={false}
              inputRef={inputRef}
              maxLength={40}
              error={error}
              editable={!submitting}
              onSubmitEditing={() => {
                void handleCreate();
              }}
            />

            <View style={styles.colorSection}>
              <AppText variant="bodySmall" color={theme.colors.popupMuted}>
                Folder colour
              </AppText>
              <View style={styles.colorRow}>
                {COLOR_KEYS.map((key) => {
                  const selected = colorKey === key;
                  return (
                    <ScalePressable
                      key={key}
                      accessibilityRole="radio"
                      accessibilityLabel={`${key} folder colour`}
                      accessibilityState={{ checked: selected }}
                      onPress={() => {
                        haptics.selection();
                        setColorKey(key);
                      }}
                      scaleTo={0.9}
                      style={[
                        styles.swatch,
                        {
                          backgroundColor: folderColors[key].background,
                          borderColor: selected
                            ? theme.colors.onSurface
                            : "transparent",
                        },
                      ]}
                    >
                      {selected ? (
                        <MaterialCommunityIcons
                          name="check"
                          size={18}
                          color={folderColors[key].foreground}
                        />
                      ) : null}
                    </ScalePressable>
                  );
                })}
              </View>
            </View>

            <View
              style={[
                styles.privateRow,
                { borderColor: theme.colors.popupBorder },
              ]}
            >
              <View style={styles.privateCopy}>
                <AppText variant="bodyLarge">Private folder</AppText>
                <AppText variant="bodySmall" color={theme.colors.popupMuted}>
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
                disabled={submitting}
              />
              <Button
                label="Cancel"
                variant="text"
                onPress={onClose}
                disabled={submitting}
              />
            </View>
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    width: "100%",
    borderTopWidth: StyleSheet.hairlineWidth,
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
  colorRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing[3],
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  privateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing[3],
  },
  privateCopy: {
    flex: 1,
    gap: 2,
  },
  actions: {
    gap: spacing[2],
  },
});
