import { usePathname, useRouter, type Href } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { View } from "react-native";
import PagerView from "react-native-pager-view";
import type { SharedValue } from "react-native-reanimated";

import { FoldersScreen } from "@/features/folders/screens/FoldersScreen";
import { HomeScreen } from "@/features/home/screens/HomeScreen";
import { SettingsScreen } from "@/features/settings/screens/SettingsScreen";
import { emitMainTabSelected } from "@/features/navigation/mainTabEvents";
import {
  FloatingBottomNavigation,
  type MainTabKey,
} from "@/shared/ui/FloatingBottomNavigation";
import { styles } from "@/styles/shared/ui/MainPager.styles";

const ROUTES: { key: MainTabKey; path: Href }[] = [
  { key: "index", path: "/" },
  { key: "folders", path: "/folders" },
  { key: "settings", path: "/settings" },
];

function indexForPath(pathname: string): number | null {
  const index = ROUTES.findIndex((route) => route.path === pathname);
  return index < 0 ? null : index;
}

/**
 * Three permanently mounted main screens in a native pager. The pager supplies
 * finger-tracked movement, while the tab bar reads its live scroll position for
 * the selection indicator.
 */
export function MainPager({
  scrollProgress,
  activeIndex,
  onIndexChange,
}: {
  scrollProgress: SharedValue<number>;
  activeIndex: number;
  onIndexChange: (index: number) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const initialIndex = indexForPath(pathname) ?? 0;
  const pagerRef = useRef<PagerView>(null);
  const activeIndexRef = useRef(activeIndex);
  const programmatic = useRef(false);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    const next = indexForPath(pathname);
    if (next === null || next === activeIndexRef.current || programmatic.current) {
      return;
    }
    onIndexChange(next);
    activeIndexRef.current = next;
    scrollProgress.value = next;
    pagerRef.current?.setPageWithoutAnimation(next);
    emitMainTabSelected();
  }, [onIndexChange, pathname, scrollProgress]);

  const selectTab = useCallback((key: MainTabKey) => {
    const next = ROUTES.findIndex((route) => route.key === key);
    if (next < 0 || next === activeIndexRef.current) {
      return;
    }
    programmatic.current = true;
    pagerRef.current?.setPage(next);
    router.navigate(ROUTES[next].path);
    setTimeout(() => {
      programmatic.current = false;
    }, 450);
  }, [router]);

  return (
    <View style={styles.root}>
      <PagerView
        ref={pagerRef}
        style={styles.pager}
        initialPage={initialIndex}
        offscreenPageLimit={2}
        overScrollMode="never"
        overdrag={false}
        onPageScroll={(event) => {
          const progress =
            event.nativeEvent.position + event.nativeEvent.offset;
          scrollProgress.value = progress;
          const nearest = Math.max(
            0,
            Math.min(ROUTES.length - 1, Math.round(progress))
          );
          if (nearest !== activeIndexRef.current) {
            activeIndexRef.current = nearest;
            onIndexChange(nearest);
          }
        }}
        onPageSelected={(event) => {
          const next = event.nativeEvent.position;
          onIndexChange(next);
          activeIndexRef.current = next;
          emitMainTabSelected();
          const route = ROUTES[next];
          if (route && pathname !== route.path) {
            router.navigate(route.path);
          }
        }}
      >
        <View key="home" style={styles.page} collapsable={false}>
          <HomeScreen />
        </View>
        <View key="folders" style={styles.page} collapsable={false}>
          <FoldersScreen />
        </View>
        <View key="settings" style={styles.page} collapsable={false}>
          <SettingsScreen />
        </View>
      </PagerView>

      <FloatingBottomNavigation
        activeIndex={activeIndex}
        onSelect={selectTab}
        scrollProgress={scrollProgress}
      />
    </View>
  );
}
