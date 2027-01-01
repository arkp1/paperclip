import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { TextFieldRef } from "@expo/ui/jetpack-compose";

import {
  highlightSwatches,
  highlightTints,
  type HighlightColor,
} from "@/features/reader/services/annotationService";
import { AppDialog } from "@/shared/ui/AppDialog";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { TextField } from "@/shared/ui/TextField";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/features/reader/ReaderAnnotationSheet.styles";
import { useTheme } from "@/theme";

type ReaderAnnotationSheetProps = {
  visible: boolean;
  initialColor: HighlightColor;
  initialNote: string;
  selectedText?: string;
  canDelete: boolean;
  onClose: () => void;
  onDelete: () => void;
  onSave: (color: HighlightColor, note: string) => void;
};

const COLORS = Object.keys(highlightTints) as HighlightColor[];

/**
 * Highlight + note editor for both partial-text and full-paragraph highlights.
 */
export function ReaderAnnotationSheet({
  visible,
  initialColor,
  initialNote,
  selectedText,
  canDelete,
  onClose,
  onDelete,
  onSave,
}: ReaderAnnotationSheetProps) {
  const { theme } = useTheme();
  const [color, setColor] = useState<HighlightColor>(initialColor);
  const [note, setNote] = useState(initialNote);
  const noteInputRef = useRef<TextFieldRef>(null);

  useEffect(() => {
    if (visible) {
      setColor(initialColor);
      setNote(initialNote);
    } else {
      dismissKeyboard(noteInputRef.current);
    }
  }, [initialColor, initialNote, visible]);

  const handleClose = useCallback(() => {
    dismissKeyboard(noteInputRef.current);
    onClose();
  }, [onClose]);

  const handleSave = useCallback(() => {
    dismissKeyboard(noteInputRef.current);
    onSave(color, note.trim());
  }, [color, note, onSave]);

  const handleDelete = useCallback(() => {
    dismissKeyboard(noteInputRef.current);
    onDelete();
  }, [onDelete]);

  return (
    <AppDialog
      visible={visible}
      onRequestClose={handleClose}
      presentation="bottom"
      title={selectedText ? "Edit highlight" : "Highlight paragraph"}
      description="Save a color and an optional note."
      actions={
        <>
          <Button label="Save" onPress={handleSave} />
          {canDelete ? (
            <Button
              label="Remove highlight"
              variant="destructive"
              onPress={handleDelete}
            />
          ) : null}
          <Button label="Cancel" variant="subtle" onPress={handleClose} />
        </>
      }
    >
      <View style={styles.content}>
        {selectedText ? (
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 10,
              borderLeftWidth: 3,
              borderLeftColor: highlightTints[color].border,
              backgroundColor: theme.colors.surfaceContainerLow,
            }}
          >
            <AppText
              variant="bodySmall"
              color={theme.colors.onSurfaceVariant}
              numberOfLines={3}
            >
              “{selectedText}”
            </AppText>
          </View>
        ) : null}
        <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
          Highlight color
        </AppText>
        <View style={styles.colourRow}>
          {COLORS.map((key) => {
            const selected = color === key;
            return (
              <ScalePressable
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={`${key} highlight`}
                accessibilityState={{ checked: selected }}
                onPress={() => setColor(key)}
                style={[
                  styles.swatch,
                  {
                    backgroundColor: highlightSwatches[key].background,
                    borderColor: selected
                      ? theme.colors.onSurface
                      : "rgba(0, 0, 0, 0.10)",
                  },
                ]}
              >
                {selected ? (
                  <MaterialCommunityIcons
                    name="check"
                    size={18}
                    color={highlightSwatches[key].border}
                  />
                ) : null}
              </ScalePressable>
            );
          })}
        </View>

        <TextField
          inputRef={noteInputRef}
          label="Note"
          value={note}
          onChangeText={setNote}
          placeholder="Why does this matter?"
          containerColor={theme.colors.surfaceContainerHigh}
          multiline
          editable={visible}
          maxLength={500}
        />
      </View>
    </AppDialog>
  );
}
