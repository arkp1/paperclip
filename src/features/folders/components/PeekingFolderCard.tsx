import { Image } from "expo-image";
import { memo, useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import { resolveFolderIconName } from "@/features/folders/folderIcons";
import type { Folder } from "@/features/folders/types";
import {
  formatFolderPocketMeta,
  resolveFolderPreviewPaths,
  type FolderPreviewEntry,
} from "@/features/folders/utils/folderPreviewMap";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { AppText } from "@/shared/ui/AppText";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import {
  folderTone,
  hexToRgba,
  mixHex,
  pickFolderColorKey,
  spacing,
  useTheme,
} from "@/theme";

export type PeekingFolderVariant = "grid" | "compact";

type PeekingFolderCardProps = {
  folder: Folder;
  variant?: PeekingFolderVariant;
  previewEntry?: FolderPreviewEntry;
  onPress: (folder: Folder) => void;
  onMore?: (folder: Folder, anchor: MenuAnchor) => void;
};

type VariantMetrics = {
  totalHeight: number;
  outerRadius: number;
  tabTopRadius: number;
  shoulderRadius: number;
  shoulderDrop: number;
  tabWidthRatio: number;
  filletWidth: number;
  pocketHeight: number;
  creaseHeight: number;
  thumbRadius: number;
  thumbBaseTop: number;
  singleWidthRatio: number;
  singleHeight: number;
  pairWidthRatio: number;
  pairHeight: number;
  pairSpreadRatio: number;
  triSideWidthRatio: number;
  triSideHeight: number;
  triCenterWidthRatio: number;
  triCenterHeight: number;
  triSpreadRatio: number;
  triSideDropY: number;
  badgeSize: number;
  badgeRadius: number;
  badgeIconSize: number;
  pocketPadX: number;
  pocketPadTop: number;
  pocketPadBottom: number;
  copyGap: number;
  titleFontSize: number;
  titleLineHeight: number;
  metaFontSize: number;
  metaLineHeight: number;
  emptySpreadX: number;
  emptyWidthRatio: number;
  compactWidth: number;
};

const VARIANT_METRICS: Record<PeekingFolderVariant, VariantMetrics> = {
  grid: {
    totalHeight: 172,
    outerRadius: 22,
    tabTopRadius: 17,
    shoulderRadius: 15,
    shoulderDrop: 12,
    tabWidthRatio: 0.36,
    filletWidth: 20,
    pocketHeight: 92,
    creaseHeight: 7,
    thumbRadius: 11,
    thumbBaseTop: 15,
    singleWidthRatio: 0.56,
    singleHeight: 82,
    pairWidthRatio: 0.42,
    pairHeight: 78,
    pairSpreadRatio: 0.16,
    triSideWidthRatio: 0.34,
    triSideHeight: 74,
    triCenterWidthRatio: 0.39,
    triCenterHeight: 80,
    triSpreadRatio: 0.21,
    triSideDropY: 3,
    badgeSize: 32,
    badgeRadius: 10,
    badgeIconSize: 17,
    pocketPadX: 14,
    pocketPadTop: 9,
    pocketPadBottom: 14,
    copyGap: 1,
    titleFontSize: 14.5,
    titleLineHeight: 18,
    metaFontSize: 12,
    metaLineHeight: 15,
    emptySpreadX: 16,
    emptyWidthRatio: 0.36,
    compactWidth: 156,
  },
  compact: {
    totalHeight: 144,
    outerRadius: 20,
    tabTopRadius: 15,
    shoulderRadius: 13,
    shoulderDrop: 10,
    tabWidthRatio: 0.38,
    filletWidth: 18,
    pocketHeight: 80,
    creaseHeight: 6,
    thumbRadius: 10,
    thumbBaseTop: 13,
    singleWidthRatio: 0.56,
    singleHeight: 70,
    pairWidthRatio: 0.42,
    pairHeight: 66,
    pairSpreadRatio: 0.16,
    triSideWidthRatio: 0.34,
    triSideHeight: 62,
    triCenterWidthRatio: 0.39,
    triCenterHeight: 68,
    triSpreadRatio: 0.21,
    triSideDropY: 3,
    badgeSize: 26,
    badgeRadius: 8,
    badgeIconSize: 15,
    pocketPadX: 12,
    pocketPadTop: 8,
    pocketPadBottom: 12,
    copyGap: 1,
    titleFontSize: 13.5,
    titleLineHeight: 16.5,
    metaFontSize: 11.5,
    metaLineHeight: 14,
    emptySpreadX: 13,
    emptyWidthRatio: 0.36,
    compactWidth: 156,
  },
};

const PRESS_SPRING = {
  stiffness: 420,
  damping: 30,
  mass: 1,
  overshootClamping: true,
} as const;

type PocketPalette = {
  backSleeve: string;
  frontPocket: string;
  frontLip: string;
  outerHairline: string;
  creaseOpacity: number;
  badgeBg: string;
  badgeInk: string;
  paperFill: string;
  paperSecondaryFill: string;
  paperBorder: string;
  paperLine: string;
  slipFill: string;
  slipBorder: string;
  slipAccent: string;
  slipLine: string;
  thumbBorder: string;
  thumbPlaceholder: string;
  privacySlipFill: string;
  privacySlipBorder: string;
  privacyLockColor: string;
};

/**
 * Single continuous SVG path for the tabbed manila-folder silhouette:
 * rounded top-left tab -> soft S-fillet -> flat right shoulder -> matching
 * bottom outer radius. Eliminates the seam where separate tab/backplate
 * Views used to overlap.
 */
function buildFolderBackplatePath(
  width: number,
  height: number,
  outerRadius: number,
  tabTopRadius: number,
  shoulderRadius: number,
  shoulderDrop: number,
  tabWidthRatio: number,
  filletWidth: number,
  inset: number
): string {
  const safeW = Math.max(width, 40);
  const safeH = Math.max(height, 40);
  const x0 = inset;
  const y0 = inset;
  const x1 = safeW - inset;
  const y1 = safeH - inset;
  const shoulderY = y0 + shoulderDrop;

  const rBottom = Math.max(
    0,
    Math.min(outerRadius - inset, (x1 - x0) / 2, (y1 - shoulderY) / 2)
  );
  const rTab = Math.max(
    0,
    Math.min(tabTopRadius - inset * 0.5, (y1 - y0) / 2)
  );
  const rShoulder = Math.max(
    0,
    Math.min(shoulderRadius - inset * 0.5, (y1 - shoulderY) / 2)
  );

  const tabFlatEnd = Math.max(
    x0 + rTab + 4,
    Math.min(x1 - rShoulder - filletWidth - 4, safeW * tabWidthRatio)
  );
  const shoulderStart = tabFlatEnd + filletWidth;
  const c1x = tabFlatEnd + filletWidth * 0.52;
  const c2x = tabFlatEnd + filletWidth * 0.48;

  return [
    `M ${x0} ${y0 + rTab}`,
    `A ${rTab} ${rTab} 0 0 1 ${x0 + rTab} ${y0}`,
    `L ${tabFlatEnd} ${y0}`,
    `C ${c1x} ${y0} ${c2x} ${shoulderY} ${shoulderStart} ${shoulderY}`,
    `L ${x1 - rShoulder} ${shoulderY}`,
    `A ${rShoulder} ${rShoulder} 0 0 1 ${x1} ${shoulderY + rShoulder}`,
    `L ${x1} ${y1 - rBottom}`,
    `A ${rBottom} ${rBottom} 0 0 1 ${x1 - rBottom} ${y1}`,
    `L ${x0 + rBottom} ${y1}`,
    `A ${rBottom} ${rBottom} 0 0 1 ${x0} ${y1 - rBottom}`,
    "Z",
  ].join(" ");
}

/**
 * Tactile 3-layer M3 Expressive "peeking thumbnail folder pocket" card:
 *   1. Single continuous tabbed backplate SVG silhouette
 *   2. Count-aware fanned cover thumbnails (or crafted ruled slips / privacy slips)
 *   3. Soft pocket crease shadow + flush front pocket with 1px top highlight lip
 *   4. Continuous single-path 1px outer hairline border
 */
function PeekingFolderCardComponent({
  folder,
  variant = "grid",
  previewEntry,
  onPress,
  onMore,
}: PeekingFolderCardProps) {
  const { theme, isDark, amoled, folderTonal } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const rawGradientId = useId();
  const creaseGradientId = useMemo(
    () => `crease_${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [rawGradientId]
  );

  const metrics = VARIANT_METRICS[variant];
  const isAmoled = amoled && isDark;
  const colorKey = folder.colorKey ?? pickFolderColorKey(folder.id);

  // Measure actual card width on grid so SVG silhouette matches pixel-for-pixel;
  // seed with the exact 2-column grid calculation to avoid a first-frame jump.
  const estimatedGridWidth = Math.max(
    140,
    Math.round((windowWidth - spacing[4] * 2 - 12) / 2)
  );
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const cardWidth =
    variant === "compact"
      ? metrics.compactWidth
      : (measuredWidth ?? estimatedGridWidth);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (variant === "compact") {
        return;
      }
      const nextWidth = Math.round(event.nativeEvent.layout.width);
      if (nextWidth > 0 && nextWidth !== measuredWidth) {
        setMeasuredWidth(nextWidth);
      }
    },
    [measuredWidth, variant]
  );

  // Fast critical-damped UI-thread M3E press feedback.
  const pressProgress = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      pressProgress.value = 0;
    }
  }, [pressProgress, reduceMotion]);

  const handlePressIn = useCallback(() => {
    if (reduceMotion) {
      return;
    }
    pressProgress.value = withSpring(1, PRESS_SPRING);
  }, [pressProgress, reduceMotion]);

  const handlePressOut = useCallback(() => {
    if (reduceMotion) {
      pressProgress.value = 0;
      return;
    }
    pressProgress.value = withSpring(0, PRESS_SPRING);
  }, [pressProgress, reduceMotion]);

  const cardMotionStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : 1 - pressProgress.value * 0.025 }],
  }));

  const peekMotionStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: reduceMotion ? 0 : -pressProgress.value * 3 }],
  }));

  const palette = useMemo<PocketPalette>(() => {
    const tone = folderTone(
      colorKey,
      theme.scheme,
      theme.colors.background,
      theme.colors.surfaceContainer
    );

    if (isDark) {
      const baseSurface = isAmoled ? "#141518" : theme.colors.surfaceContainer;
      const recessedBase = isAmoled
        ? "#0F1012"
        : mixHex(baseSurface, "#000000", 0.24);
      const liftedBase = isAmoled
        ? "#17181B"
        : mixHex(baseSurface, "#FFFFFF", 0.05);

      const backSleeve = folderTonal
        ? mixHex(recessedBase, tone.backFlap, 0.26)
        : isAmoled
          ? "#111214"
          : mixHex(baseSurface, "#000000", 0.22);
      const frontPocket = folderTonal
        ? mixHex(liftedBase, tone.frontPocket, isAmoled ? 0.22 : 0.2)
        : isAmoled
          ? "#1B1C1F"
          : mixHex(baseSurface, "#FFFFFF", 0.06);

      return {
        backSleeve,
        frontPocket,
        frontLip: "rgba(255, 255, 255, 0.09)",
        outerHairline: isAmoled
          ? "rgba(255, 255, 255, 0.08)"
          : "rgba(255, 255, 255, 0.07)",
        creaseOpacity: isAmoled ? 0.36 : 0.26,
        badgeBg: mixHex(frontPocket, tone.frontPocket, folderTonal ? 0.32 : 0.22),
        badgeInk: tone.icon,
        paperFill: isAmoled ? "#24262A" : mixHex(baseSurface, "#FFFFFF", 0.12),
        paperSecondaryFill: isAmoled
          ? "#1B1D21"
          : mixHex(baseSurface, "#FFFFFF", 0.08),
        paperBorder: "rgba(255, 255, 255, 0.12)",
        paperLine: "rgba(255, 255, 255, 0.16)",
        slipFill: isAmoled
          ? mixHex("#1E2024", tone.frontPocket, 0.18)
          : mixHex(baseSurface, tone.frontPocket, 0.16),
        slipBorder: "rgba(255, 255, 255, 0.12)",
        slipAccent: hexToRgba(tone.icon, 0.45),
        slipLine: hexToRgba(tone.icon, 0.28),
        thumbBorder: "rgba(255, 255, 255, 0.12)",
        thumbPlaceholder: isAmoled
          ? "#1F2024"
          : mixHex(baseSurface, "#FFFFFF", 0.08),
        privacySlipFill: isAmoled
          ? "#1C1E22"
          : mixHex(baseSurface, "#FFFFFF", 0.09),
        privacySlipBorder: "rgba(255, 255, 255, 0.12)",
        privacyLockColor: "rgba(255, 255, 255, 0.58)",
      };
    }

    // Light mode (#FFFFFF canvas) — pastel backplate, softer lighter pocket, crisp 5% hairline
    const backSleeve = folderTonal
      ? mixHex(theme.colors.surfaceContainer, tone.backFlap, 0.36)
      : mixHex(theme.colors.surfaceContainer, "#C9CCD3", 0.28);
    const frontPocket = folderTonal
      ? mixHex("#FFFFFF", tone.frontPocket, 0.22)
      : "#F7F7F8";

    return {
      backSleeve,
      frontPocket,
      frontLip: "rgba(255, 255, 255, 0.65)",
      outerHairline: "rgba(0, 0, 0, 0.05)",
      creaseOpacity: 0.09,
      badgeBg: mixHex("#FFFFFF", tone.frontPocket, 0.48),
      badgeInk: tone.icon,
      paperFill: "#F5F2EA",
      paperSecondaryFill: "#EBE7DD",
      paperBorder: "rgba(0, 0, 0, 0.08)",
      paperLine: "rgba(60, 52, 42, 0.14)",
      slipFill: folderTonal
        ? mixHex("#FFFFFF", tone.frontPocket, 0.14)
        : "#F3F2EF",
      slipBorder: "rgba(255, 255, 255, 0.85)",
      slipAccent: hexToRgba(tone.icon, 0.38),
      slipLine: hexToRgba(tone.icon, 0.2),
      thumbBorder: "rgba(255, 255, 255, 0.85)",
      thumbPlaceholder: "#EAE6DC",
      privacySlipFill: "#E8EBF0",
      privacySlipBorder: "rgba(44, 53, 70, 0.12)",
      privacyLockColor: "#4B5567",
    };
  }, [
    colorKey,
    folderTonal,
    isAmoled,
    isDark,
    theme.colors.background,
    theme.colors.surfaceContainer,
    theme.scheme,
  ]);

  const backplateFillPath = useMemo(
    () =>
      buildFolderBackplatePath(
        cardWidth,
        metrics.totalHeight,
        metrics.outerRadius,
        metrics.tabTopRadius,
        metrics.shoulderRadius,
        metrics.shoulderDrop,
        metrics.tabWidthRatio,
        metrics.filletWidth,
        0
      ),
    [cardWidth, metrics]
  );

  const backplateStrokePath = useMemo(
    () =>
      buildFolderBackplatePath(
        cardWidth,
        metrics.totalHeight,
        metrics.outerRadius,
        metrics.tabTopRadius,
        metrics.shoulderRadius,
        metrics.shoulderDrop,
        metrics.tabWidthRatio,
        metrics.filletWidth,
        0.5
      ),
    [cardWidth, metrics]
  );

  // Strict privacy rule: never resolve real cover URIs for private/locked folders.
  const candidateUris = useMemo(() => {
    if (folder.isPrivate) {
      return [];
    }
    const rawPaths = resolveFolderPreviewPaths(
      folder,
      previewEntry ? new Map([[folder.id, previewEntry]]) : undefined
    );
    const resolved: string[] = [];
    const seen = new Set<string>();
    for (const rawPath of rawPaths) {
      const uri = resolvePreviewImageUri(rawPath);
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        resolved.push(uri);
      }
      if (resolved.length >= 3) {
        break;
      }
    }
    return resolved;
  }, [folder, previewEntry]);

  const [failedUris, setFailedUris] = useState<string[]>([]);
  const handleImageError = useCallback((uri: string) => {
    setFailedUris((previous) =>
      previous.includes(uri) ? previous : [...previous, uri]
    );
  }, []);

  const visibleUris = useMemo(() => {
    if (failedUris.length === 0) {
      return candidateUris;
    }
    return candidateUris.filter((uri) => !failedUris.includes(uri));
  }, [candidateUris, failedUris]);

  const customIconName = resolveFolderIconName(folder.iconKey);
  const badgeIconName = customIconName ?? "folder-outline";
  const totalCount = previewEntry ? previewEntry.totalCount : folder.bookmarkCount;
  const unreadCount = previewEntry ? previewEntry.unreadCount : folder.unreadCount;
  const metaLabel = formatFolderPocketMeta(
    totalCount,
    unreadCount,
    folder.isPrivate
  );

  // Count-aware peek slot count (0 = empty illustration, 1 = single centered card,
  // 2 = balanced pair, 3 = fanned trio).
  const slotCount = folder.isPrivate
    ? 0
    : Math.min(3, Math.max(totalCount ?? 0, visibleUris.length));

  const singleWidth = Math.round(cardWidth * metrics.singleWidthRatio);
  const pairWidth = Math.round(cardWidth * metrics.pairWidthRatio);
  const pairSpreadX = Math.round(cardWidth * metrics.pairSpreadRatio);
  const triSideWidth = Math.round(cardWidth * metrics.triSideWidthRatio);
  const triCenterWidth = Math.round(cardWidth * metrics.triCenterWidthRatio);
  const triSpreadX = Math.round(cardWidth * metrics.triSpreadRatio);
  const emptySlipWidth = Math.round(cardWidth * metrics.emptyWidthRatio);

  const handlePress = useCallback(() => {
    onPress(folder);
  }, [folder, onPress]);

  const handleLongPress = useMemo(() => {
    if (!onMore) {
      return undefined;
    }
    return (event: { nativeEvent: { pageX: number; pageY: number } }) =>
      onMore(folder, {
        x: event.nativeEvent.pageX,
        y: event.nativeEvent.pageY,
      });
  }, [folder, onMore]);

  const handleMorePress = useCallback(
    (event: { nativeEvent: { pageX: number; pageY: number } }) => {
      onMore?.(folder, {
        x: event.nativeEvent.pageX,
        y: event.nativeEvent.pageY,
      });
    },
    [folder, onMore]
  );

  return (
    <Animated.View
      onLayout={handleLayout}
      style={[
        cardMotionStyle,
        {
          width: variant === "compact" ? metrics.compactWidth : undefined,
          height: metrics.totalHeight,
        },
      ]}
    >
      <ExpressivePressable
        accessibilityRole="button"
        accessibilityLabel={`${folder.name}. ${metaLabel}.`}
        accessibilityHint="Opens this folder"
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onLongPress={handleLongPress}
        delayLongPress={350}
        rippleVariant="bounded"
        style={[
          styles.root,
          {
            width: "100%",
            height: metrics.totalHeight,
            borderTopLeftRadius: metrics.tabTopRadius,
            borderTopRightRadius: metrics.shoulderRadius,
            borderBottomLeftRadius: metrics.outerRadius,
            borderBottomRightRadius: metrics.outerRadius,
          },
        ]}
      >
        {/* Layer 1: Single continuous tabbed backplate (zero seam artifact) */}
        <View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        >
          <Svg width={cardWidth} height={metrics.totalHeight}>
            <Path d={backplateFillPath} fill={palette.backSleeve} />
          </Svg>
        </View>

        {/* Layer 2: Count-aware peeking thumbnails / ruled slips / privacy slips */}
        <Animated.View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.peekLayer,
            peekMotionStyle,
            {
              height: metrics.totalHeight - metrics.pocketHeight + 28,
            },
          ]}
        >
          {folder.isPrivate ? (
            <PrivacySlips
              metrics={metrics}
              palette={palette}
              slipWidth={emptySlipWidth}
            />
          ) : slotCount === 0 ? (
            <EmptyPaperSlips
              metrics={metrics}
              palette={palette}
              slipWidth={emptySlipWidth}
            />
          ) : slotCount === 1 ? (
            <PeekingCardSlot
              uri={visibleUris[0]}
              width={singleWidth}
              height={metrics.singleHeight}
              top={metrics.thumbBaseTop}
              radius={metrics.thumbRadius}
              translateX={0}
              rotateDeg={-1.5}
              zIndex={2}
              palette={palette}
              isDark={isDark}
              onError={handleImageError}
            />
          ) : slotCount === 2 ? (
            <>
              <PeekingCardSlot
                uri={visibleUris[1]}
                width={pairWidth}
                height={metrics.pairHeight}
                top={metrics.thumbBaseTop + 2}
                radius={metrics.thumbRadius}
                translateX={pairSpreadX}
                rotateDeg={5}
                zIndex={1}
                palette={palette}
                isDark={isDark}
                onError={handleImageError}
              />
              <PeekingCardSlot
                uri={visibleUris[0]}
                width={pairWidth}
                height={metrics.pairHeight}
                top={metrics.thumbBaseTop + 1}
                radius={metrics.thumbRadius}
                translateX={-pairSpreadX}
                rotateDeg={-5}
                zIndex={2}
                palette={palette}
                isDark={isDark}
                onError={handleImageError}
              />
            </>
          ) : (
            <>
              <PeekingCardSlot
                uri={visibleUris[1]}
                width={triSideWidth}
                height={metrics.triSideHeight}
                top={metrics.thumbBaseTop + metrics.triSideDropY}
                radius={metrics.thumbRadius}
                translateX={-triSpreadX}
                rotateDeg={-7}
                zIndex={1}
                palette={palette}
                isDark={isDark}
                onError={handleImageError}
              />
              <PeekingCardSlot
                uri={visibleUris[2]}
                width={triSideWidth}
                height={metrics.triSideHeight}
                top={metrics.thumbBaseTop + metrics.triSideDropY}
                radius={metrics.thumbRadius}
                translateX={triSpreadX}
                rotateDeg={7}
                zIndex={2}
                palette={palette}
                isDark={isDark}
                onError={handleImageError}
              />
              <PeekingCardSlot
                uri={visibleUris[0]}
                width={triCenterWidth}
                height={metrics.triCenterHeight}
                top={metrics.thumbBaseTop}
                radius={metrics.thumbRadius}
                translateX={0}
                rotateDeg={0}
                zIndex={3}
                palette={palette}
                isDark={isDark}
                onError={handleImageError}
              />
            </>
          )}
        </Animated.View>

        {/* Soft shadow gradient right above/behind the pocket crease */}
        <View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.pocketCrease,
            {
              bottom: metrics.pocketHeight,
              height: metrics.creaseHeight,
            },
          ]}
        >
          <Svg width={cardWidth} height={metrics.creaseHeight}>
            <Defs>
              <LinearGradient id={creaseGradientId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity="0" />
                <Stop
                  offset="1"
                  stopColor="#000000"
                  stopOpacity={palette.creaseOpacity}
                />
              </LinearGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width={cardWidth}
              height={metrics.creaseHeight}
              fill={`url(#${creaseGradientId})`}
            />
          </Svg>
        </View>

        {/* Layer 3: Flush front pocket (zero side notches, exact outer bottom radius) */}
        <View
          style={[
            styles.frontPocket,
            {
              height: metrics.pocketHeight,
              borderBottomLeftRadius: metrics.outerRadius,
              borderBottomRightRadius: metrics.outerRadius,
              backgroundColor: palette.frontPocket,
              paddingHorizontal: metrics.pocketPadX,
              paddingTop: metrics.pocketPadTop,
              paddingBottom: metrics.pocketPadBottom,
            },
          ]}
        >
          {/* Crisp 1px top highlight lip */}
          <View
            pointerEvents="none"
            style={[
              styles.pocketLip,
              {
                backgroundColor: palette.frontLip,
              },
            ]}
          />

          <View style={styles.pocketTopRow}>
            <View style={styles.badgeCluster}>
              <View
                style={[
                  styles.iconBadge,
                  {
                    width: metrics.badgeSize,
                    height: metrics.badgeSize,
                    borderRadius: metrics.badgeRadius,
                    backgroundColor: palette.badgeBg,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={badgeIconName}
                  size={metrics.badgeIconSize}
                  color={palette.badgeInk}
                />
              </View>
              {folder.isPrivate ? (
                <MaterialCommunityIcons
                  name="lock-outline"
                  size={variant === "compact" ? 12 : 13}
                  color={theme.colors.onSurfaceVariant}
                  style={styles.lockGlyph}
                />
              ) : null}
            </View>

            {variant === "grid" && onMore ? (
              <ExpressivePressable
                accessibilityRole="button"
                accessibilityLabel={`More actions for ${folder.name}`}
                hitSlop={6}
                rippleVariant="circular"
                onPress={handleMorePress}
                style={styles.moreButton}
              >
                <MaterialCommunityIcons
                  name="dots-vertical"
                  size={18}
                  color={theme.colors.onSurfaceVariant}
                />
              </ExpressivePressable>
            ) : null}
          </View>

          <View style={[styles.copy, { gap: metrics.copyGap }]}>
            <AppText
              numberOfLines={1}
              color={theme.colors.onSurface}
              style={[
                styles.title,
                {
                  fontSize: metrics.titleFontSize,
                  lineHeight: metrics.titleLineHeight,
                },
              ]}
            >
              {folder.name}
            </AppText>
            <AppText
              numberOfLines={1}
              color={theme.colors.onSurfaceVariant}
              style={[
                styles.meta,
                {
                  fontSize: metrics.metaFontSize,
                  lineHeight: metrics.metaLineHeight,
                },
              ]}
            >
              {metaLabel}
            </AppText>
          </View>
        </View>

        {/* Layer 4: Continuous single-path 1px outer hairline border */}
        <View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, styles.hairlineOverlay]}
        >
          <Svg width={cardWidth} height={metrics.totalHeight}>
            <Path
              d={backplateStrokePath}
              fill="none"
              stroke={palette.outerHairline}
              strokeWidth={1}
            />
          </Svg>
        </View>
      </ExpressivePressable>
    </Animated.View>
  );
}

const PeekingCardSlot = memo(function PeekingCardSlot({
  uri,
  width,
  height,
  top,
  radius,
  translateX,
  rotateDeg,
  zIndex,
  palette,
  isDark,
  onError,
}: {
  uri?: string;
  width: number;
  height: number;
  top: number;
  radius: number;
  translateX: number;
  rotateDeg: number;
  zIndex: number;
  palette: PocketPalette;
  isDark: boolean;
  onError: (uri: string) => void;
}) {
  const frameStyle = [
    styles.thumbWrap,
    {
      width,
      height,
      top,
      borderRadius: radius,
      borderColor: uri ? palette.thumbBorder : palette.slipBorder,
      backgroundColor: uri ? palette.thumbPlaceholder : palette.slipFill,
      zIndex,
      shadowColor: "#000000",
      shadowOpacity: isDark ? 0.36 : 0.14,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 2 },
      elevation: isDark ? 1 : 2,
      transform: [{ translateX }, { rotate: `${rotateDeg}deg` }],
    },
  ];

  if (uri) {
    return (
      <View style={frameStyle}>
        <Image
          source={{ uri }}
          recyclingKey={uri}
          contentFit="cover"
          transition={0}
          cachePolicy="memory-disk"
          style={styles.thumbImage}
          onError={() => onError(uri)}
        />
      </View>
    );
  }

  // Intentional ruled mini-card for saved items without a cover image URL.
  return (
    <View style={[frameStyle, styles.ruledSlip]}>
      <View
        style={[
          styles.ruledSlipAccent,
          { backgroundColor: palette.slipAccent },
        ]}
      />
      <View
        style={[
          styles.paperLine,
          { width: "78%", backgroundColor: palette.slipLine },
        ]}
      />
      <View
        style={[
          styles.paperLine,
          { width: "62%", backgroundColor: palette.slipLine },
        ]}
      />
      <View
        style={[
          styles.paperLine,
          { width: "46%", backgroundColor: palette.slipLine },
        ]}
      />
    </View>
  );
});

const EmptyPaperSlips = memo(function EmptyPaperSlips({
  metrics,
  palette,
  slipWidth,
}: {
  metrics: VariantMetrics;
  palette: PocketPalette;
  slipWidth: number;
}) {
  const slipHeight = metrics.triSideHeight - 4;
  return (
    <>
      <View
        style={[
          styles.slip,
          {
            width: slipWidth - 4,
            height: slipHeight - 4,
            top: metrics.thumbBaseTop + 6,
            borderRadius: metrics.thumbRadius,
            backgroundColor: palette.paperSecondaryFill,
            borderColor: palette.paperBorder,
            transform: [
              { translateX: metrics.emptySpreadX },
              { rotate: "6deg" },
            ],
            zIndex: 1,
          },
        ]}
      />
      <View
        style={[
          styles.slip,
          {
            width: slipWidth,
            height: slipHeight,
            top: metrics.thumbBaseTop + 2,
            borderRadius: metrics.thumbRadius,
            backgroundColor: palette.paperFill,
            borderColor: palette.paperBorder,
            transform: [
              { translateX: -metrics.emptySpreadX * 0.85 },
              { rotate: "-5deg" },
            ],
            zIndex: 2,
          },
        ]}
      >
        <View
          style={[
            styles.paperLine,
            { width: "58%", backgroundColor: palette.paperLine },
          ]}
        />
        <View
          style={[
            styles.paperLine,
            { width: "76%", backgroundColor: palette.paperLine },
          ]}
        />
        <View
          style={[
            styles.paperLine,
            { width: "44%", backgroundColor: palette.paperLine },
          ]}
        />
      </View>
    </>
  );
});

const PrivacySlips = memo(function PrivacySlips({
  metrics,
  palette,
  slipWidth,
}: {
  metrics: VariantMetrics;
  palette: PocketPalette;
  slipWidth: number;
}) {
  const slipHeight = metrics.triSideHeight - 6;
  return (
    <>
      <View
        style={[
          styles.slip,
          {
            width: slipWidth - 4,
            height: slipHeight - 4,
            top: metrics.thumbBaseTop + 7,
            borderRadius: metrics.thumbRadius,
            backgroundColor: palette.privacySlipFill,
            borderColor: palette.privacySlipBorder,
            transform: [
              { translateX: metrics.emptySpreadX },
              { rotate: "6deg" },
            ],
            zIndex: 1,
          },
        ]}
      />
      <View
        style={[
          styles.privacyFrontSlip,
          {
            width: slipWidth,
            height: slipHeight,
            top: metrics.thumbBaseTop + 3,
            borderRadius: metrics.thumbRadius,
            backgroundColor: palette.privacySlipFill,
            borderColor: palette.privacySlipBorder,
            transform: [
              { translateX: -metrics.emptySpreadX * 0.7 },
              { rotate: "-4deg" },
            ],
            zIndex: 2,
          },
        ]}
      >
        <MaterialCommunityIcons
          name="lock-outline"
          size={16}
          color={palette.privacyLockColor}
        />
      </View>
    </>
  );
});

export const PeekingFolderCard = memo(PeekingFolderCardComponent);

const styles = StyleSheet.create({
  root: {
    position: "relative",
    justifyContent: "flex-end",
  },
  peekLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 2,
  },
  thumbWrap: {
    position: "absolute",
    borderWidth: 1.5,
    overflow: "hidden",
  },
  thumbImage: {
    width: "100%",
    height: "100%",
  },
  ruledSlip: {
    paddingHorizontal: 9,
    paddingTop: 10,
    gap: 5,
  },
  ruledSlipAccent: {
    width: "40%",
    height: 4,
    borderRadius: 2,
    marginBottom: 1,
  },
  slip: {
    position: "absolute",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingTop: 10,
    gap: 5,
  },
  privacyFrontSlip: {
    position: "absolute",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 10,
  },
  paperLine: {
    height: 3,
    borderRadius: 2,
  },
  pocketCrease: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 9,
  },
  frontPocket: {
    position: "relative",
    width: "100%",
    justifyContent: "space-between",
    overflow: "hidden",
    zIndex: 10,
  },
  pocketLip: {
    position: "absolute",
    top: 0,
    left: 1,
    right: 1,
    height: 1,
  },
  pocketTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  badgeCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  iconBadge: {
    alignItems: "center",
    justifyContent: "center",
  },
  lockGlyph: {
    opacity: 0.78,
  },
  moreButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  copy: {
    alignItems: "flex-start",
  },
  title: {
    fontWeight: "700",
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  meta: {
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  hairlineOverlay: {
    zIndex: 20,
  },
});
