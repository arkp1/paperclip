import type { ReactNode, Ref } from "react";
import {
  OutlinedTextField,
  Shape,
  Text,
  useNativeState,
  type TextFieldKeyboardType,
  type TextFieldRef,
} from "@expo/ui/jetpack-compose";
import { fillMaxWidth, padding } from "@expo/ui/jetpack-compose/modifiers";

import { useDialogVisible } from "@/shared/ui/AppDialog";
import { MaterialHost } from "@/shared/ui/MaterialHost";
import { styles } from "@/styles/shared/ui/TextField.styles";
import { useTheme } from "@/theme";

type TextFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  error?: string | null;
  autoFocus?: boolean;
  maxLength?: number;
  multiline?: boolean;
  editable?: boolean;
  keyboardType?: TextFieldKeyboardType;
  onSubmitEditing?: () => void;
  inputRef?: Ref<TextFieldRef>;
  containerColor?: string;
  indicatorColor?: string;
  shapeRadius?: number;
  trailingIcon?: ReactNode;
};

/**
 * Native Material 3 outlined text field. The native field owns its editing
 * buffer; remount it with a `key` when the initial value must change (for
 * example when a dialog reopens for a different folder).
 */
export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  autoFocus = false,
  maxLength,
  multiline = false,
  editable = true,
  keyboardType = "text",
  onSubmitEditing,
  inputRef,
  containerColor,
  indicatorColor,
  shapeRadius,
  trailingIcon,
}: TextFieldProps) {
  const { theme } = useTheme();
  const { colors, shapes } = theme;
  const dialogVisible = useDialogVisible();
  const effectiveEditable = editable && dialogVisible;
  const resolvedShapeRadius =
    shapeRadius ?? (multiline ? shapes.inputMultiline : shapes.input);
  const pillTextModifiers = multiline ? undefined : [padding(4, 0, 4, 0)];
  const state = useNativeState(value);
  const hasError = Boolean(error);

  return (
    <MaterialHost matchContents={{ vertical: true }} style={styles.host}>
      <OutlinedTextField
        ref={inputRef}
        value={state}
        onValueChange={onChangeText}
        autoFocus={autoFocus && effectiveEditable}
        enabled={effectiveEditable}
        singleLine={!multiline}
        minLines={multiline ? 3 : undefined}
        maxLength={maxLength}
        isError={hasError}
        textStyle={{ fontFamily: "GoogleSansFlex-Regular" }}
        shape={Shape.RoundedCorner({
          cornerRadii: {
            topStart: resolvedShapeRadius,
            topEnd: resolvedShapeRadius,
            bottomStart: resolvedShapeRadius,
            bottomEnd: resolvedShapeRadius,
          },
        })}
        keyboardOptions={{
          imeAction: onSubmitEditing ? "done" : "default",
          keyboardType,
        }}
        keyboardActions={onSubmitEditing ? { onDone: () => onSubmitEditing() } : undefined}
        colors={{
          focusedTextColor: colors.onSurface,
          unfocusedTextColor: colors.onSurface,
          errorTextColor: colors.onSurface,
          focusedContainerColor: containerColor ?? colors.surface,
          unfocusedContainerColor: containerColor ?? colors.surface,
          errorContainerColor: containerColor ?? colors.surface,
          disabledContainerColor: colors.surfaceContainer,
          cursorColor: colors.primary,
          errorCursorColor: colors.error,
          focusedIndicatorColor: colors.primary,
          unfocusedIndicatorColor: indicatorColor ?? colors.outline,
          errorIndicatorColor: colors.error,
          focusedLabelColor: colors.primary,
          unfocusedLabelColor: colors.onSurfaceVariant,
          errorLabelColor: colors.error,
          focusedPlaceholderColor: colors.onSurfaceVariant,
          unfocusedPlaceholderColor: colors.onSurfaceVariant,
          focusedSupportingTextColor: colors.onSurfaceVariant,
          unfocusedSupportingTextColor: colors.onSurfaceVariant,
          errorSupportingTextColor: colors.error,
        }}
        modifiers={[fillMaxWidth()]}
      >
        <OutlinedTextField.Label>
          <Text
            style={{ fontFamily: "GoogleSansFlex-Regular" }}
            modifiers={pillTextModifiers}
          >
            {label}
          </Text>
        </OutlinedTextField.Label>

        {placeholder ? (
          <OutlinedTextField.Placeholder>
            <Text
              style={{ fontFamily: "GoogleSansFlex-Regular" }}
              modifiers={pillTextModifiers}
            >
              {placeholder}
            </Text>
          </OutlinedTextField.Placeholder>
        ) : null}

        {error ? (
          <OutlinedTextField.SupportingText>
            <Text style={{ fontFamily: "GoogleSansFlex-Regular" }}>{error}</Text>
          </OutlinedTextField.SupportingText>
        ) : null}

        {trailingIcon ? (
          <OutlinedTextField.TrailingIcon>{trailingIcon}</OutlinedTextField.TrailingIcon>
        ) : null}
      </OutlinedTextField>
    </MaterialHost>
  );
}


