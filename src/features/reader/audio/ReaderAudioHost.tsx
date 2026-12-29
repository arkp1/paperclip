import { StyleSheet, View } from "react-native";
import { usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MorphingPlayerCard } from "@/features/reader/components/MorphingPlayerCard";
import { useReaderAudio } from "@/features/reader/audio/ReaderAudioProvider";
import {
  CAPSULE_HEIGHT,
  DOCK_BOTTOM_GAP,
  DOCK_MIN_BOTTOM_INSET,
} from "@/styles/shared/ui/FloatingBottomNavigation.styles";

const MINI_PLAYER_DOCK_GAP = 10;

export function getMiniPlayerBottomOffset(
  bottomInset: number,
  inReader: boolean,
  isMainTab: boolean,
  readerFullscreen: boolean
): number {
  if (inReader) {
    return bottomInset + (readerFullscreen ? 8 : 12);
  }
  if (isMainTab) {
    return (
      Math.max(bottomInset, DOCK_MIN_BOTTOM_INSET) +
      DOCK_BOTTOM_GAP +
      CAPSULE_HEIGHT +
      MINI_PLAYER_DOCK_GAP
    );
  }
  return Math.max(bottomInset, 12) + 12;
}

/**
 * Root-level listening player host. Stays mounted across navigation changes so
 * playback and the floating M3E mini-player continue smoothly outside Reader.
 */
export function ReaderAudioHost() {
  const { track, readerFullscreen, clear } = useReaderAudio();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const inReader = normalizedPath === "/read" || normalizedPath.startsWith("/read/");
  const isMainTab =
    normalizedPath === "/" ||
    normalizedPath === "/folders" ||
    normalizedPath === "/settings";

  if (!track) {
    return null;
  }

  const bottomPosition = getMiniPlayerBottomOffset(
    insets.bottom,
    inReader,
    isMainTab,
    readerFullscreen
  );

  const displayTitle =
    track.isPrivate && !inReader ? "Private article" : track.title;
  const displayDomain = track.isPrivate
    ? "Private vault"
    : (track.domain ?? "");

  return (
    <View pointerEvents="box-none" style={styles.host}>
      <MorphingPlayerCard
        trackId={track.id}
        title={displayTitle}
        domain={displayDomain}
        coverUri={track.isPrivate ? null : (track.coverUri ?? null)}
        isPrivate={Boolean(track.isPrivate)}
        bottomPosition={bottomPosition}
        onClose={clear}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    elevation: 999,
  },
});
