import { Tabs, usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Easing, StyleSheet, View } from "react-native";
import Animated, {
  Easing as ReanimatedEasing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { requestCreateFolder } from "@/features/folders/createFolderEvents";
import { MainSwipePager } from "@/features/navigation/MainSwipePager";
import { useReaderAudio } from "@/features/reader/audio/ReaderAudioProvider";
import { SaveLinkSheet } from "@/features/save-link/components/SaveLinkSheet";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { FloatingBottomNavigation } from "@/shared/ui/FloatingBottomNavigation";
import { FloatingSaveButton } from "@/shared/ui/FloatingSaveButton";
import { FloatingSearchButton } from "@/shared/ui/FloatingSearchButton";
import { TabSwipeArea } from "@/shared/ui/TabSwipeArea";
import { useTheme } from "@/theme";

/**
 * Safety switch: false restores the previous Expo Router Tabs navigator
 * without touching the swipe implementation.
 */
const USE_SWIPE_NAV = true;

function indexForPath(pathname: string): number {
  if (pathname === "/folders") {
    return 1;
  }
  if (pathname === "/settings") {
    return 2;
  }
  return 0;
}

export default function MainLayout() {
  return USE_SWIPE_NAV ? <SwipeMainShell /> : <LegacyMainShell />;
}

function SwipeMainShell() {
  const router = useRouter();
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { expanded: audioExpanded } = useReaderAudio();
  const [activeIndex, setActiveIndex] = useState(() =>
    indexForPath(pathname)
  );
  const [saveVisible, setSaveVisible] = useState(false);
  const dockOpacity = useSharedValue(audioExpanded ? 0 : 1);
  useEffect(() => {
    dockOpacity.value = reduceMotion
      ? audioExpanded
        ? 0
        : 1
      : withTiming(audioExpanded ? 0 : 1, {
          duration: 140,
          easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
        });
  }, [audioExpanded, dockOpacity, reduceMotion]);
  const dockHideStyle = useAnimatedStyle(() => ({
    opacity: dockOpacity.value,
  }));
  const fabMode =
    activeIndex === 2 ? "hidden" : activeIndex === 1 ? "create" : "save";
  const fabModeRef = useRef(fabMode);
  fabModeRef.current = fabMode;

  const handleOpenSearch = useCallback(() => {
    router.push("/search");
  }, [router]);

  const handleFabPress = useCallback(() => {
    if (fabModeRef.current === "create") {
      requestCreateFolder();
    } else {
      setSaveVisible(true);
    }
  }, []);

  const handleCloseSave = useCallback(() => {
    setSaveVisible(false);
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <MainSwipePager
        activeIndex={activeIndex}
        onIndexChange={setActiveIndex}
      />

      <Animated.View
        pointerEvents={audioExpanded ? "none" : "box-none"}
        style={[StyleSheet.absoluteFill, dockHideStyle]}
      >
        {activeIndex <= 1 ? (
          <FloatingSearchButton onPress={handleOpenSearch} />
        ) : null}

        <FloatingSaveButton
          mode={fabMode}
          onPress={handleFabPress}
        />
      </Animated.View>
      <SaveLinkSheet
        visible={saveVisible}
        onClose={handleCloseSave}
        onSaved={handleCloseSave}
      />
    </View>
  );
}

function LegacyMainShell() {
  const { theme } = useTheme();
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();
  const [saveVisible, setSaveVisible] = useState(false);
  const fabMode =
    pathname === "/settings"
      ? "hidden"
      : pathname === "/folders"
        ? "create"
        : "save";

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (pathname === "/folders" || pathname === "/settings") {
          router.navigate("/");
          return true;
        }
        if (pathname === "/") {
          BackHandler.exitApp();
          return true;
        }
        if (!router.canGoBack()) {
          router.replace("/");
          return true;
        }
        return false;
      }
    );
    return () => subscription.remove();
  }, [pathname, router]);

  return (
    <View style={{ flex: 1 }}>
      <TabSwipeArea>
        <Tabs
          detachInactiveScreens={false}
          screenOptions={{
            headerShown: false,
            lazy: false,
            animation: reduceMotion ? "none" : "shift",
            sceneStyleInterpolator: ({ current }) => ({
              sceneStyle: {
                transform: [
                  {
                    translateX: current.progress.interpolate({
                      inputRange: [-1, 0, 1],
                      outputRange: [-44, 0, 44],
                    }),
                  },
                ],
              },
            }),
            transitionSpec: reduceMotion
              ? undefined
              : {
                  animation: "timing",
                  config: {
                    duration: 240,
                    easing: Easing.bezier(0.2, 0, 0, 1),
                  },
                },
            sceneStyle: { backgroundColor: theme.colors.background },
          }}
          tabBar={(props) => <FloatingBottomNavigation {...props} />}
        >
          <Tabs.Screen name="index" options={{ title: "Home" }} />
          <Tabs.Screen name="folders" options={{ title: "Folders" }} />
          <Tabs.Screen name="settings" options={{ title: "Settings" }} />
        </Tabs>
      </TabSwipeArea>

      {pathname === "/" || pathname === "/folders" ? (
        <FloatingSearchButton onPress={() => router.push("/search")} />
      ) : null}

      <FloatingSaveButton
        mode={fabMode}
        onPress={() => {
          if (fabMode === "create") {
            requestCreateFolder();
          } else {
            setSaveVisible(true);
          }
        }}
      />
      <SaveLinkSheet
        visible={saveVisible}
        onClose={() => setSaveVisible(false)}
        onSaved={() => {
          setSaveVisible(false);
        }}
      />
    </View>
  );
}
