import { useEffect, useRef, useState, type ComponentRef } from "react";
import { TextInput, View } from "react-native";

import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/shared/ui/SearchField.styles";
import { useTheme } from "@/theme";

type SearchFieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
};

/**
 * Pill-shaped search input with an inline clear button. Focus is requested
 * after the screen transition so the Android keyboard opens reliably, and
 * clearing keeps the input focused.
 */
export function SearchField({
  value,
  onChangeText,
  placeholder = "Search your library",
  autoFocus = false,
}: SearchFieldProps) {
  const { theme, isDark, amoled } = useTheme();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!autoFocus) {
      return;
    }

    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 280);

    return () => {
      clearTimeout(timer);
    };
  }, [autoFocus]);

  const hasValue = value.length > 0;
  const isAmoled = amoled && isDark;
  const backgroundColor = isAmoled
    ? theme.colors.surfaceContainer
    : theme.colors.surfaceContainerLow;
  const borderColor = focused
    ? theme.colors.primary
    : isAmoled
      ? "rgba(255, 255, 255, 0.11)"
      : theme.colors.outlineVariant;

  return (
    <View
      style={[
        styles.container,
        hasValue ? styles.containerWithClear : null,
        {
          backgroundColor,
          borderColor,
          borderRadius: theme.shapes.input,
        },
      ]}
    >
      <MaterialCommunityIcons
        name="magnify"
        size={20}
        color={focused ? theme.colors.primary : theme.colors.onSurfaceVariant}
      />

      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.onSurfaceVariant}
        selectionColor={theme.colors.primary}
        cursorColor={theme.colors.primary}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Search saved links"
        style={[styles.input, { color: theme.colors.onSurface }]}
      />

      {hasValue ? (
        <ScalePressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={6}
          onPress={() => {
            onChangeText("");
            inputRef.current?.focus();
          }}
          scaleTo={0.88}
          style={[
            styles.clearButton,
            { backgroundColor: theme.colors.surfaceContainerHigh },
          ]}
        >
          <MaterialCommunityIcons
            name="close"
            size={16}
            color={theme.colors.onSurfaceVariant}
          />
        </ScalePressable>
      ) : null}
    </View>
  );
}
