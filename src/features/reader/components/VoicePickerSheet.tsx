import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type * as Speech from "expo-speech";

import {
  getSheetBorderStyle,
  getSheetHandleColor,
} from "@/features/save-link/components/sheetChrome";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import {
  getPlayerSheetSurfaceColor,
  type ResolvedPlayerPalette,
} from "@/styles/features/reader/ReaderPlayer.styles";
import { hexToRgba, useTheme } from "@/theme";
import {
  filterPreferredLocaleVoices,
  formatVoiceDisplayName,
  isEnhancedVoice,
} from "@/utils/ttsText";

const VOICE_ROW_HEIGHT = 56;
const VOICE_ROW_GAP = 4;
const VOICE_ITEM_STRIDE = VOICE_ROW_HEIGHT + VOICE_ROW_GAP;
const M3_EMPHASIZED = Easing.bezier(0.2, 0, 0, 1);

type VoicePickerSheetProps = {
  visible: boolean;
  voices: Speech.Voice[];
  voicesLoading: boolean;
  deviceLocale: string;
  selectedVoiceId: string | null;
  previewingVoiceId: string | null;
  paletteOverride?: ResolvedPlayerPalette;
  onSelectVoice: (identifier: string | null) => void;
  onPreviewVoice: (voice: Speech.Voice | null) => void;
  onRefreshVoices: () => void;
  onClose: () => void;
};

type VoiceRowProps = {
  voice: Speech.Voice;
  selected: boolean;
  previewing: boolean;
  primaryColor: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  surfaceContainer: string;
  onSurface: string;
  onSurfaceVariant: string;
  onSelect: (identifier: string) => void;
  onPreview: (voice: Speech.Voice) => void;
};

