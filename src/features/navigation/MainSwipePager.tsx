import { useNavigation, usePathname, useRouter, type Href } from "expo-router";
import { memo, startTransition, useCallback, useEffect, useRef } from "react";
import { BackHandler, StyleSheet, View, useWindowDimensions } from "react-native";
import { scheduleAfterTransition } from "@/shared/utils/scheduleAfterTransition";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { FoldersScreen } from "@/features/folders/screens/FoldersScreen";
import { HomeScreen } from "@/features/home/screens/HomeScreen";
import {
  indexForMainTabPath,
  shouldSyncMainTabRoute,
  type MainTabPath,
} from "@/features/navigation/mainTabRouteSync";
import { PagerTabActiveContext } from "@/features/navigation/pagerFocusContext";
import { SettingsScreen } from "@/features/settings/screens/SettingsScreen";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { useReaderAudio } from "@/features/reader/audio/ReaderAudioProvider";
import { MainTabBar, type MainTabKey } from "@/shared/ui/MainTabBar";
import {
  TabSwipeControlContext,
  TabSwipePagerGestureContext,
} from "@/shared/ui/TabSwipeArea";
import { styles } from "@/styles/shared/ui/MainSwipePager.styles";
import { useTheme } from "@/theme";

const ROUTES: { key: MainTabKey; path: MainTabPath & Href }[] = [
  { key: "index", path: "/" },
  { key: "folders", path: "/folders" },
  { key: "settings", path: "/settings" },
];

const PAGE_COUNT = ROUTES.length;

const HomePage = memo(HomeScreen);
const FoldersPage = memo(FoldersScreen);
const SettingsPage = memo(SettingsScreen);
const HORIZONTAL_ACTIVATION = 14;
const SETTLE_DURATION = 240;
const PAGER_SPRING = {
  damping: 22,
  stiffness: 280,
  mass: 0.7,
} as const;

function clampIndex(index: number): number {
  "worklet";
  return Math.max(0, Math.min(PAGE_COUNT - 1, index));
}

/**
 * Three permanently mounted main screens in a horizontal row. A single Pan
 * gesture owns the horizontal axis and translates the row with the finger on
 * the UI thread; vertical scrolling stays with the screens themselves.
 */
