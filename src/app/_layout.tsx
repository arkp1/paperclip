import { useEffect } from "react";
import { useFonts } from "expo-font";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as SplashScreen from "expo-splash-screen";
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ShareIntentProvider } from "expo-share-intent";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ShareIntentRouter } from "@/features/save-link/components/ShareIntentRouter";
import { ReaderAudioHost } from "@/features/reader/audio/ReaderAudioHost";
import { ReaderAudioProvider } from "@/features/reader/audio/ReaderAudioProvider";
import { WidgetRefreshBridge } from "@/features/widgets/WidgetRefreshBridge";
import { DatabaseGate } from "@/shared/ui/DatabaseGate";
import { AppAlertHost } from "@/shared/ui/appAlert";
import { AppSnackbarHost } from "@/shared/ui/appSnackbar";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { installSafeConsole } from "@/shared/utils/safeLog";
import { ThemeProvider, useTheme } from "@/theme";

installSafeConsole();
void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    ...MaterialCommunityIcons.font,
    "GoogleSansFlex-Regular": require("../../assets/fonts/GoogleSansFlex-Variable.ttf"),
    GoogleSansFlex: require("../../assets/fonts/GoogleSansFlex-Variable.ttf"),
    "Google Sans Flex": require("../../assets/fonts/GoogleSansFlex-Variable.ttf"),
    "NotoSerif-Regular": require("../../assets/fonts/NotoSerif-Variable.ttf"),
    "JetBrainsMono-Regular": require("../../assets/fonts/JetBrainsMono-Variable.ttf"),
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ShareIntentProvider options={{ resetOnBackground: true }}>
        <SafeAreaProvider>
          <ThemeProvider>
            <AppAlertHost />
            <ReaderAudioProvider>
              <AppSnackbarHost />
              <DatabaseGate>
                <View style={{ flex: 1 }}>
                  <ShareIntentRouter />
                  <WidgetRefreshBridge />
                  <ThemedNavigator />
                </View>
              </DatabaseGate>
            </ReaderAudioProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </ShareIntentProvider>
    </GestureHandlerRootView>
  );
}

function ThemedNavigator() {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const defaultAnimation = reduceMotion ? "none" : "ios_from_right";
  const searchAnimation = reduceMotion ? "none" : "fade";
  const drillInAnimation = reduceMotion ? "none" : "fade_from_bottom";
  const baseTheme = theme.scheme === "dark" ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      background: theme.colors.background,
      card: theme.colors.surface,
      text: theme.colors.onSurface,
      border: theme.colors.outlineVariant,
      primary: theme.colors.primary,
      notification: theme.colors.error,
    },
  };

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <StatusBar style={theme.scheme === "dark" ? "light" : "dark"} />
        <Stack
          screenOptions={{
            headerShown: false,
            presentation: "card",
            animation: defaultAnimation,
            contentStyle: { backgroundColor: theme.colors.background },
          }}
        >
          <Stack.Screen name="(main)" />
          <Stack.Screen
            name="search"
            options={{ animation: searchAnimation }}
          />
          <Stack.Screen
            name="folders/[folderId]"
            options={{ animation: drillInAnimation }}
          />
          <Stack.Screen
            name="folders/private"
            options={{ animation: drillInAnimation }}
          />
          <Stack.Screen
            name="bookmarks/all"
            options={{ animation: drillInAnimation }}
          />
          <Stack.Screen
            name="bookmarks/favourites"
            options={{ animation: drillInAnimation }}
          />
          <Stack.Screen
            name="bookmarks/uncategorized"
            options={{ animation: drillInAnimation }}
          />
          <Stack.Screen
            name="read/[bookmarkId]"
            options={{ animation: drillInAnimation }}
          />
        </Stack>
        <ReaderAudioHost />
      </View>
    </NavigationThemeProvider>
  );
}

