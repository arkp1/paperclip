import { usePathname, useRouter, type Href } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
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
import { PagerTabActiveContext } from "@/features/navigation/pagerFocusContext";
import { SettingsScreen } from "@/features/settings/screens/SettingsScreen";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { MainTabBar, type MainTabKey } from "@/shared/ui/MainTabBar";
import { TabSwipeControlContext } from "@/shared/ui/TabSwipeArea";
import { styles } from "@/styles/shared/ui/MainSwipePager.styles";
import { springs, useTheme } from "@/theme";

const ROUTES: { key: MainTabKey; path: Href }[] = [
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

function indexForPath(pathname: string): number | null {
  if (pathname === "/") {
    return 0;
  }
  if (pathname === "/folders") {
    return 1;
  }
  if (pathname === "/settings") {
    return 2;
  }
  // Pushed routes (search, reader, collections, backup) must not move the
  // pager underneath themselves.
  return null;
}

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
  const router = useRouter();
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.max(1, windowWidth);

  const [carouselActive, setCarouselActive] = useState(false);
  const progress = useSharedValue(activeIndex);
  const startProgress = useSharedValue(activeIndex);
  const panActivated = useSharedValue(false);
  const panEnded = useSharedValue(false);
  const activeRef = useRef(activeIndex);
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const setIndex = useCallback(
    (index: number) => {
      if (activeRef.current === index) {
        return;
      }
      activeRef.current = index;
      onIndexChange(index);
      const route = ROUTES[index];
      if (route && pathnameRef.current !== route.path) {
        router.navigate(route.path);
      }
    },
    [onIndexChange, router]
  );

  // External navigation (deep link, back handler, widget shortcut) moves the
  // pager without re-navigating.
  useEffect(() => {
    const next = indexForPath(pathname);
    if (next === null || next === activeRef.current) {
      return;
    }
    activeRef.current = next;
    onIndexChange(next);
    progress.value = reduceMotion
      ? next
      : withTiming(next, {
          duration: SETTLE_DURATION,
          easing: Easing.out(Easing.cubic),
        });
  }, [onIndexChange, pathname, progress, reduceMotion]);

  // Keep the row aligned when the window size changes (rotation, foldables).
  useEffect(() => {
    progress.value = activeRef.current;
  }, [progress, width]);

  const navigateIfNeeded = useCallback(
    (next: number) => {
      const route = ROUTES[next];
      if (route && pathnameRef.current !== route.path) {
        router.navigate(route.path);
      }
    },
    [router]
  );

  const syncRouteIfActive = useCallback(
    (next: number) => {
      if (activeRef.current === next) {
        navigateIfNeeded(next);
      }
    },
    [navigateIfNeeded]
  );

  const settleTo = useCallback(
    (target: number) => {
      const next = clampIndex(Math.round(target));
      if (reduceMotion) {
        progress.value = next;
        setIndex(next);
        return;
      }
      // Update active index immediately so the FAB & tab bar react crisply
      // while the pager + capsule glide together on the same spring.
      activeRef.current = next;
      onIndexChange(next);
      progress.value = withSpring(next, springs.tabPill, () => {
        runOnJS(syncRouteIfActive)(next);
      });
    },
    [onIndexChange, progress, reduceMotion, setIndex, syncRouteIfActive]
  );

  const swipe = Gesture.Pan()
    .enabled(!carouselActive)
    .activeOffsetX([-HORIZONTAL_ACTIVATION, HORIZONTAL_ACTIVATION])
    .failOffsetY([-HORIZONTAL_ACTIVATION, HORIZONTAL_ACTIVATION])
    .onStart(() => {
      panActivated.value = true;
      panEnded.value = false;
      cancelAnimation(progress);
      // Re-base on the nearest page so an interrupted settle cannot leave a
      // fractional page locked under the finger.
      const base = Math.round(progress.value);
      progress.value = base;
      startProgress.value = base;
    })
    .onUpdate((event) => {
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
    })
    .onEnd((event) => {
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
      progress.value = withTiming(
        clamped,
        {
          duration: reduceMotion ? 0 : SETTLE_DURATION,
          easing: Easing.out(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(setIndex)(clamped);
          }
        }
      );
    })
    .onFinalize(() => {
      if (panActivated.value && !panEnded.value) {
        const clamped = clampIndex(Math.round(progress.value));
        progress.value = withTiming(
          clamped,
          {
            duration: reduceMotion ? 0 : SETTLE_DURATION,
            easing: Easing.out(Easing.cubic),
          },
          (finished) => {
            if (finished) {
              runOnJS(setIndex)(clamped);
            }
          }
        );
      }
      panActivated.value = false;
      panEnded.value = false;
    });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -progress.value * width }],
  }));

  return (
    <TabSwipeControlContext.Provider value={setCarouselActive}>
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

        <MainTabBar
          activeIndex={activeIndex}
          scrollProgress={progress}
          onSelect={(key) => {
            const next = ROUTES.findIndex((route) => route.key === key);
            if (next < 0 || next === activeRef.current) {
              return;
            }
            settleTo(next);
          }}
        />
      </View>
    </TabSwipeControlContext.Provider>
  );
}
