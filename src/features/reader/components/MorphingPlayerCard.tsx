import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  BackHandler,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from "react-native";
import { Image } from "expo-image";
import Svg, { Path } from "react-native-svg";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useReaderAudio } from "@/features/reader/audio/ReaderAudioProvider";
import { VoicePickerSheet } from "@/features/reader/components/VoicePickerSheet";
import { getSheetHandleColor } from "@/features/save-link/components/sheetChrome";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import {
  EXPANDED_CARD_HEIGHT_FALLBACK,
  EXPANDED_CARD_INNER_RADIUS,
  MINI_PLAYER_HEIGHT,
  resolvePlayerPalette,
  styles,
} from "@/styles/features/reader/ReaderPlayer.styles";
import { useTheme } from "@/theme";
import {
  formatSleepCountdown,
  formatSpeedLabel,
  formatTimeLeftShort,
  formatTimeMMSS,
  formatVoiceDisplayName,
  getNextTtsSpeed,
  SLEEP_TIMER_OPTIONS,
} from "@/utils/ttsText";

export type MorphingPlayerCardProps = {
  trackId?: string;
  title: string;
  domain?: string;
  coverUri?: string | null;
  isPrivate?: boolean;
  bottomPosition: number;
  onClose?: () => void;
};

type UtilityPanel = "none" | "sleep";

const MORPH_OPEN_DURATION = 260;
const MORPH_CLOSE_DURATION = 220;
const M3_EMPHASIZED = Easing.bezier(0.2, 0, 0, 1);
const M3_EMPHASIZED_DECEL = Easing.bezier(0.05, 0.7, 0.1, 1.0);
const M3_EMPHASIZED_ACCEL = Easing.bezier(0.3, 0, 0.8, 0.15);
const DRAG_DISTANCE = 220;
const THUMB_EXPAND_SCALE = 52 / 36;
const PLAY_BUTTON_CIRCLE_RADIUS = 34; // 68 / 2 exact circle
const PLAY_BUTTON_SQUIRCLE_RADIUS = 20;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const WAVE_LENGTH = 24;
const WAVE_AMPLITUDE = 3.2;
const WAVE_STROKE_WIDTH = 3.5;
const WAVE_SVG_HEIGHT = 16;
const WAVE_CY = WAVE_SVG_HEIGHT / 2;

function titleMonogram(title: string): string {
  const match = title.trim().match(/[A-Za-z0-9]/);
  return match ? match[0].toUpperCase() : "P";
}

/**
 * Single-surface M3 Expressive morphing audio player.
 * The collapsed 56dp capsule and expanded floating player card are ONE
 * physical opaque container (`opacity: 1` always) driven by a single UI-thread
 * Reanimated `expand` shared value (0 -> 1).
 */
