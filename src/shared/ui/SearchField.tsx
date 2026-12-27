import { useEffect, useRef, useState, type ComponentRef } from "react";
import { TextInput, View } from "react-native";

import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/shared/ui/SearchField.styles";
import { shapes, useTheme } from "@/theme";

type SearchFieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
};

/**
 * M3 Expressive full-pill search input (`surfaceContainerHigh`) with 44×44
 * clear tap target. Focus is requested after the screen transition so the
 * Android keyboard opens reliably without flashing.
 */
export function SearchField({
  value,
  onChangeText,
  placeholder = "Search your library",
  autoFocus = false,
}: SearchFieldProps) {
  const { theme } = useTheme();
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

  return (
    <View
      style={[
        styles.container,
        hasValue ? styles.containerWithClear : null,
        {
          backgroundColor: theme.colors.surfaceContainerHigh,
          borderRadius: shapes.pillRadius,
          borderWidth: focused ? 1.5 : 0,
          borderColor: focused ? theme.colors.primary : "transparent",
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
        <ExpressivePressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => {
            onChangeText("");
            inputRef.current?.focus();
          }}
          rippleVariant="borderless"
          rippleRadius={20}
          style={styles.clearButton}
        >
          <View
            style={[
              styles.clearInner,
              { backgroundColor: theme.colors.surfaceContainer },
            ]}
          >
            <MaterialCommunityIcons
              name="close"
              size={16}
              color={theme.colors.onSurfaceVariant}
            />
          </View>
        </ExpressivePressable>
      ) : null}
    </View>
  );
}