const VoiceRow = memo(function VoiceRow({
  voice,
  selected,
  previewing,
  primaryColor,
  primaryContainer,
  onPrimaryContainer,
  surfaceContainer,
  onSurface,
  onSurfaceVariant,
  onSelect,
  onPreview,
}: VoiceRowProps) {
  const displayName = formatVoiceDisplayName(voice);
  const enhanced = isEnhancedVoice(voice);
  const handleSelect = useCallback(() => {
    onSelect(voice.identifier);
  }, [onSelect, voice.identifier]);
  const handlePreview = useCallback(() => {
    onPreview(voice);
  }, [onPreview, voice]);

  return (
    <View style={sheetStyles.rowSlot}>
      <ExpressivePressable
        style={[
          sheetStyles.voiceRow,
          { backgroundColor: selected ? primaryContainer : surfaceContainer },
        ]}
        onPress={handleSelect}
        onContainerColor={selected ? onPrimaryContainer : undefined}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
      >
        <View style={sheetStyles.voiceRowCopy}>
          <View style={sheetStyles.voiceNameRow}>
            <Text
              numberOfLines={1}
              style={[
                sheetStyles.voiceName,
                { color: selected ? onPrimaryContainer : onSurface },
              ]}
            >
              {displayName}
            </Text>
            {enhanced ? (
              <View
                style={[
                  sheetStyles.enhancedBadge,
                  {
                    backgroundColor: selected
                      ? hexToRgba(onPrimaryContainer, 0.14)
                      : primaryContainer,
                  },
                ]}
              >
                <Text
                  style={[
                    sheetStyles.enhancedBadgeText,
                    { color: onPrimaryContainer },
                  ]}
                >
                  Enhanced
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            numberOfLines={1}
            style={[
              sheetStyles.voiceLocale,
              {
                color: selected
                  ? hexToRgba(onPrimaryContainer, 0.78)
                  : onSurfaceVariant,
              },
            ]}
          >
            {voice.language}
            {selected ? " · Selected" : ""}
          </Text>
        </View>
        <ExpressivePressable
          style={sheetStyles.previewButton}
              onPress={handlePreview}
          rippleVariant="circular"
          accessibilityRole="button"
          accessibilityLabel={`Preview ${displayName}`}
        >
          <MaterialCommunityIcons
            name={previewing ? "volume-high" : "play-circle-outline"}
            size={20}
            color={selected ? onPrimaryContainer : primaryColor}
          />
        </ExpressivePressable>
      </ExpressivePressable>
    </View>
  );
});

export function VoicePickerSheet({
  visible,
  voices,
  voicesLoading,
  deviceLocale,
  selectedVoiceId,
  previewingVoiceId,
  paletteOverride,
  onSelectVoice,
  onPreviewVoice,
  onRefreshVoices,
  onClose,
}: VoicePickerSheetProps) {
  const { theme, isDark: appIsDark, amoled: appAmoled } = useTheme();
  const colors = paletteOverride ? paletteOverride.colors : theme.colors;
  const isDark = paletteOverride ? paletteOverride.isDark : appIsDark;
  const amoled = paletteOverride ? paletteOverride.amoled : appAmoled;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const [showAllLanguages, setShowAllLanguages] = useState(false);

  const translateY = useSharedValue(520);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      translateY.value = reduceMotion ? 0 : 520;
      backdropOpacity.value = 0;
      const frame = requestAnimationFrame(() => {
        backdropOpacity.value = withTiming(1, {
          duration: reduceMotion ? 90 : 160,
          easing: Easing.out(Easing.quad),
        });
        if (!reduceMotion) {
          translateY.value = withTiming(0, {
            duration: 210,
            easing: M3_EMPHASIZED,
          });
        }
      });
      return () => cancelAnimationFrame(frame);
    }

    if (!mounted) return;
    backdropOpacity.value = withTiming(0, {
      duration: reduceMotion ? 70 : 140,
      easing: Easing.out(Easing.cubic),
    });
    if (reduceMotion) {
      setMounted(false);
      return;
    }
    translateY.value = withTiming(
      520,
      { duration: 175, easing: M3_EMPHASIZED },
      (finished) => {
        if (finished) {
          runOnJS(setMounted)(false);
        }
      }
    );
  }, [backdropOpacity, mounted, reduceMotion, translateY, visible]);

  const preferredVoices = useMemo(
    () => filterPreferredLocaleVoices(voices, deviceLocale),
    [deviceLocale, voices]
  );

  const hasMoreLanguages = voices.length > preferredVoices.length;
  const displayedVoices = useMemo(() => {
    if (showAllLanguages) {
      return voices;
    }
    // Always keep the currently selected voice visible even if outside English/device locale.
    if (
      selectedVoiceId &&
      !preferredVoices.some((v) => v.identifier === selectedVoiceId)
    ) {
      const match = voices.find((v) => v.identifier === selectedVoiceId);
      if (match) {
        return [match, ...preferredVoices];
      }
    }
    return preferredVoices;
  }, [preferredVoices, selectedVoiceId, showAllLanguages, voices]);

  const handlePickVoice = useCallback(
    (identifier: string) => {
      onSelectVoice(identifier);
      onClose();
    },
    [onClose, onSelectVoice]
  );

  const handlePickDefault = useCallback(() => {
    onSelectVoice(null);
    onClose();
  }, [onClose, onSelectVoice]);

  const handlePreviewDefault = useCallback(() => {
    onPreviewVoice(null);
  }, [onPreviewVoice]);

  const keyExtractor = useCallback((item: Speech.Voice) => item.identifier, []);
  const getItemLayout = useCallback(
    (_data: ArrayLike<Speech.Voice> | null | undefined, index: number) => ({
      length: VOICE_ITEM_STRIDE,
      offset: VOICE_ITEM_STRIDE * index,
      index,
    }),
    []
  );

  const renderItem = useCallback(
    ({ item }: { item: Speech.Voice }) => (
      <VoiceRow
        voice={item}
        selected={selectedVoiceId === item.identifier}
        previewing={previewingVoiceId === item.identifier}
        primaryColor={colors.primary}
        primaryContainer={colors.primaryContainer}
        onPrimaryContainer={colors.onPrimaryContainer}
        surfaceContainer={colors.surfaceContainer}
        onSurface={colors.onSurface}
        onSurfaceVariant={colors.onSurfaceVariant}
        onSelect={handlePickVoice}
        onPreview={onPreviewVoice}
      />
    ),
    [
      colors.onPrimaryContainer,
      colors.onSurface,
      colors.onSurfaceVariant,
      colors.primary,
      colors.primaryContainer,
      colors.surfaceContainer,
      handlePickVoice,
      onPreviewVoice,
      previewingVoiceId,
      selectedVoiceId,
    ]
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!mounted) {
    return null;
  }

  const sheetSurfaceColor = paletteOverride
    ? paletteOverride.sheetSurfaceColor
    : getPlayerSheetSurfaceColor(colors, isDark, amoled);
  const hairlineColor = paletteOverride
    ? paletteOverride.hairlineColor
    : isDark
      ? amoled
        ? "rgba(255, 255, 255, 0.09)"
        : "rgba(255, 255, 255, 0.06)"
      : hexToRgba(colors.outlineVariant, 0.45);
  const isDefaultSelected = !selectedVoiceId;

  return (
    <View style={sheetStyles.overlay} pointerEvents="box-none">
      <Animated.View
        style={[
          sheetStyles.backdrop,
          { backgroundColor: "#000000" },
          backdropStyle,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close voice picker"
        />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        style={[
          sheetStyles.sheet,
          {
            paddingBottom: Math.max(insets.bottom, 14),
            backgroundColor: sheetSurfaceColor,
            ...getSheetBorderStyle(isDark, amoled),
            borderColor: hairlineColor,
          },
          sheetStyle,
        ]}
      >
        <View style={sheetStyles.handleRow}>
          <View
            style={[
              sheetStyles.handleBar,
              { backgroundColor: getSheetHandleColor(isDark) },
            ]}
          />
        </View>

        <View style={sheetStyles.header}>
          <Text style={[sheetStyles.title, { color: colors.onSurface }]}>
            Voice
          </Text>
          <View style={sheetStyles.headerActions}>
            <ExpressivePressable
              style={sheetStyles.iconButton}
              onPress={onRefreshVoices}
              rippleVariant="circular"
              accessibilityRole="button"
              accessibilityLabel="Refresh voices"
            >
              <MaterialCommunityIcons
                name="refresh"
                size={20}
                color={colors.onSurfaceVariant}
              />
            </ExpressivePressable>
            <ExpressivePressable
              style={sheetStyles.iconButton}
              onPress={onClose}
              rippleVariant="circular"
              accessibilityRole="button"
              accessibilityLabel="Close voice picker"
            >
              <MaterialCommunityIcons
                name="close"
                size={20}
                color={colors.onSurfaceVariant}
              />
            </ExpressivePressable>
          </View>
        </View>

        {/* System default option */}
        <View style={sheetStyles.rowSlot}>
          <ExpressivePressable
            style={[
              sheetStyles.voiceRow,
              {
                backgroundColor: isDefaultSelected
                  ? colors.primaryContainer
                  : colors.surfaceContainer,
              },
            ]}
            onPress={handlePickDefault}
            onContainerColor={
              isDefaultSelected ? colors.onPrimaryContainer : undefined
            }
            accessibilityRole="radio"
            accessibilityState={{ checked: isDefaultSelected }}
          >
            <View style={sheetStyles.voiceRowCopy}>
              <Text
                style={[
                  sheetStyles.voiceName,
                  {
                    color: isDefaultSelected
                      ? colors.onPrimaryContainer
                      : colors.onSurface,
                  },
                ]}
              >
                Default voice
              </Text>
              <Text
                style={[
                  sheetStyles.voiceLocale,
                  {
                    color: isDefaultSelected
                      ? hexToRgba(colors.onPrimaryContainer, 0.8)
                      : colors.onSurfaceVariant,
                  },
                ]}
              >
                Device default TTS engine
              </Text>
            </View>
            <ExpressivePressable
              style={sheetStyles.previewButton}
              onPress={handlePreviewDefault}
              rippleVariant="circular"
              accessibilityRole="button"
              accessibilityLabel="Preview default voice"
            >
              <MaterialCommunityIcons
                name={
                  previewingVoiceId === "__default__"
                    ? "volume-high"
                    : "play-circle-outline"
                }
                size={20}
                color={
                  isDefaultSelected ? colors.onPrimaryContainer : colors.primary
                }
              />
            </ExpressivePressable>
          </ExpressivePressable>
        </View>

        {hasMoreLanguages ? (
          <View style={sheetStyles.filterRow}>
            <ExpressivePressable
              style={[
                sheetStyles.filterChip,
                {
                  backgroundColor: showAllLanguages
                    ? colors.primaryContainer
                    : colors.surfaceContainer,
                },
              ]}
              onPress={() => setShowAllLanguages((prev) => !prev)}
              onContainerColor={
                showAllLanguages ? colors.onPrimaryContainer : undefined
              }
              accessibilityRole="button"
              accessibilityLabel={
                showAllLanguages
                  ? "Show English and device locale voices"
                  : `Show all languages (${voices.length})`
              }
            >
              <MaterialCommunityIcons
                name={showAllLanguages ? "check" : "translate"}
                size={14}
                color={
                  showAllLanguages
                    ? colors.onPrimaryContainer
                    : colors.onSurfaceVariant
                }
              />
              <Text
                style={[
                  sheetStyles.filterChipText,
                  {
                    color: showAllLanguages
                      ? colors.onPrimaryContainer
                      : colors.onSurfaceVariant,
                  },
                ]}
              >
                {showAllLanguages
                  ? `Showing all languages (${voices.length})`
                  : `Show all languages (${voices.length})`}
              </Text>
            </ExpressivePressable>
          </View>
        ) : null}

        {voicesLoading && displayedVoices.length === 0 ? (
          <View style={sheetStyles.empty}>
            <ActivityIndicator color={colors.primary} />
            <Text
              style={[
                sheetStyles.emptyText,
                { color: colors.onSurfaceVariant },
              ]}
            >
              Loading installed voices…
            </Text>
          </View>
        ) : displayedVoices.length === 0 ? (
          <View style={sheetStyles.empty}>
            <Text
              style={[
                sheetStyles.emptyText,
                { color: colors.onSurfaceVariant },
              ]}
            >
              No additional voices reported by Android yet. Tap refresh to retry.
            </Text>
          </View>
        ) : (
          <FlatList
            data={displayedVoices}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            getItemLayout={getItemLayout}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews
            showsVerticalScrollIndicator={false}
            contentContainerStyle={sheetStyles.listContent}
          />
        )}
      </Animated.View>
    </View>
  );
}

const sheetStyles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 80,
    elevation: 80,
    justifyContent: "flex-end",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sheet: {
    maxHeight: "72%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
    paddingHorizontal: 14,
    overflow: "hidden",
    elevation: 28,
  },
  handleRow: {
    height: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 8,
    paddingHorizontal: 4,
  },
  title: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "700",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  filterRow: {
    paddingTop: 4,
    paddingBottom: 8,
    alignItems: "flex-start",
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: "hidden",
  },
  filterChipText: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "600",
  },
  listContent: {
    paddingTop: 2,
    paddingBottom: 8,
  },
  rowSlot: {
    height: VOICE_ITEM_STRIDE,
    paddingBottom: VOICE_ROW_GAP,
  },
  voiceRow: {
    height: VOICE_ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 6,
    gap: 8,
    overflow: "hidden",
  },
  voiceRowCopy: {
    flex: 1,
    gap: 1,
  },
  voiceNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  voiceName: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "600",
    flexShrink: 1,
  },
  voiceLocale: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 11.5,
    lineHeight: 14,
  },
  enhancedBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  enhancedBadgeText: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  previewButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  empty: {
    paddingVertical: 28,
    alignItems: "center",
    gap: 8,
  },
  emptyText: {
    fontFamily: "GoogleSansFlex-Regular",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
});