export function MorphingPlayerCard({
  trackId = "",
  title,
  domain = "",
  coverUri = null,
  isPrivate = false,
  bottomPosition,
  onClose,
}: MorphingPlayerCardProps) {
  const { theme, isDark: appIsDark, amoled: appAmoled, accent } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const {
    speaking,
    speechError,
    currentChunkIndex,
    totalChunks,
    progress,
    elapsedSec,
    remainingSec,
    rate,
    voiceIdentifier,
    voices,
    voicesLoading,
    previewingVoiceId,
    sleepTimerMode,
    sleepTimerRemainingMs,
    deviceLocale,
    activeReaderTheme,
    expanded,
    togglePlayback,
    pause,
    seekBy,
    seekToFraction,
    setRate,
    setVoice,
    refreshVoices,
    previewVoice,
    setSleepTimer,
    setExpanded,
  } = useReaderAudio();

  const [utilityPanel, setUtilityPanel] = useState<UtilityPanel>("none");
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  const [closingMini, setClosingMini] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [frozenSnapshot, setFrozenSnapshot] = useState<{
    title: string;
    domain: string;
    coverUri: string | null;
    isPrivate: boolean;
  } | null>(null);
  const dismissTokenRef = useRef(0);
  const collapseScale = useSharedValue(1);
  const closingRef = useRef(false);
  closingRef.current = closingMini;

  const displayTitle = closingMini && frozenSnapshot ? frozenSnapshot.title : title;
  const displayDomain = closingMini && frozenSnapshot ? frozenSnapshot.domain : domain;
  const displayCoverUri = closingMini && frozenSnapshot ? frozenSnapshot.coverUri : coverUri;
  const displayIsPrivate = closingMini && frozenSnapshot ? frozenSnapshot.isPrivate : isPrivate;

  useEffect(() => {
    setThumbFailed(false);
  }, [displayCoverUri]);

  const timerStripOpen = utilityPanel === "sleep";
  const expandedBottom = Math.max(insets.bottom, 12) + 12;
  const exitTranslateY = Math.max(140, bottomPosition + MINI_PLAYER_HEIGHT + 40);

  // Single master morph driver (0 = mini capsule, 1 = expanded floating card).
  const expand = useSharedValue(expanded ? 1 : 0);
  const cardEnterY = useSharedValue(reduceMotion ? 0 : exitTranslateY);
  const collapsedBottomSV = useSharedValue(bottomPosition);
  const expandedBottomSV = useSharedValue(expandedBottom);
  const expandedHeightSV = useSharedValue(EXPANDED_CARD_HEIGHT_FALLBACK);
  const hasMeasuredExpandedRef = useRef(false);
  const dragStartExpand = useSharedValue(0);
  const isExpandedSV = useSharedValue(expanded ? 1 : 0);

  const handleExpandedLayout = useCallback(
    (event: { nativeEvent: { layout: { height: number } } }) => {
      const measured = Math.ceil(event.nativeEvent.layout.height) + 2; // +2 for 1dp top+bottom border
      if (measured <= MINI_PLAYER_HEIGHT) {
        return;
      }
      if (!hasMeasuredExpandedRef.current || reduceMotion) {
        hasMeasuredExpandedRef.current = true;
        expandedHeightSV.value = measured;
        return;
      }
      if (Math.abs(measured - expandedHeightSV.value) > 0.5) {
        expandedHeightSV.value = withTiming(measured, {
          duration: 180,
          easing: M3_EMPHASIZED,
        });
      }
    },
    [expandedHeightSV, reduceMotion]
  );

  // Clean M3 Emphasized Decelerate entrance whenever mounted or a new track begins.
  useEffect(() => {
    dismissTokenRef.current += 1;
    setClosingMini(false);
    setFrozenSnapshot(null);
    if (reduceMotion) {
      cardEnterY.value = 0;
      return;
    }
    cardEnterY.value = exitTranslateY;
    cardEnterY.value = withTiming(0, {
      duration: 220,
      easing: M3_EMPHASIZED_DECEL,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, reduceMotion]);

  useEffect(() => {
    collapsedBottomSV.value = reduceMotion
      ? bottomPosition
      : withTiming(bottomPosition, { duration: 190, easing: M3_EMPHASIZED });
  }, [bottomPosition, collapsedBottomSV, reduceMotion]);

  useEffect(() => {
    expandedBottomSV.value = expandedBottom;
  }, [expandedBottom, expandedBottomSV]);

  const finishMorphClosed = useCallback(() => {
    setUtilityPanel("none");
    setVoiceSheetOpen(false);
  }, []);

  useEffect(() => {
    isExpandedSV.value = expanded ? 1 : 0;
    if (reduceMotion) {
      expand.value = expanded ? 1 : 0;
      if (!expanded) {
        finishMorphClosed();
      }
      return;
    }
    expand.value = withTiming(
      expanded ? 1 : 0,
      {
        duration: expanded ? MORPH_OPEN_DURATION : MORPH_CLOSE_DURATION,
        easing: M3_EMPHASIZED,
      },
      (finished) => {
        // Clear secondary panel state strictly AFTER close finishes (zero mid-flight re-render).
        if (finished && !expanded) {
          runOnJS(finishMorphClosed)();
        }
      }
    );
  }, [expand, expanded, finishMorphClosed, isExpandedSV, reduceMotion]);

  // Shape-morphing 68x68 Play/Pause button (20 squircle playing <-> 34 exact circle paused).
  const playRadius = useSharedValue(
    speaking ? PLAY_BUTTON_SQUIRCLE_RADIUS : PLAY_BUTTON_CIRCLE_RADIUS
  );
  useEffect(() => {
    const target = speaking
      ? PLAY_BUTTON_SQUIRCLE_RADIUS
      : PLAY_BUTTON_CIRCLE_RADIUS;
    playRadius.value = reduceMotion
      ? target
      : withTiming(target, {
          duration: 200,
          easing: M3_EMPHASIZED,
        });
  }, [playRadius, reduceMotion, speaking]);

  const finishCloseMini = useCallback(
    (token: number) => {
      if (dismissTokenRef.current !== token) {
        return;
      }
      onClose?.();
    },
    [onClose]
  );

  const handleCloseMini = useCallback(() => {
    if (closingRef.current) return;
    const token = dismissTokenRef.current + 1;
    dismissTokenRef.current = token;

    // 1. Freeze visuals, lock touch, and stop audio immediately WITHOUT unmounting yet.
    setFrozenSnapshot({ title, domain, coverUri, isPrivate });
    setClosingMini(true);
    setExpanded(false);
    setVoiceSheetOpen(false);
    pause();

    if (reduceMotion || !onClose) {
      onClose?.();
      return;
    }

    // 2. Accelerate cleanly past the bottom edge & safe area (opacity: 1, zero ghosting).
    // 3. Unmount strictly AFTER the exit finishes off-screen.
    cardEnterY.value = withTiming(
      exitTranslateY,
      { duration: 190, easing: M3_EMPHASIZED_ACCEL },
      (finished) => {
        if (finished) {
          runOnJS(finishCloseMini)(token);
        }
      }
    );
  }, [
    cardEnterY,
    coverUri,
    domain,
    exitTranslateY,
    finishCloseMini,
    isPrivate,
    onClose,
    pause,
    reduceMotion,
    setExpanded,
    title,
  ]);

  // Intercept Android hardware Back while expanded to fold back into the mini-player.
  useEffect(() => {
    if (!expanded && !voiceSheetOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (voiceSheetOpen) {
        setVoiceSheetOpen(false);
        return true;
      }
      if (expanded) {
        setExpanded(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [expanded, setExpanded, voiceSheetOpen]);

  // Interactive upward drag on the collapsed mini-player.
  const expandPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-10, 10])
        .failOffsetX([-18, 18])
        .onStart(() => {
          dragStartExpand.value = expand.value;
        })
        .onUpdate((event) => {
          const next = dragStartExpand.value - event.translationY / DRAG_DISTANCE;
          expand.value = Math.max(0, Math.min(1, next));
        })
        .onEnd((event) => {
          const shouldExpand =
            expand.value > 0.25 || event.velocityY < -480;
          expand.value = withTiming(shouldExpand ? 1 : 0, {
            duration: shouldExpand ? MORPH_OPEN_DURATION : MORPH_CLOSE_DURATION,
            easing: M3_EMPHASIZED,
          });
          runOnJS(setExpanded)(shouldExpand);
        }),
    [dragStartExpand, expand, setExpanded]
  );

  // Interactive downward drag on expanded header/handle (never interferes with horizontal scrubber).
  const collapsePanGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-10, 10])
        .failOffsetX([-18, 18])
        .onStart(() => {
          dragStartExpand.value = expand.value;
        })
        .onUpdate((event) => {
          const next = dragStartExpand.value - event.translationY / DRAG_DISTANCE;
          expand.value = Math.max(0, Math.min(1, next));
        })
        .onEnd((event) => {
          const shouldCollapse =
            expand.value < 0.75 || event.velocityY > 520;
          expand.value = withTiming(shouldCollapse ? 0 : 1, {
            duration: shouldCollapse ? MORPH_CLOSE_DURATION : MORPH_OPEN_DURATION,
            easing: M3_EMPHASIZED,
          });
          runOnJS(setExpanded)(!shouldCollapse);
        }),
    [dragStartExpand, expand, setExpanded]
  );

  // --- UI-thread animated styles & pointerEvents (zero mid-flight JS re-renders!) ---

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(expand.value, [0, 1], [0, 0.45], Extrapolation.CLAMP),
  }));
  const backdropAnimatedProps = useAnimatedProps<ViewProps>(() => ({
    pointerEvents: expand.value > 0.08 ? "auto" : "none",
  }));

  const cardStyle = useAnimatedStyle(() => {
    const h = interpolate(
      expand.value,
      [0, 1],
      [MINI_PLAYER_HEIGHT, expandedHeightSV.value],
      Extrapolation.CLAMP
    );
    // Anchor card at one fixed bottom (expandedBottom) and move vertically purely via GPU translateY.
    const collapsedLiftY = expandedBottomSV.value - collapsedBottomSV.value;
    const liftY = interpolate(
      expand.value,
      [0, 1],
      [collapsedLiftY, 0],
      Extrapolation.CLAMP
    );
    return {
      height: h,
      transform: [{ translateY: liftY + cardEnterY.value }],
    };
  });

  // Persistent circular thumbnail: center (28,28) @ 36x36 -> center (46,66) @ 52x52.
  const sharedThumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(expand.value, [0, 1], [0, 18], Extrapolation.CLAMP) },
      { translateY: interpolate(expand.value, [0, 1], [0, 38], Extrapolation.CLAMP) },
      {
        scale: interpolate(
          expand.value,
          [0, 1],
          [1, THUMB_EXPAND_SCALE],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  // Collapsed title glides toward expanded header then cross-fades cleanly into the 2-line title.
  const sharedTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(expand.value, [0.22, 0.46], [1, 0], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(expand.value, [0, 0.5], [0, 30], Extrapolation.CLAMP) },
      { translateY: interpolate(expand.value, [0, 0.5], [0, 42], Extrapolation.CLAMP) },
    ],
  }));

  // Mini controls fade & tuck quickly over 0 -> 0.28; pointerEvents gated on UI thread.
  const miniLayerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(expand.value, [0, 0.28], [1, 0], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(expand.value, [0, 0.28], [0, -6], Extrapolation.CLAMP) },
    ],
  }));
  const miniLayerAnimatedProps = useAnimatedProps<ViewProps>(() => ({
    pointerEvents: expand.value < 0.04 ? "auto" : "none",
  }));

  // Expanded controls reveal over 0.30 -> 1.0 inside an intrinsic-height box; pointerEvents gated on UI thread.
  const expandedLayerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(expand.value, [0.3, 0.92], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(expand.value, [0.3, 1], [18, 0], Extrapolation.CLAMP) },
    ],
  }));
  const expandedLayerAnimatedProps = useAnimatedProps<ViewProps>(() => ({
    pointerEvents: expand.value > 0.96 ? "auto" : "none",
  }));

  const playMorphStyle = useAnimatedStyle(() => ({
    borderRadius: playRadius.value,
  }));

  const handleOpenExpanded = useCallback(() => {
    setExpanded(true);
  }, [setExpanded]);

  const handleCollapseExpanded = useCallback(() => {
    setExpanded(false);
  }, [setExpanded]);

  const handleCycleSpeed = useCallback(() => {
    haptics.selection();
    setRate(getNextTtsSpeed(rate));
  }, [rate, setRate]);

  const handleResetSpeed = useCallback(() => {
    haptics.light();
    setRate(1);
  }, [setRate]);

  const collapseButtonAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: collapseScale.value }],
  }));

  const handleRefreshVoices = useCallback(() => {
    void refreshVoices(true);
  }, [refreshVoices]);

  const selectedVoiceObj = useMemo(
    () => voices.find((v) => v.identifier === voiceIdentifier) ?? null,
    [voiceIdentifier, voices]
  );
  const voiceButtonLabel = selectedVoiceObj
    ? formatVoiceDisplayName(selectedVoiceObj).split(" · ")[0]
    : "Default";
  const isCustomRate = Math.abs(rate - 1) >= 0.01;

  const sleepCountdownLabel = formatSleepCountdown(
    sleepTimerRemainingMs,
    sleepTimerMode
  );
  const sleepButtonLabel =
    sleepTimerMode === "off"
      ? "Timer"
      : sleepTimerMode === "end"
        ? "End"
        : (sleepCountdownLabel ?? "Timer");

  const miniSubtitle = speechError
    ? "Speech unavailable"
    : speaking
      ? `Listening · ${formatSpeedLabel(rate)} · ${formatTimeLeftShort(remainingSec)}`
      : `Paused · ${formatSpeedLabel(rate)}`;

  const showCover = Boolean(displayCoverUri && !displayIsPrivate && !thumbFailed);
  const playerPalette = useMemo(
    () =>
      resolvePlayerPalette(
        activeReaderTheme,
        theme.colors,
        appIsDark,
        appAmoled,
        accent
      ),
    [accent, activeReaderTheme, appAmoled, appIsDark, theme.colors]
  );
  const { colors, isDark, surfaceStyle, trackColor: subtleTrackColor } = playerPalette;

  return (
    <View style={styles.root} pointerEvents="box-none">
      {/* Backdrop scrim behind the card only (fades 0 -> 0.45) */}
      <Animated.View
        animatedProps={backdropAnimatedProps}
        style={[styles.backdrop, backdropStyle]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleCollapseExpanded}
          accessibilityLabel="Collapse player"
        />
      </Animated.View>

      {/* ONE physical morphing container (opacity: 1 always, fixed bottom + GPU translateY) */}
      <Animated.View
        pointerEvents={closingMini ? "none" : "auto"}
        style={[
          styles.card,
          { bottom: expandedBottom },
          surfaceStyle,
          cardStyle,
        ]}
      >
        {/* Persistent shared circular thumbnail (cover art, monogram, or Vault lock) */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sharedThumb,
            { backgroundColor: colors.primaryContainer },
            sharedThumbStyle,
          ]}
        >
          {displayIsPrivate ? (
            <MaterialCommunityIcons
              name="lock-outline"
              size={18}
              color={colors.onPrimaryContainer}
            />
          ) : showCover ? (
            <Image
              source={{ uri: displayCoverUri! }}
              style={styles.sharedThumbImage}
              contentFit="cover"
              transition={120}
              onError={() => setThumbFailed(true)}
            />
          ) : (
            <Text
              style={[
                styles.sharedMonogram,
                { color: colors.onPrimaryContainer },
              ]}
            >
              {titleMonogram(displayTitle)}
            </Text>
          )}
        </Animated.View>

        {/* Persistent gliding title */}
        <Animated.View
          pointerEvents="none"
          style={[styles.sharedTitleAnchor, sharedTitleStyle]}
        >
          <Text
            numberOfLines={1}
            style={[styles.miniTitle, { color: colors.onSurface }]}
          >
            {displayTitle}
          </Text>
        </Animated.View>

        {/* Collapsed mini-player controls & hairline (fade out over 0 -> 0.28) */}
        <Animated.View
          animatedProps={miniLayerAnimatedProps}
          style={[styles.miniLayer, miniLayerStyle]}
        >
          <GestureDetector gesture={expandPanGesture}>
            <View collapsable={false} style={styles.miniTapZone}>
              <ExpressivePressable
                style={StyleSheet.absoluteFill}
                onPress={handleOpenExpanded}
                rippleVariant="bounded"
                accessibilityRole="button"
                accessibilityLabel={`Open player for ${title}`}
              >
                <View style={{ flex: 1 }} />
              </ExpressivePressable>
              <Text
                pointerEvents="none"
                numberOfLines={1}
                style={[styles.miniMeta, { color: colors.onSurfaceVariant }]}
              >
                {miniSubtitle}
              </Text>
            </View>
          </GestureDetector>

          <View style={styles.miniActions}>
            <ExpressivePressable
              style={styles.miniIconButton}
              onPress={togglePlayback}
              rippleVariant="circular"
              accessibilityRole="button"
              accessibilityLabel={speaking ? "Pause reading" : "Play reading"}
            >
              <MaterialCommunityIcons
                name={speaking ? "pause" : "play"}
                size={22}
                color={colors.primary}
              />
            </ExpressivePressable>

            {onClose ? (
              <ExpressivePressable
                style={styles.miniIconButton}
                onPress={handleCloseMini}
                rippleVariant="circular"
                accessibilityRole="button"
                accessibilityLabel="Close player"
              >
                <MaterialCommunityIcons
                  name="close"
                  size={19}
                  color={colors.onSurfaceVariant}
                />
              </ExpressivePressable>
            ) : null}
          </View>

          <View
            pointerEvents="none"
            style={[
              styles.progressTrackBottom,
              { backgroundColor: subtleTrackColor },
            ]}
          >
            <View
              style={[
                styles.progressFillBottom,
                {
                  width: `${Math.max(0, Math.min(100, progress * 100))}%`,
                  backgroundColor: colors.primary,
                },
              ]}
            />
          </View>
        </Animated.View>

        {/* Expanded controls measured intrinsically via onLayout (zero clipping, zero Yoga thrash) */}
        <Animated.View
          collapsable={false}
          onLayout={handleExpandedLayout}
          animatedProps={expandedLayerAnimatedProps}
          style={[styles.expandedLayer, expandedLayerStyle]}
        >
          {/* Swipe-down drag region wraps ONLY handle + header so horizontal scrubber drags stay free */}
          <GestureDetector gesture={collapsePanGesture}>
            <View collapsable={false}>
              <View style={styles.handleRow}>
                <View style={styles.handleTouch}>
                  <View
                    style={[
                      styles.handleBar,
                      { backgroundColor: getSheetHandleColor(isDark) },
                    ]}
                  />
                </View>
                <Animated.View style={collapseButtonAnimStyle}>
                  <ExpressivePressable
                    style={styles.collapseButton}
                    rippleVariant="none"
                    onPressIn={() => {
                      if (!reduceMotion) {
                        collapseScale.value = withTiming(0.88, { duration: 90 });
                      }
                    }}
                    onPressOut={() => {
                      if (!reduceMotion) {
                        collapseScale.value = withTiming(1, { duration: 130 });
                      }
                    }}
                    onPress={(event) => {
                      event?.stopPropagation?.();
                      handleCollapseExpanded();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Collapse player"
                  >
                    <MaterialCommunityIcons
                      name="chevron-down"
                      size={22}
                      color={colors.onSurfaceVariant}
                    />
                  </ExpressivePressable>
                </Animated.View>
              </View>

              <View style={styles.expandedHeader}>
                <Text style={[styles.eyebrow, { color: colors.primary }]}>
                  READING ALOUD
                </Text>
                <Text
                  numberOfLines={2}
                  style={[styles.sheetTitle, { color: colors.onSurface }]}
                >
                  {displayTitle}
                </Text>
                {displayDomain ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.sheetDomain, { color: colors.onSurfaceVariant }]}
                  >
                    {displayDomain}
                  </Text>
                ) : null}
              </View>
            </View>
          </GestureDetector>

          <View style={styles.scrubberSection}>
            <SeekBar
              progress={progress}
              expandSV={expand}
              isPlaying={speaking && !closingMini}
              reduceMotion={reduceMotion}
              onSeek={seekToFraction}
              activeColor={colors.primary}
              trackColor={subtleTrackColor}
              thumbColor={
                isDark
                  ? colors.surfaceContainerHighest
                  : colors.surfaceContainerLowest
              }
            />
            <View style={styles.timeRow}>
              <Text style={[styles.timeText, { color: colors.onSurfaceVariant }]}>
                {formatTimeMMSS(elapsedSec)}
              </Text>
              {totalChunks > 0 ? (
                <Text style={[styles.chunkText, { color: colors.onSurfaceVariant }]}>
                  {Math.min(currentChunkIndex + 1, totalChunks)} / {totalChunks}
                </Text>
              ) : null}
              <Text style={[styles.timeText, { color: colors.onSurfaceVariant }]}>
                {remainingSec > 0 ? `-${formatTimeMMSS(remainingSec)}` : "Done"}
              </Text>
            </View>
          </View>

          {speechError ? (
            <Text style={[styles.errorBanner, { color: colors.error }]}>
              Speech synthesis unavailable right now.
            </Text>
          ) : null}

          <View style={styles.controlsRow}>
            <ExpressivePressable
              style={[
                styles.skipButton,
                { backgroundColor: colors.surfaceContainer },
              ]}
              onPress={() => seekBy(-1)}
              rippleVariant="circular"
              accessibilityRole="button"
              accessibilityLabel="Previous chunk"
            >
              <MaterialCommunityIcons
                name="skip-previous"
                size={26}
                color={colors.onSurface}
              />
            </ExpressivePressable>

            <Animated.View
              style={[
                styles.playMorphOuter,
                { backgroundColor: colors.primary },
                playMorphStyle,
              ]}
            >
              <ExpressivePressable
                style={styles.playMorphPressable}
                onPress={togglePlayback}
                rippleVariant="bounded"
                onContainerColor={colors.onPrimary}
                accessibilityRole="button"
                accessibilityLabel={speaking ? "Pause reading" : "Play reading"}
              >
                <MaterialCommunityIcons
                  name={speaking ? "pause" : "play"}
                  size={32}
                  color={colors.onPrimary}
                  style={speaking ? undefined : { transform: [{ translateX: 2 }] }}
                />
              </ExpressivePressable>
            </Animated.View>

            <ExpressivePressable
              style={[
                styles.skipButton,
                { backgroundColor: colors.surfaceContainer },
              ]}
              onPress={() => seekBy(1)}
              rippleVariant="circular"
              accessibilityRole="button"
              accessibilityLabel="Next chunk"
            >
              <MaterialCommunityIcons
                name="skip-next"
                size={26}
                color={colors.onSurface}
              />
            </ExpressivePressable>
          </View>

          <View style={styles.utilityRow}>
            {/* Option 4: direct tap-to-cycle speed, long-press to reset to 1.0x */}
            <ExpressivePressable
              style={[
                styles.utilityPill,
                {
                  borderTopLeftRadius: EXPANDED_CARD_INNER_RADIUS,
                  borderBottomLeftRadius: timerStripOpen
                    ? 8
                    : EXPANDED_CARD_INNER_RADIUS,
                  borderTopRightRadius: 8,
                  borderBottomRightRadius: 8,
                  backgroundColor: isCustomRate
                    ? colors.primaryContainer
                    : colors.surfaceContainer,
                },
              ]}
              onPress={handleCycleSpeed}
              onLongPress={handleResetSpeed}
              delayLongPress={320}
              onContainerColor={
                isCustomRate ? colors.onPrimaryContainer : undefined
              }
              accessibilityRole="button"
              accessibilityLabel={`Playback speed ${formatSpeedLabel(rate)}. Tap to cycle, hold to reset.`}
            >
              <MaterialCommunityIcons
                name="speedometer"
                size={15}
                color={
                  isCustomRate
                    ? colors.onPrimaryContainer
                    : colors.onSurfaceVariant
                }
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.utilityPillText,
                  {
                    color: isCustomRate
                      ? colors.onPrimaryContainer
                      : colors.onSurface,
                  },
                ]}
              >
                {formatSpeedLabel(rate)}
              </Text>
            </ExpressivePressable>

            <ExpressivePressable
              style={[
                styles.utilityPill,
                {
                  borderRadius: 8,
                  backgroundColor: voiceIdentifier
                    ? colors.primaryContainer
                    : colors.surfaceContainer,
                },
              ]}
              onPress={() => setVoiceSheetOpen(true)}
              onContainerColor={
                voiceIdentifier ? colors.onPrimaryContainer : undefined
              }
              accessibilityRole="button"
              accessibilityLabel={`Voice ${voiceButtonLabel}`}
            >
              <MaterialCommunityIcons
                name="account-voice"
                size={15}
                color={
                  voiceIdentifier
                    ? colors.onPrimaryContainer
                    : colors.onSurfaceVariant
                }
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.utilityPillText,
                  {
                    color: voiceIdentifier
                      ? colors.onPrimaryContainer
                      : colors.onSurface,
                  },
                ]}
              >
                {voiceButtonLabel}
              </Text>
            </ExpressivePressable>

            <ExpressivePressable
              style={[
                styles.utilityPill,
                {
                  borderTopLeftRadius: 8,
                  borderBottomLeftRadius: 8,
                  borderTopRightRadius: EXPANDED_CARD_INNER_RADIUS,
                  borderBottomRightRadius: timerStripOpen
                    ? 8
                    : EXPANDED_CARD_INNER_RADIUS,
                  backgroundColor:
                    timerStripOpen || sleepTimerMode !== "off"
                      ? colors.primaryContainer
                      : colors.surfaceContainer,
                },
              ]}
              onPress={() =>
                setUtilityPanel((curr) => (curr === "sleep" ? "none" : "sleep"))
              }
              onContainerColor={
                timerStripOpen || sleepTimerMode !== "off"
                  ? colors.onPrimaryContainer
                  : undefined
              }
              accessibilityRole="button"
              accessibilityLabel={`Sleep timer ${sleepButtonLabel}`}
            >
              <MaterialCommunityIcons
                name="timer-outline"
                size={15}
                color={
                  timerStripOpen || sleepTimerMode !== "off"
                    ? colors.onPrimaryContainer
                    : colors.onSurfaceVariant
                }
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.utilityPillText,
                  {
                    color:
                      timerStripOpen || sleepTimerMode !== "off"
                        ? colors.onPrimaryContainer
                        : colors.onSurface,
                  },
                ]}
              >
                {sleepButtonLabel}
              </Text>
            </ExpressivePressable>
          </View>

          {timerStripOpen ? (
            <View style={styles.inlineStrip}>
              {SLEEP_TIMER_OPTIONS.map((option, index) => {
                const selected = sleepTimerMode === option.mode;
                const isFirst = index === 0;
                const isLast = index === SLEEP_TIMER_OPTIONS.length - 1;
                return (
                  <ExpressivePressable
                    key={option.mode}
                    style={[
                      styles.stripChip,
                      {
                        borderTopLeftRadius: 10,
                        borderTopRightRadius: 10,
                        borderBottomLeftRadius: isFirst
                          ? EXPANDED_CARD_INNER_RADIUS
                          : 10,
                        borderBottomRightRadius: isLast
                          ? EXPANDED_CARD_INNER_RADIUS
                          : 10,
                        backgroundColor: selected
                          ? colors.primary
                          : colors.surfaceContainer,
                      },
                    ]}
                    onPress={() => {
                      haptics.selection();
                      setSleepTimer(option.mode);
                    }}
                    onContainerColor={selected ? colors.onPrimary : undefined}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`Sleep timer ${option.label}`}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.stripChipText,
                        {
                          color: selected
                            ? colors.onPrimary
                            : colors.onSurfaceVariant,
                        },
                      ]}
                    >
                      {option.shortLabel}
                    </Text>
                  </ExpressivePressable>
                );
              })}
            </View>
          ) : null}
        </Animated.View>
      </Animated.View>

      <VoicePickerSheet
        visible={voiceSheetOpen}
        voices={voices}
        voicesLoading={voicesLoading}
        deviceLocale={deviceLocale}
        selectedVoiceId={voiceIdentifier}
        previewingVoiceId={previewingVoiceId}
        paletteOverride={playerPalette}
        onSelectVoice={setVoice}
        onPreviewVoice={previewVoice}
        onRefreshVoices={handleRefreshVoices}
        onClose={() => setVoiceSheetOpen(false)}
      />
    </View>
  );
}

