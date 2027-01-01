import { StyleSheet, View } from "react-native";
import {
  Button as FilledButton,
  FilledTonalButton,
  OutlinedButton,
  Shape,
  Text,
  TextButton,
} from "@expo/ui/jetpack-compose";
import { alpha, fillMaxSize } from "@expo/ui/jetpack-compose/modifiers";

import { MaterialHost } from "@/shared/ui/MaterialHost";
import { styles } from "@/styles/shared/ui/Button.styles";
import { useTheme } from "@/theme";
import type { ColorScheme } from "@/theme/colors";

export type ButtonVariant =
  | "filled"
  | "tonal"
  | "subtle"
  | "outlined"
  | "text"
  | "destructive";

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
};

const buttonByVariant = {
  filled: FilledButton,
  tonal: FilledTonalButton,
  subtle: FilledTonalButton,
  outlined: OutlinedButton,
  text: TextButton,
  destructive: FilledButton,
} as const;

function getButtonColors(
  variant: ButtonVariant,
  colors: ColorScheme,
  isDark: boolean,
  amoled: boolean
) {
  switch (variant) {
    case "filled":
      return {
        containerColor: colors.primary,
        contentColor: colors.onPrimary,
        disabledContainerColor: colors.primary,
        disabledContentColor: colors.onPrimary,
      };
    case "tonal":
      return {
        containerColor: colors.primaryContainer,
        contentColor: colors.onPrimaryContainer,
        disabledContainerColor: colors.primaryContainer,
        disabledContentColor: colors.onPrimaryContainer,
      };
    case "subtle": {
      const containerColor = isDark
        ? amoled
          ? "#2A2A2E"
          : colors.surfaceContainerHighest
        : colors.surfaceContainer;
      return {
        containerColor,
        contentColor: colors.onSurface,
        disabledContainerColor: containerColor,
        disabledContentColor: colors.onSurfaceVariant,
      };
    }
    case "outlined":
      return {
        containerColor: "transparent",
        contentColor: colors.onSurface,
        disabledContainerColor: "transparent",
        disabledContentColor: colors.onSurfaceVariant,
      };
    case "text":
      return {
        containerColor: "transparent",
        contentColor: colors.primary,
        disabledContainerColor: "transparent",
        disabledContentColor: colors.onSurfaceVariant,
      };
    case "destructive": {
      // Crisp high-contrast crimson pill with pure white text across all modes
      // (#D32F2F achieves ~4.98:1 contrast on dark mode, #C62828 ~5.63:1 on light).
      const containerColor = isDark ? "#D32F2F" : "#C62828";
      return {
        containerColor,
        contentColor: "#FFFFFF",
        disabledContainerColor: containerColor,
        disabledContentColor: "#FFFFFF",
      };
    }
  }
}

/**
 * Native Material 3 button. Paperclip uses the pill shape from the design
 * system for every prominent action.
 */
export function Button({
  label,
  onPress,
  variant = "filled",
  disabled = false,
  loading = false,
}: ButtonProps) {
  const { theme, isDark, amoled } = useTheme();
  const Component = buttonByVariant[variant];
  const isInactive = disabled || loading;
  const colors = getButtonColors(variant, theme.colors, isDark, amoled);

  const isFilledGlow = variant === "filled" || variant === "destructive";
  const isTonalBordered = variant === "subtle" || variant === "tonal";
  const glowColor =
    variant === "destructive"
      ? isDark
        ? "#E53935"
        : "#C62828"
      : theme.colors.primary;
  const subtleBorderColor = isDark
    ? "rgba(255, 255, 255, 0.1)"
    : "rgba(0, 0, 0, 0.08)";

  return (
    <View
      style={[
        styles.host,
        localStyles.wrapper,
        isFilledGlow && !isDark && !isInactive
          ? {
              shadowColor: glowColor,
              shadowOpacity: 0.28,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 4 },
              elevation: 3,
            }
          : null,
        isTonalBordered
          ? {
              borderWidth: 1,
              borderColor: subtleBorderColor,
            }
          : null,
      ]}
    >
      <MaterialHost style={localStyles.hostFill}>
        <Component
          onClick={isInactive ? undefined : onPress}
          enabled={!isInactive}
          colors={colors}
          shape={Shape.Pill({})}
          modifiers={isInactive ? [fillMaxSize(), alpha(0.42)] : [fillMaxSize()]}
        >
          <Text
            style={{
              fontFamily: "GoogleSansFlex-Regular",
              fontWeight: "600",
              letterSpacing: -0.2,
            }}
          >
            {loading ? `${label}…` : label}
          </Text>
        </Component>
      </MaterialHost>
    </View>
  );
}

const localStyles = StyleSheet.create({
  wrapper: {
    borderRadius: 999,
    overflow: "visible",
    position: "relative",
  },
  hostFill: {
    flex: 1,
    width: "100%",
    height: "100%",
    borderRadius: 999,
    overflow: "hidden",
  },
});


