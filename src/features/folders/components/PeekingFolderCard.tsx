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
  singleTop: number;
  pairFrontTop: number;
  pairBackTop: number;
  triSideTop: number;
  triCenterTop: number;
  badgeSize: number;
  badgeRadius: number;
  badgeIconSize: number;
  pocketPadX: number;
  pocketPadTop: number;
  pocketPadBottom: number;
  rowGap: number;
  titleGap: number;
  titleFontSize: number;
  titleLineHeight: number;
  metaFontSize: number;
  metaLineHeight: number;
  moreSize: number;
  moreIconSize: number;
  emptySpreadX: number;
  emptyWidthRatio: number;
  emptyHeight: number;
  emptyFrontTop: number;
  compactWidth: number;
};

const VARIANT_METRICS: Record<PeekingFolderVariant, VariantMetrics> = {
  grid: {
    totalHeight: 146,
    outerRadius: 22,
    tabTopRadius: 17,
    shoulderRadius: 15,
    shoulderDrop: 11,
    tabWidthRatio: 0.36,
    filletWidth: 20,
    pocketHeight: 72,
    creaseHeight: 7,
    thumbRadius: 12,
    singleTop: 17,
    pairFrontTop: 21,
    pairBackTop: 23,
    triSideTop: 22,
    triCenterTop: 19,
    badgeSize: 26,
    badgeRadius: 8,
    badgeIconSize: 15,
    pocketPadX: 13,
    pocketPadTop: 12,
    pocketPadBottom: 12,
    rowGap: 6,
    titleGap: 8,
    titleFontSize: 15,
    titleLineHeight: 19,
    metaFontSize: 12,
    metaLineHeight: 15.5,
    moreSize: 26,
    moreIconSize: 18,
    emptySpreadX: 15,
    emptyWidthRatio: 0.36,
    emptyHeight: 74,
    emptyFrontTop: 19,
    compactWidth: 156,
  },
  compact: {
    totalHeight: 132,
    outerRadius: 20,
    tabTopRadius: 15,
    shoulderRadius: 13,
    shoulderDrop: 10,
    tabWidthRatio: 0.38,
    filletWidth: 18,
    pocketHeight: 68,
    creaseHeight: 6,
    thumbRadius: 10,
    singleTop: 13,
    pairFrontTop: 17,
    pairBackTop: 19,
    triSideTop: 18,
    triCenterTop: 15,
    badgeSize: 24,
    badgeRadius: 7,
    badgeIconSize: 14,
    pocketPadX: 12,
    pocketPadTop: 11,
    pocketPadBottom: 11,
    rowGap: 6,
    titleGap: 7,
    titleFontSize: 14,
    titleLineHeight: 17.5,
    metaFontSize: 11.5,
    metaLineHeight: 14.5,
    moreSize: 24,
    moreIconSize: 16,
    emptySpreadX: 13,
    emptyWidthRatio: 0.36,
    emptyHeight: 66,
    emptyFrontTop: 16,
    compactWidth: 156,
  },
};

const FROSTED_BLUR_RADIUS = 20;
const BLURRED_SLIP_OPACITY = 0.32;

const PEEK_SIDE_MARGIN = 14;
const SINGLE_ANGLE_DEG = -1.5;
const PAIR_ANGLE_DEG = 5;
const TRI_SIDE_ANGLE_DEG = 6;

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes the exact maximum horizontal offset from card center such that the
 * outermost rotated corner of a square thumbnail stays at least `safeMargin`
 * dp away from the folder card's left and right edges.
 */
function maxSafeThumbSpread(
  cardWidth: number,
  thumbSize: number,
  angleDeg: number,
  safeMargin = PEEK_SIDE_MARGIN
): number {
  const rad = (Math.abs(angleDeg) * Math.PI) / 180;
  const halfBound = (thumbSize / 2) * (Math.cos(rad) + Math.sin(rad));
  const innerHalf = cardWidth / 2 - safeMargin;
  return Math.max(0, Math.floor(innerHalf - halfBound));
}