/**
 * M3E interactive squiggly seek bar running entirely on the UI thread via
 * `react-native-svg` + Reanimated `useAnimatedProps`. Waves smoothly while
 * playing and flattens gently to a straight 3.5dp line when paused, scrubbing,
 * or under reduced motion.
 */
function SeekBar({
  progress,
  expandSV,
  isPlaying,
  reduceMotion,
  onSeek,
  activeColor,
  trackColor,
  thumbColor,
}: {
  progress: number;
  expandSV: SharedValue<number>;
  isPlaying: boolean;
  reduceMotion: boolean;
  onSeek: (fraction: number) => void;
  activeColor: string;
  trackColor: string;
  thumbColor: string;
}) {
  const widthRef = useRef(0);
  const leftRef = useRef(0);
  const seekRef = useRef<ComponentRef<typeof View>>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const dragRef = useRef<number | null>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;

  const isScrubbing = dragging !== null;
  const canWaveSV = useSharedValue(isPlaying && !isScrubbing && !reduceMotion);

  const fractionSV = useSharedValue(Math.max(0, Math.min(1, progress)));
  const widthSV = useSharedValue(0);
  const amplitudeSV = useSharedValue(0);
  const phaseSV = useSharedValue(0);

  useEffect(() => {
    canWaveSV.value = isPlaying && !isScrubbing && !reduceMotion;
  }, [canWaveSV, isPlaying, isScrubbing, reduceMotion]);

  useEffect(() => {
    if (!isScrubbing) {
      fractionSV.value = Math.max(0, Math.min(1, progress));
    }
  }, [fractionSV, isScrubbing, progress]);

  // Gate squiggly SVG animation strictly on settled expanded state (expand > 0.98)
  // so zero SVG path rebuilds happen while the card is morphing open or closed.
  useAnimatedReaction(
    () => canWaveSV.value && expandSV.value > 0.98,
    (active, previous) => {
      if (active === previous) {
        return;
      }
      if (active) {
        amplitudeSV.value = withTiming(WAVE_AMPLITUDE, {
          duration: 240,
          easing: M3_EMPHASIZED,
        });
        phaseSV.value = 0;
        phaseSV.value = withRepeat(
          withTiming(WAVE_LENGTH, { duration: 1100, easing: Easing.linear }),
          -1,
          false
        );
      } else {
        amplitudeSV.value = reduceMotion
          ? 0
          : withTiming(0, { duration: 160, easing: M3_EMPHASIZED });
        cancelAnimation(phaseSV);
      }
    },
    [reduceMotion]
  );

  useEffect(() => {
    return () => {
      cancelAnimation(phaseSV);
    };
  }, [phaseSV]);

  const updateFromEvent = (pageX: number, localX: number) => {
    if (widthRef.current <= 0) {
      return;
    }
    const x = leftRef.current > 0 ? pageX - leftRef.current : localX;
    const next = Math.max(0, Math.min(1, x / widthRef.current));
    dragRef.current = next;
    fractionSV.value = next;
    setDragging(next);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          updateFromEvent(event.nativeEvent.pageX, event.nativeEvent.locationX);
        },
        onPanResponderMove: (event) => {
          updateFromEvent(event.nativeEvent.pageX, event.nativeEvent.locationX);
        },
        onPanResponderRelease: () => {
          if (dragRef.current !== null) {
            onSeekRef.current(dragRef.current);
          }
          dragRef.current = null;
          setDragging(null);
        },
        onPanResponderTerminate: () => {
          dragRef.current = null;
          setDragging(null);
        },
      }),
    []
  );

  const activePathProps = useAnimatedProps(() => {
    const w = widthSV.value;
    const endX = Math.max(0, Math.min(w, w * fractionSV.value));
    const amp = amplitudeSV.value;
    const phase = phaseSV.value;

    if (endX <= 0.5) {
      return { d: `M 0 ${WAVE_CY} L 0 ${WAVE_CY}` };
    }
    if (amp <= 0.08) {
      return { d: `M 0 ${WAVE_CY} L ${endX.toFixed(1)} ${WAVE_CY}` };
    }

    const step = 4;
    const k = (Math.PI * 2) / WAVE_LENGTH;
    let prevX = 0;
    let prevY = WAVE_CY + amp * Math.sin(phase * k);
    let d = `M 0 ${prevY.toFixed(2)}`;
    let x = step;
    while (x < endX) {
      const y = WAVE_CY + amp * Math.sin((x + phase) * k);
      const midX = (prevX + x) * 0.5;
      const midY = (prevY + y) * 0.5;
      d += ` Q ${prevX.toFixed(1)} ${prevY.toFixed(2)} ${midX.toFixed(1)} ${midY.toFixed(2)}`;
      prevX = x;
      prevY = y;
      x += step;
    }
    const finalY = WAVE_CY + amp * Math.sin((endX + phase) * k);
    d += ` Q ${prevX.toFixed(1)} ${prevY.toFixed(2)} ${endX.toFixed(1)} ${finalY.toFixed(2)}`;
    return { d };
  });

  const inactivePathProps = useAnimatedProps(() => {
    const w = widthSV.value;
    const startX = Math.max(0, Math.min(w, w * fractionSV.value));
    if (w <= 0 || startX >= w - 0.5) {
      return { d: `M ${w.toFixed(1)} ${WAVE_CY} L ${w.toFixed(1)} ${WAVE_CY}` };
    }
    return { d: `M ${startX.toFixed(1)} ${WAVE_CY} L ${w.toFixed(1)} ${WAVE_CY}` };
  });

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: Math.max(
          0,
          Math.min(widthSV.value, widthSV.value * fractionSV.value)
        ),
      },
    ],
  }));

  const value = Math.max(0, Math.min(1, dragging ?? progress));

  return (
    <View
      ref={seekRef}
      style={styles.seekArea}
      onLayout={(event) => {
        const w = event.nativeEvent.layout.width;
        widthRef.current = w;
        widthSV.value = w;
        if (Math.abs(w - measuredWidth) > 0.5) {
          setMeasuredWidth(w);
        }
        seekRef.current?.measureInWindow((x) => {
          leftRef.current = x;
        });
      }}
      accessibilityRole="adjustable"
      accessibilityLabel="Listening progress"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      {...panResponder.panHandlers}
    >
      <View style={styles.seekSvgWrap}>
        {measuredWidth > 0 ? (
          <Svg width={measuredWidth} height={WAVE_SVG_HEIGHT}>
            <AnimatedPath
              animatedProps={inactivePathProps}
              stroke={trackColor}
              strokeWidth={WAVE_STROKE_WIDTH}
              strokeLinecap="round"
              fill="none"
            />
            <AnimatedPath
              animatedProps={activePathProps}
              stroke={activeColor}
              strokeWidth={WAVE_STROKE_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        ) : null}
      </View>
      <Animated.View
        style={[
          styles.seekThumb,
          {
            backgroundColor: thumbColor,
            borderColor: activeColor,
          },
          thumbStyle,
        ]}
      />
    </View>
  );
}
