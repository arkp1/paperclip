import type { PropsWithChildren } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "@/theme";

type ScreenProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  topInset?: boolean;
}>;

/**
 * Shared screen background and status-bar inset. Screens own their own
 * scrolling so lists can stay virtualized.
 */
export function Screen({ children, style, topInset = true }: ScreenProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: theme.colors.background,
          paddingTop: topInset ? insets.top : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