const PRESS_SPRING = {
  stiffness: 420,
  damping: 30,
  mass: 1,
  overshootClamping: true,
} as const;

type PocketPalette = {
  backSleeve: string;
  frontPocket: string;
  sleeveTopOpacity: number;
  sleeveMidOpacity: number;
  sleeveBottomOpacity: number;
  sheenTopOpacity: number;
  sheenHeight: number;
  frontLip: string;
  frontLipHeight: number;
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
 * Flush front pocket silhouette: flat top lip, flush vertical edges, and
 * rounded bottom corners matching the outer folder radius so the translucent
 * SVG poly-sleeve clips cleanly without relying on Android View alpha-clipping.
 */
function buildFrontPocketPath(
  width: number,
  height: number,
  bottomRadius: number
): string {
  const w = Math.max(width, 20);
  const h = Math.max(height, 20);
  const r = Math.max(0, Math.min(bottomRadius, w / 2, h));
  return [
    `M 0 0`,
    `L ${w} 0`,
    `L ${w} ${h - r}`,
    `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
    `L ${r} ${h}`,
    `A ${r} ${r} 0 0 1 0 ${h - r}`,
    "Z",
  ].join(" ");
}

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
  const safeId = useMemo(
    () => rawGradientId.replace(/[^a-zA-Z0-9_-]/g, ""),
    [rawGradientId]
  );
  const creaseGradientId = `crease_${safeId}`;
  const sleeveGradientId = `sleeve_${safeId}`;
  const sheenGradientId = `sheen_${safeId}`;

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
    transform: [{ translateY: reduceMotion ? 0 : -pressProgress.value * 4 }],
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
        ? mixHex(liftedBase, tone.frontPocket, isAmoled ? 0.24 : 0.22)
        : isAmoled
          ? "#1B1C1F"
          : mixHex(baseSurface, "#FFFFFF", 0.06);

      return {
        backSleeve,
        frontPocket,
        sleeveTopOpacity: isAmoled ? 0.6 : 0.58,
        sleeveMidOpacity: isAmoled ? 0.87 : 0.86,
        sleeveBottomOpacity: isAmoled ? 0.93 : 0.92,
        sheenTopOpacity: 0.08,
        sheenHeight: 14,
        frontLip: isAmoled
          ? "rgba(255, 255, 255, 0.2)"
          : "rgba(255, 255, 255, 0.18)",
        frontLipHeight: 1,
        outerHairline: isAmoled
          ? "rgba(255, 255, 255, 0.09)"
          : "rgba(255, 255, 255, 0.08)",
        creaseOpacity: isAmoled ? 0.28 : 0.2,
        badgeBg: hexToRgba(
          mixHex(frontPocket, tone.frontPocket, folderTonal ? 0.36 : 0.26),
          0.9
        ),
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
      sleeveTopOpacity: 0.6,
      sleeveMidOpacity: 0.84,
      sleeveBottomOpacity: 0.9,
      sheenTopOpacity: 0.28,
      sheenHeight: 16,
      frontLip: "rgba(255, 255, 255, 0.9)",
      frontLipHeight: 1.25,
      outerHairline: "rgba(0, 0, 0, 0.06)",
      creaseOpacity: 0.06,
      badgeBg: hexToRgba(
        mixHex("#FFFFFF", tone.frontPocket, folderTonal ? 0.52 : 0.34),
        0.9
      ),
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

  const frontPocketPath = useMemo(
    () =>
      buildFrontPocketPath(
        cardWidth,
        metrics.pocketHeight,
        metrics.outerRadius
      ),
    [cardWidth, metrics.outerRadius, metrics.pocketHeight]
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

  const pocketTop = metrics.totalHeight - metrics.pocketHeight;
  const innerWidth = Math.max(96, cardWidth - PEEK_SIDE_MARGIN * 2);
  const isCompact = variant === "compact";

  const singleSize = isCompact
    ? clampNumber(Math.round(innerWidth * 0.64), 70, 84)
    : clampNumber(Math.round(innerWidth * 0.65), 82, 102);

  const pairSize = isCompact
    ? clampNumber(Math.round(innerWidth * 0.56), 62, 76)
    : clampNumber(Math.round(innerWidth * 0.56), 70, 92);
  const pairSpreadX = Math.min(
    maxSafeThumbSpread(cardWidth, pairSize, PAIR_ANGLE_DEG),
    Math.round(innerWidth * 0.19)
  );

  const triCenterSize = isCompact
    ? clampNumber(Math.round(innerWidth * 0.6), 66, 82)
    : clampNumber(Math.round(innerWidth * 0.62), 78, 98);
  const triSideSize = isCompact
    ? clampNumber(Math.round(innerWidth * 0.5), 56, 70)
    : clampNumber(Math.round(innerWidth * 0.52), 66, 84);
  const triSpreadX = Math.min(
    maxSafeThumbSpread(cardWidth, triSideSize, TRI_SIDE_ANGLE_DEG),
    Math.round(triCenterSize * 0.36)
  );

  const emptySlipWidth = Math.round(cardWidth * metrics.emptyWidthRatio);

  const renderPeekStack = (blurred: boolean) => {
    if (folder.isPrivate) {
      return (
        <PrivacySlips
          metrics={metrics}
          palette={palette}
          slipWidth={emptySlipWidth}
          blurred={blurred}
        />
      );
    }
    if (slotCount === 0) {
      return (
        <EmptyPaperSlips
          metrics={metrics}
          palette={palette}
          slipWidth={emptySlipWidth}
          blurred={blurred}
        />
      );
    }
    if (slotCount === 1) {
      return (
        <PeekingCardSlot
          uri={visibleUris[0]}
          size={singleSize}
          top={metrics.singleTop}
          radius={metrics.thumbRadius}
          translateX={0}
          rotateDeg={SINGLE_ANGLE_DEG}
          zIndex={2}
          palette={palette}
          isDark={isDark}
          blurred={blurred}
          onError={handleImageError}
        />
      );
    }
    if (slotCount === 2) {
      return (
        <>
          <PeekingCardSlot
            uri={visibleUris[1]}
            size={pairSize}
            top={metrics.pairBackTop}
            radius={metrics.thumbRadius}
            translateX={pairSpreadX}
            rotateDeg={PAIR_ANGLE_DEG}
            zIndex={1}
            palette={palette}
            isDark={isDark}
            blurred={blurred}
            onError={handleImageError}
          />
          <PeekingCardSlot
            uri={visibleUris[0]}
            size={pairSize}
            top={metrics.pairFrontTop}
            radius={metrics.thumbRadius}
            translateX={-pairSpreadX}
            rotateDeg={-PAIR_ANGLE_DEG}
            zIndex={2}
            palette={palette}
            isDark={isDark}
            blurred={blurred}
            onError={handleImageError}
          />
        </>
      );
    }
    return (
      <>
        <PeekingCardSlot
          uri={visibleUris[1]}
          size={triSideSize}
          top={metrics.triSideTop}
          radius={metrics.thumbRadius}
          translateX={-triSpreadX}
          rotateDeg={-TRI_SIDE_ANGLE_DEG}
          zIndex={1}
          palette={palette}
          isDark={isDark}
          blurred={blurred}
          onError={handleImageError}
        />
        <PeekingCardSlot
          uri={visibleUris[2]}
          size={triSideSize}
          top={metrics.triSideTop}
          radius={metrics.thumbRadius}
          translateX={triSpreadX}
          rotateDeg={TRI_SIDE_ANGLE_DEG}
          zIndex={2}
          palette={palette}
          isDark={isDark}
          blurred={blurred}
          onError={handleImageError}
        />
        <PeekingCardSlot
          uri={visibleUris[0]}
          size={triCenterSize}
          top={metrics.triCenterTop}
          radius={metrics.thumbRadius}
          translateX={0}
          rotateDeg={0}
          zIndex={3}
          palette={palette}
          isDark={isDark}
          blurred={blurred}
          onError={handleImageError}
        />
      </>
    );
  };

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

        {/* Layer 2: Sharp 1:1 square thumbnails clipped cleanly at the pocket lip */}
        <View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.peekClip,
            {
              height: pocketTop,
              borderTopLeftRadius: metrics.tabTopRadius,
              borderTopRightRadius: metrics.shoulderRadius,
            },
          ]}
        >
          <Animated.View
            style={[
              styles.peekLayer,
              peekMotionStyle,
              {
                height: metrics.totalHeight,
              },
            ]}
          >
            {renderPeekStack(false)}
          </Animated.View>
        </View>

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

        {/* Layer 3: Frosted glass front pocket (blurred underlay + tint + content) */}
        <View
          style={[
            styles.frontPocket,
            {
              height: metrics.pocketHeight,
              borderBottomLeftRadius: metrics.outerRadius,
              borderBottomRightRadius: metrics.outerRadius,
              paddingHorizontal: metrics.pocketPadX,
              paddingTop: metrics.pocketPadTop,
              paddingBottom: metrics.pocketPadBottom,
              gap: metrics.rowGap,
            },
          ]}
        >
          {/* 3a. Hardware-cached blurred thumbnail underlay locked 1:1 with sharp stack */}
          <View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.pocketUnderlay,
              {
                top: -pocketTop,
                height: metrics.totalHeight,
              },
            ]}
          >
            <Animated.View
              style={[
                styles.peekLayer,
                peekMotionStyle,
                {
                  height: metrics.totalHeight,
                },
              ]}
            >
              {renderPeekStack(true)}
            </Animated.View>
          </View>

          {/* 3b. Translucent frosted glass tint + specular top sheen */}
          <View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={StyleSheet.absoluteFill}
          >
            <Svg width={cardWidth} height={metrics.pocketHeight}>
              <Defs>
                <LinearGradient
                  id={sleeveGradientId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <Stop
                    offset="0"
                    stopColor={palette.frontPocket}
                    stopOpacity={palette.sleeveTopOpacity}
                  />
                  <Stop
                    offset="0.5"
                    stopColor={palette.frontPocket}
                    stopOpacity={palette.sleeveMidOpacity}
                  />
                  <Stop
                    offset="1"
                    stopColor={palette.frontPocket}
                    stopOpacity={palette.sleeveBottomOpacity}
                  />
                </LinearGradient>
                <LinearGradient
                  id={sheenGradientId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <Stop
                    offset="0"
                    stopColor="#FFFFFF"
                    stopOpacity={palette.sheenTopOpacity}
                  />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Path d={frontPocketPath} fill={`url(#${sleeveGradientId})`} />
              <Rect
                x="0"
                y="0"
                width={cardWidth}
                height={palette.sheenHeight}
                fill={`url(#${sheenGradientId})`}
              />
            </Svg>
          </View>

          {/* Crisp specular frosted top rim */}
          <View
            pointerEvents="none"
            style={[
              styles.pocketLip,
              {
                height: palette.frontLipHeight,
                backgroundColor: palette.frontLip,
              },
            ]}
          />

          <View style={[styles.pocketHeaderRow, { gap: metrics.titleGap }]}>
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

            <AppText
              numberOfLines={1}
              ellipsizeMode="tail"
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

            {folder.isPrivate ? (
              <MaterialCommunityIcons
                name="lock-outline"
                size={variant === "compact" ? 12 : 13}
                color={theme.colors.onSurfaceVariant}
                style={styles.lockGlyph}
              />
            ) : null}

            {variant === "grid" && onMore ? (
              <ExpressivePressable
                accessibilityRole="button"
                accessibilityLabel={`More actions for ${folder.name}`}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                rippleVariant="circular"
                onPress={handleMorePress}
                style={[
                  styles.moreButton,
                  {
                    width: metrics.moreSize,
                    height: metrics.moreSize,
                    borderRadius: metrics.moreSize / 2,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name="dots-vertical"
                  size={metrics.moreIconSize}
                  color={theme.colors.onSurfaceVariant}
                />
              </ExpressivePressable>
            ) : null}
          </View>

          <AppText
            numberOfLines={1}
            ellipsizeMode="tail"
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
  size,
  top,
  radius,
  translateX,
  rotateDeg,
  zIndex,
  palette,
  isDark,
  blurred,
  onError,
}: {
  uri?: string;
  size: number;
  top: number;
  radius: number;
  translateX: number;
  rotateDeg: number;
  zIndex: number;
  palette: PocketPalette;
  isDark: boolean;
  blurred: boolean;
  onError: (uri: string) => void;
}) {
  const frameStyle = [
    styles.thumbWrap,
    {
      width: size,
      height: size,
      aspectRatio: 1,
      top,
      borderRadius: radius,
      borderWidth: blurred ? 0 : 1.5,
      borderColor: uri ? palette.thumbBorder : palette.slipBorder,
      backgroundColor: uri ? palette.thumbPlaceholder : palette.slipFill,
      opacity: !uri && blurred ? BLURRED_SLIP_OPACITY : 1,
      zIndex,
      shadowColor: "#000000",
      shadowOpacity: blurred ? 0 : isDark ? 0.36 : 0.14,
      shadowRadius: blurred ? 0 : 4,
      shadowOffset: { width: 0, height: blurred ? 0 : 2 },
      elevation: blurred ? 0 : isDark ? 1 : 2,
      transform: [{ translateX }, { rotate: `${rotateDeg}deg` }],
    },
  ];

  if (uri) {
    return (
      <View style={frameStyle}>
        <Image
          source={{ uri }}
          recyclingKey={blurred ? `${uri}::blur` : uri}
          blurRadius={blurred ? FROSTED_BLUR_RADIUS : 0}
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
  blurred,
}: {
  metrics: VariantMetrics;
  palette: PocketPalette;
  slipWidth: number;
  blurred: boolean;
}) {
  const slipHeight = metrics.emptyHeight;
  const slipOpacity = blurred ? BLURRED_SLIP_OPACITY : 1;
  return (
    <>
      <View
        style={[
          styles.slip,
          {
            width: slipWidth - 4,
            height: slipHeight - 4,
            top: metrics.emptyFrontTop + 4,
            borderRadius: metrics.thumbRadius,
            backgroundColor: palette.paperSecondaryFill,
            borderColor: palette.paperBorder,
            opacity: slipOpacity,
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
            top: metrics.emptyFrontTop,
            borderRadius: metrics.thumbRadius,
            backgroundColor: palette.paperFill,
            borderColor: palette.paperBorder,
            opacity: slipOpacity,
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
  blurred,
}: {
  metrics: VariantMetrics;
  palette: PocketPalette;
  slipWidth: number;
  blurred: boolean;
}) {
  const slipHeight = metrics.emptyHeight;
  const slipOpacity = blurred ? BLURRED_SLIP_OPACITY : 1;
  return (
    <>
      <View
        style={[
          styles.slip,
          {
            width: slipWidth - 4,
            height: slipHeight - 4,
            top: metrics.emptyFrontTop + 5,
            borderRadius: metrics.thumbRadius,
            backgroundColor: palette.privacySlipFill,
            borderColor: palette.privacySlipBorder,
            opacity: slipOpacity,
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
            top: metrics.emptyFrontTop + 1,
            borderRadius: metrics.thumbRadius,
            backgroundColor: palette.privacySlipFill,
            borderColor: palette.privacySlipBorder,
            opacity: slipOpacity,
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
    overflow: "hidden",
  },
  peekClip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    overflow: "hidden",
    zIndex: 2,
  },
  peekLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  pocketUnderlay: {
    position: "absolute",
    left: 0,
    right: 0,
  },
  thumbWrap: {
    position: "absolute",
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
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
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
  pocketHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconBadge: {
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  lockGlyph: {
    opacity: 0.78,
    flexShrink: 0,
  },
  moreButton: {
    marginRight: -4,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  title: {
    flex: 1,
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