export function MainSwipePager({
  activeIndex,
  onIndexChange,
}: {
  activeIndex: number;
  onIndexChange: (index: number) => void;
}) {
  const { theme } = useTheme();
  const navigation = useNavigation();
  const router = useRouter();
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { expanded: audioExpanded } = useReaderAudio();
  const tabBarOpacity = useSharedValue(audioExpanded ? 0 : 1);
  useEffect(() => {
    tabBarOpacity.value = reduceMotion
      ? audioExpanded
        ? 0
        : 1
      : withTiming(audioExpanded ? 0 : 1, {
          duration: 140,
          easing: Easing.out(Easing.cubic),
        });
  }, [audioExpanded, reduceMotion, tabBarOpacity]);
  const tabBarHideStyle = useAnimatedStyle(() => ({
    opacity: tabBarOpacity.value,
  }));
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.max(1, windowWidth);

  const progress = useSharedValue(activeIndex);
  const startProgress = useSharedValue(activeIndex);
  const panActivated = useSharedValue(false);
  const panEnded = useSharedValue(false);
  const activeRef = useRef(activeIndex);
  // Keep pathname & focus refs synchronous so late callbacks never observe a
  // stale main-tab path during a child-screen push.
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const isFocusedRef = useRef(navigation.isFocused());
  const routeSyncTokenRef = useRef(0);
  const routeSyncTaskRef = useRef<{ cancel: () => void } | null>(null);
  const noopCarouselControl = useCallback((_active: boolean) => {}, []);

  const cancelPendingRouteSync = useCallback(() => {
    routeSyncTokenRef.current += 1;
    routeSyncTaskRef.current?.cancel();
    routeSyncTaskRef.current = null;
  }, []);

  // Cancel any in-flight pager spring when a child route pushes or takes focus
  // so stale animations/gestures can never bounce navigation back.
  useEffect(() => {
    const unsubscribeBlur = navigation.addListener("blur", () => {
      isFocusedRef.current = false;
      cancelPendingRouteSync();
      cancelAnimation(progress);
      progress.value = activeRef.current;
      panActivated.value = false;
      panEnded.value = false;
    });
    const unsubscribeFocus = navigation.addListener("focus", () => {
      isFocusedRef.current = true;
    });
    return () => {
      unsubscribeBlur();
      unsubscribeFocus();
    };
  }, [cancelPendingRouteSync, navigation, panActivated, panEnded, progress]);

  // External navigation (deep link, back handler, widget shortcut) moves the
  // pager without re-navigating; pushed child routes cancel any pending spring.
  useEffect(() => {
    const next = indexForMainTabPath(pathname);
    if (next === null) {
      cancelPendingRouteSync();
      cancelAnimation(progress);
      progress.value = activeRef.current;
      panActivated.value = false;
      panEnded.value = false;
      return;
    }
    if (next === activeRef.current) {
      return;
    }
    cancelPendingRouteSync();
    activeRef.current = next;
    onIndexChange(next);
    progress.value = reduceMotion
      ? next
      : withTiming(next, {
          duration: SETTLE_DURATION,
          easing: Easing.out(Easing.cubic),
        });
  }, [cancelPendingRouteSync, onIndexChange, panActivated, panEnded, pathname, progress, reduceMotion]);

  // Keep the row aligned when the window size changes (rotation, foldables).
  useEffect(() => {
    progress.value = activeRef.current;
  }, [progress, width]);

  // Commit tab selection immediately via concurrent transition so the UI-thread
  // pager spring never stalls, then defer route sync until interactions settle.
  // Re-checks focus, active tab, pathname, and token so a child push or newer
  // tab selection always wins and never bounces back.
  const commitTabSelection = useCallback(
    (rawTarget: number) => {
      const next = clampIndex(Math.round(rawTarget));
      const route = ROUTES[next];
      if (!route) {
        return;
      }

      const focusedNow = navigation.isFocused() && isFocusedRef.current;
      const currentPath = pathnameRef.current;
      if (!focusedNow || indexForMainTabPath(currentPath) === null) {
        return;
      }

      const tabChanged = activeRef.current !== next;
      if (tabChanged) {
        routeSyncTokenRef.current += 1;
        activeRef.current = next;
        startTransition(() => {
          onIndexChange(next);
        });
      }

      const token = routeSyncTokenRef.current;
      routeSyncTaskRef.current?.cancel();
      routeSyncTaskRef.current = scheduleAfterTransition(() => {
        routeSyncTaskRef.current = null;
        const focusedLater = navigation.isFocused() && isFocusedRef.current;
        const pathLater = pathnameRef.current;
        if (
          shouldSyncMainTabRoute({
            targetIndex: next,
            targetPath: route.path,
            currentPathname: pathLater,
            isMainShellFocused: focusedLater,
            activeIndex: activeRef.current,
            startedToken: token,
            currentToken: routeSyncTokenRef.current,
          })
        ) {
          router.navigate(route.path);
        }
      }, 260);
    },
    [navigation, onIndexChange, router]
  );

  useEffect(() => () => {
    routeSyncTaskRef.current?.cancel();
    routeSyncTaskRef.current = null;
  }, []);

  const settleTo = useCallback(
    (target: number) => {
      const next = clampIndex(Math.round(target));
      cancelAnimation(progress);
      // Drive UI-thread spring immediately before any JS state transition.
      if (reduceMotion) {
        progress.value = next;
      } else {
        progress.value = withSpring(next, PAGER_SPRING);
      }
      commitTabSelection(next);
    },
    [commitTabSelection, progress, reduceMotion]
  );

  // Handle Android Back using the selected/pending pager tab rather than only
  // the lagging route pathname so Back during deferred route sync returns Home
  // instead of exiting the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        const focusedNow = navigation.isFocused() && isFocusedRef.current;
        if (!focusedNow || indexForMainTabPath(pathnameRef.current) === null) {
          return false;
        }
        if (activeRef.current !== 0) {
          cancelPendingRouteSync();
          settleTo(0);
          return true;
        }
        cancelPendingRouteSync();
        BackHandler.exitApp();
        return true;
      }
    );
    return () => subscription.remove();
  }, [cancelPendingRouteSync, navigation, settleTo]);

  const handleTabSelect = useCallback(
    (key: MainTabKey) => {
      const next = ROUTES.findIndex((route) => route.key === key);
      if (next < 0 || next === activeRef.current) {
        return;
      }
      settleTo(next);
    },
    [settleTo]
  );

  const swipe = usePanGesture({
    activeOffsetX: [-HORIZONTAL_ACTIVATION, HORIZONTAL_ACTIVATION],
    failOffsetY: [-HORIZONTAL_ACTIVATION, HORIZONTAL_ACTIVATION],
    onActivate: () => {
      "worklet";
      panActivated.value = true;
      panEnded.value = false;
      cancelAnimation(progress);
      // Re-base on the nearest page so an interrupted settle cannot leave a
      // fractional page locked under the finger.
      const base = Math.round(progress.value);
      progress.value = base;
      startProgress.value = base;
    },
    onUpdate: (event) => {
      "worklet";
      const next = startProgress.value - event.translationX / width;
      // Only one page in either direction is reachable per gesture, and the
      // row never leaves the first or last page.
      progress.value = Math.max(
        0,
        Math.min(
          PAGE_COUNT - 1,
          Math.max(
            startProgress.value - 1,
            Math.min(startProgress.value + 1, next)
          )
        )
      );
    },
    onDeactivate: (event) => {
      "worklet";
      panEnded.value = true;
      const delta = progress.value - startProgress.value;
      const from = Math.round(startProgress.value);
      let target = Math.round(progress.value);

      if (event.velocityX < -550) {
        target = Math.ceil(progress.value - 0.0001);
      } else if (event.velocityX > 550) {
        target = Math.floor(progress.value + 0.0001);
      } else if (Math.abs(delta) > 0.22) {
        target =
          delta > 0
            ? Math.ceil(progress.value - 0.0001)
            : Math.floor(progress.value + 0.0001);
      }

      target = Math.max(from - 1, Math.min(from + 1, target));
      const clamped = clampIndex(target);
      runOnJS(commitTabSelection)(clamped);
      if (reduceMotion) {
        progress.value = clamped;
      } else {
        progress.value = withSpring(clamped, PAGER_SPRING);
      }
    },
    onFinalize: () => {
      "worklet";
      if (panActivated.value && !panEnded.value) {
        const clamped = clampIndex(Math.round(progress.value));
        runOnJS(commitTabSelection)(clamped);
        if (reduceMotion) {
          progress.value = clamped;
        } else {
          progress.value = withSpring(clamped, PAGER_SPRING);
        }
      }
      panActivated.value = false;
      panEnded.value = false;
    },
  });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -progress.value * width }],
  }));

  return (
    <TabSwipeControlContext.Provider value={noopCarouselControl}>
      <TabSwipePagerGestureContext.Provider value={swipe}>
      <View style={styles.root}>
        <GestureDetector gesture={swipe}>
          <Animated.View
            style={[
              styles.row,
              { width: width * PAGE_COUNT, backgroundColor: theme.colors.background },
              rowStyle,
            ]}
          >
            <View
              style={[styles.page, { width }]}
              pointerEvents={activeIndex === 0 ? "auto" : "none"}
            >
              <PagerTabActiveContext.Provider value={activeIndex === 0}>
                <HomePage />
              </PagerTabActiveContext.Provider>
            </View>
            <View
              style={[styles.page, { width }]}
              pointerEvents={activeIndex === 1 ? "auto" : "none"}
            >
              <PagerTabActiveContext.Provider value={activeIndex === 1}>
                <FoldersPage />
              </PagerTabActiveContext.Provider>
            </View>
            <View
              style={[styles.page, { width }]}
              pointerEvents={activeIndex === 2 ? "auto" : "none"}
            >
              <PagerTabActiveContext.Provider value={activeIndex === 2}>
                <SettingsPage />
              </PagerTabActiveContext.Provider>
            </View>
          </Animated.View>
        </GestureDetector>

        <Animated.View
          pointerEvents={audioExpanded ? "none" : "box-none"}
          style={[StyleSheet.absoluteFill, tabBarHideStyle]}
        >
          <MainTabBar
            activeIndex={activeIndex}
            scrollProgress={progress}
            onSelect={handleTabSelect}
          />
        </Animated.View>
      </View>
      </TabSwipePagerGestureContext.Provider>
    </TabSwipeControlContext.Provider>
  );
}
