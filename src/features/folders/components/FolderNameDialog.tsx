import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { TextFieldRef } from "@expo/ui/jetpack-compose";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { FolderIconPicker } from "@/features/folders/components/FolderIconPicker";
import { PaperFolderIcon } from "@/features/folders/components/PaperFolderIcon";
import {
  normalizeFolderIconKey,
  type FolderIconKey,
} from "@/features/folders/folderIcons";
import { validateFolderName } from "@/features/folders/validation";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppDialog } from "@/shared/ui/AppDialog";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import {
  ColorSwatchGrid,
  type ColorSwatchOption,
} from "@/shared/ui/ColorSwatchGrid";
import { TextField } from "@/shared/ui/TextField";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/features/folders/FolderNameDialog.styles";
import {
  defaultFolderColorKey,
  folderColors,
  folderSwatches,
  resolveFolderColorKey,
  spacing,
  type FolderColorKey,
  useTheme,
} from "@/theme";

type FolderNameDialogProps = {
  visible: boolean;
  title: string;
  description?: string;
  initialValue?: string;
  initialColorKey?: FolderColorKey | null;
  initialIconKey?: string | null;
  confirmLabel: string;
  autoFocus?: boolean;
  onClose: () => void;
  /** Resolves to an error message, or null when the folder was saved. */
  onSubmit: (
    name: string,
    colorKey: FolderColorKey,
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

export function FolderNameDialog({
  visible,
  title,
  description,
  initialValue = "",
  initialColorKey,
  initialIconKey,
  confirmLabel,
  autoFocus = false,
  onClose,
  onSubmit,
}: FolderNameDialogProps) {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const [name, setName] = useState(initialValue);
  const [colorKey, setColorKey] = useState<FolderColorKey>(
    resolveFolderColorKey(initialColorKey) ?? defaultFolderColorKey
  );
  const [iconKey, setIconKey] = useState<FolderIconKey>(() =>
    normalizeFolderIconKey(initialIconKey)
  );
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
  const [openSession, setOpenSession] = useState(0);
  const wasVisible = useRef(false);
  const visibleRef = useRef(visible);
  const submittingRef = useRef(submitting);
  const inputRef = useRef<TextFieldRef>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  visibleRef.current = visible;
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

  useEffect(() => {
    if (visible && !wasVisible.current) {
      cancelPendingTimers();
      setOpenSession((session) => session + 1);
      setName(initialValue);
      setColorKey(
        resolveFolderColorKey(initialColorKey) ?? defaultFolderColorKey
      );
      setIconKey(normalizeFolderIconKey(initialIconKey));
      setError(null);
      setSubmitting(false);
    } else if (!visible && wasVisible.current) {
      cancelPendingTimers();
      dismissKeyboard(inputRef.current);
    }
    wasVisible.current = visible;
  }, [cancelPendingTimers, initialColorKey, initialIconKey, initialValue, visible]);

  useEffect(
    () => () => {
      cancelPendingTimers();
    },
    [cancelPendingTimers]
  );

  const handleModalShow = useCallback(() => {
    if (!autoFocus || !visibleRef.current || submittingRef.current) {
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
    }, 80);
  }, [autoFocus]);

  const handleClose = useCallback(() => {
    if (submittingRef.current) {
      return;
    }
    cancelPendingTimers();
    dismissKeyboard(inputRef.current);
    onClose();
  }, [cancelPendingTimers, onClose]);

  const handleConfirm = async () => {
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
        iconKey === "none" ? null : iconKey
      );
      if (message) {
        setError(message);
        setSubmitting(false);
        return;
      }
      haptics.light();
      // Let the IME start retracting before the modal begins its exit.
      // Keeping the submit state set avoids a button/layout flash mid-close.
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
    <AppDialog
      visible={visible}
      onShow={handleModalShow}
      onDismiss={() => {
        if (!visibleRef.current) {
          setError(null);
          setSubmitting(false);
        }
      }}
      onRequestClose={handleClose}
      headerIcon={
        <Animated.View style={previewStyle}>
          <PaperFolderIcon
            colorKey={colorKey}
            iconKey={iconKey === "none" ? null : iconKey}
            size={54}
          />
        </Animated.View>
      }
      tone="accent"
      title={title}
      description={description}
      actions={
        <>
          <Button
            label={confirmLabel}
            onPress={() => {
              void handleConfirm();
            }}
            loading={submitting}
            disabled={submitting}
          />
          <Button
            label="Cancel"
            variant="subtle"
            onPress={handleClose}
            disabled={submitting}
          />
        </>
      }
    >
      <View>
        <TextField
          key={`folder-name-${openSession}`}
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
            void handleConfirm();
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
            gap={spacing[1]}
          />
        </View>

        <View style={styles.colorSection}>
          <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
            Folder icon
          </AppText>
          <FolderIconPicker
            selectedKey={iconKey}
            onSelect={setIconKey}
            bleedHorizontal={spacing[6]}
          />
        </View>
      </View>
    </AppDialog>
  );
}
