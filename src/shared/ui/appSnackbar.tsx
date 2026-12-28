import { useEffect, useRef, useState } from "react";
import { usePathname } from "expo-router";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";
import { AppText } from "@/shared/ui/AppText";
import { getBarBottomOffset } from "@/shared/ui/FloatingBottomNavigation";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { CAPSULE_HEIGHT } from "@/styles/shared/ui/FloatingBottomNavigation.styles";
import { useTheme } from "@/theme";

type Listener = (message: string) => void;

let listener: Listener | null = null;

const TAB_ROUTES = new Set(["/", "/folders", "/settings"]);

export const appSnackbar = {
  show(message: string): void {
    listener?.(message);
  },
};

export function AppSnackbarHost() {
  const { isDark } = useTheme();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const audioInset = useReaderAudioInset();
  const reduceMotion = useReducedMotion();
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    listener = (next) => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
      setMessage(next);
      timer.current = setTimeout(() => {
        setMessage(null);
        timer.current = null;
      }, 3200);
    };
    return () => {
      listener = null;
      if (timer.current) {
        clearTimeout(timer.current);
      }
    };
  }, []);

  if (!message) {
    return null;
  }

  const isTabScreen = TAB_ROUTES.has(pathname);
  const bottomOffset = isTabScreen
    ? getBarBottomOffset(insets.bottom) + CAPSULE_HEIGHT + 16
    : insets.bottom + 16 + audioInset;

  return (
    <View
      pointerEvents="none"
      style={[styles.container, { bottom: bottomOffset }]}
    >
      <Animated.View
        needsOffscreenAlphaCompositing
        renderToHardwareTextureAndroid
        entering={reduceMotion ? undefined : FadeInDown.duration(160)}
        exiting={reduceMotion ? undefined : FadeOutDown.duration(120)}
        pointerEvents="none"
        accessibilityLiveRegion="polite"
        style={[
          styles.snackbar,
          {
            backgroundColor: isDark ? "#1C1C1E" : "#1F1F1F",
            borderColor: isDark ? "rgba(255, 255, 255, 0.14)" : "transparent",
            borderWidth: isDark ? 1 : 0,
          },
        ]}
      >
        <AppText variant="bodyMedium" color="#FFFFFF" numberOfLines={2}>
          {message}
        </AppText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 100,
    alignItems: "center",
  },
  snackbar: {
    alignSelf: "center",
    maxWidth: "90%",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    elevation: 8,
    shadowColor: "#000000",
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
});
