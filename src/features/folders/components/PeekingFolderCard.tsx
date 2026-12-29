import { Image } from "expo-image";
import { memo, useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import { resolveFolderIconName } from "@/features/folders/folderIcons";
import type { Folder } from "@/features/folders/types";
import {
  formatFolderPocketMeta,
  resolveFolderPreviewPaths,
  type FolderPreviewEntry,
} from "@/features/folders/utils/folderPreviewMap";
import { AppText } from "@/shared/ui/AppText";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import {
  folderTone,
  hexToRgba,
  mixHex,
  pickFolderColorKey,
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
  tabHeight: number;
  backTop: number;
  tabWidthRatio: `${number}%`;
  pocketHeight: number;
  pocketTopRadius: number;
  thumbWidth: number;
  thumbHeight: number;
  thumbRadius: number;
  thumbBaseTop: number;
  badgeSize: number;
  badgeRadius: number;
  badgeIconSize: number;
  pocketPadX: number;
  pocketPadTop: number;
  pocketPadBottom: number;
  titleFontSize: number;
  titleLineHeight: number;
  metaFontSize: number;
  metaLineHeight: number;
  spreadX: number;
  sideDropY: number;
  pairSpreadX: number;
  singleSlipOffsetX: number;
  emptySpreadX: number;
  compactWidth: number;
};

const VARIANT_METRICS: Record<PeekingFolderVariant, VariantMetrics> = {
  grid: {
    totalHeight: 158,
    outerRadius: 22,
    tabHeight: 18,
    backTop: 10,
    tabWidthRatio: "40%",
    pocketHeight: 92,
    pocketTopRadius: 17,
    thumbWidth: 58,
    thumbHeight: 74,
    thumbRadius: 10,
    thumbBaseTop: 18,
    badgeSize: 28,
    badgeRadius: 9,
    badgeIconSize: 16,
    pocketPadX: 12,
    pocketPadTop: 11,
    pocketPadBottom: 11,
    titleFontSize: 14.5,
    titleLineHeight: 18,
    metaFontSize: 12,
    metaLineHeight: 16,
    spreadX: 33,
    sideDropY: 8,
    pairSpreadX: 20,
    singleSlipOffsetX: 20,
    emptySpreadX: 15,
    compactWidth: 154,
  },
  compact: {
    totalHeight: 132,
    outerRadius: 20,
    tabHeight: 16,
    backTop: 8,
    tabWidthRatio: "42%",
    pocketHeight: 76,
    pocketTopRadius: 15,
    thumbWidth: 48,
    thumbHeight: 62,
    thumbRadius: 9,
    thumbBaseTop: 14,
    badgeSize: 24,
    badgeRadius: 8,
    badgeIconSize: 14,
    pocketPadX: 11,
    pocketPadTop: 9,
    pocketPadBottom: 10,
    titleFontSize: 13.5,
    titleLineHeight: 17,
    metaFontSize: 11.5,
    metaLineHeight: 15,
    spreadX: 27,
    sideDropY: 7,
    pairSpreadX: 17,
    singleSlipOffsetX: 16,
    emptySpreadX: 13,
    compactWidth: 154,
  },
};

type PocketPalette = {
  backSleeve: string;
  frontPocket: string;
  frontRim: string;
  sleeveBorder: string;
  badgeBg: string;
  badgeInk: string;
  paperFill: string;
  paperSecondaryFill: string;
  paperBorder: string;
  paperLine: string;
  thumbBorder: string;
  thumbPlaceholder: string;
  privacySlipFill: string;
  privacySlipBorder: string;
  privacyLockColor: string;
};

/**
 * Tactile 3-layer M3 Expressive "peeking thumbnail folder pocket" card:
 *   1. Back folder sleeve + organic top-left tab (muted deeper tint)
 *   2. Up to 3 fanned cover thumbnails (or crafted paper slips / privacy slips)
 *   3. Raised front pocket with 1px top rim, folder icon badge, title & count
 */
function PeekingFolderCardComponent({
  folder,
  variant = "grid",
  previewEntry,
  onPress,
  onMore,
}: PeekingFolderCardProps) {
  const { theme, isDark, amoled, folderTonal } = useTheme();
  const metrics = VARIANT_METRICS[variant];
  const isAmoled = amoled && isDark;
  const colorKey = folder.colorKey ?? pickFolderColorKey(folder.id);

  const palette = useMemo<PocketPalette>(() => {
    const tone = folderTone(
      colorKey,
      theme.scheme,
      theme.colors.background,
      theme.colors.surfaceContainer
    );

    if (isDark) {
      const baseSurface = isAmoled ? "#111214" : theme.colors.surfaceContainer;
      const backSleeve = folderTonal
        ? mixHex(isAmoled ? "#0B0C0E" : baseSurface, tone.backFlap, isAmoled ? 0.28 : 0.34)
        : isAmoled
          ? "#141518"
          : mixHex(baseSurface, "#000000", 0.18);
      const frontPocket = folderTonal
        ? mixHex(isAmoled ? "#15161A" : baseSurface, tone.frontPocket, isAmoled ? 0.13 : 0.15)
        : isAmoled
          ? "#18191D"
          : mixHex(baseSurface, "#FFFFFF", 0.04);

      return {
        backSleeve,
        frontPocket,
        frontRim: isAmoled ? "rgba(255, 255, 255, 0.16)" : "rgba(255, 255, 255, 0.14)",
        sleeveBorder: isAmoled ? "rgba(255, 255, 255, 0.10)" : "rgba(255, 255, 255, 0.06)",
        badgeBg: mixHex(frontPocket, tone.frontPocket, folderTonal ? 0.36 : 0.26),
        badgeInk: tone.icon,
        paperFill: isAmoled ? "#232428" : mixHex(baseSurface, "#FFFFFF", 0.12),
        paperSecondaryFill: isAmoled ? "#1B1C20" : mixHex(baseSurface, "#FFFFFF", 0.08),
        paperBorder: "rgba(255, 255, 255, 0.14)",
        paperLine: "rgba(255, 255, 255, 0.14)",
        thumbBorder: "rgba(255, 255, 255, 0.18)",
        thumbPlaceholder: isAmoled ? "#1F2024" : mixHex(baseSurface, "#FFFFFF", 0.08),
        privacySlipFill: isAmoled ? "#1C1D22" : mixHex(baseSurface, "#FFFFFF", 0.09),
        privacySlipBorder: "rgba(255, 255, 255, 0.12)",
        privacyLockColor: "rgba(255, 255, 255, 0.56)",
      };
    }

    // Light mode (#FFFFFF canvas) — soft pastel-tinted sleeve & clean lifted pocket
    const backSleeve = folderTonal
      ? mixHex(theme.colors.surfaceContainer, tone.backFlap, 0.36)
      : mixHex(theme.colors.surfaceContainer, "#C9CCD3", 0.28);
    const frontPocket = folderTonal
      ? mixHex("#FFFFFF", tone.frontPocket, 0.24)
      : "#F8F8FA";

    return {
      backSleeve,
      frontPocket,
      frontRim: "rgba(255, 255, 255, 0.88)",
      sleeveBorder: folderTonal
        ? hexToRgba(tone.backFlap, 0.22)
        : "rgba(26, 22, 37, 0.07)",
      badgeBg: mixHex("#FFFFFF", tone.frontPocket, 0.52),
      badgeInk: tone.icon,
      paperFill: "#F5F2EA",
      paperSecondaryFill: "#EBE7DD",
      paperBorder: folderTonal
        ? mixHex(tone.backFlap, "#FFFFFF", 0.55)
        : "rgba(26, 22, 37, 0.10)",
      paperLine: "rgba(60, 52, 42, 0.13)",
      thumbBorder: "rgba(255, 255, 255, 0.90)",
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
    <ExpressivePressable
      accessibilityRole="button"
      accessibilityLabel={`${folder.name}. ${metaLabel}.`}
      accessibilityHint="Opens this folder"
      onPress={handlePress}
      onLongPress={handleLongPress}
      delayLongPress={350}
      rippleVariant="bounded"
      style={[
        styles.root,
        {
          width: variant === "compact" ? metrics.compactWidth : undefined,
          height: metrics.totalHeight,
          borderRadius: metrics.outerRadius,
        },
      ]}
    >
      {/* Layer 1: Back folder sleeve + organic top-left tab */}
      <View
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.tab,
          {
            width: metrics.tabWidthRatio,
            height: metrics.tabHeight + 8,
            borderTopLeftRadius: metrics.outerRadius,
            borderTopRightRadius: 12,
            backgroundColor: palette.backSleeve,
            borderTopWidth: 1,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: palette.sleeveBorder,
          },
        ]}
      />
      <View
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.backSleeve,
          {
            top: metrics.backTop,
            borderRadius: metrics.outerRadius,
            backgroundColor: palette.backSleeve,
            borderWidth: 1,
            borderColor: palette.sleeveBorder,
          },
        ]}
      />

      {/* Layer 2: Peeking thumbnails / paper slips / privacy slips */}
      <View
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.peekLayer,
          {
            height: metrics.totalHeight - metrics.pocketHeight + 28,
          },
        ]}
      >
        {folder.isPrivate ? (
          <PrivacySlips metrics={metrics} palette={palette} />
        ) : visibleUris.length === 0 ? (
          <EmptyPaperSlips metrics={metrics} palette={palette} />
        ) : visibleUris.length === 1 ? (
          <>
            <View
              style={[
                styles.slip,
                {
                  width: metrics.thumbWidth - 4,
                  height: metrics.thumbHeight - 4,
                  top: metrics.thumbBaseTop + 6,
                  borderRadius: metrics.thumbRadius,
                  backgroundColor: palette.paperSecondaryFill,
                  borderColor: palette.paperBorder,
                  transform: [
                    { translateX: metrics.singleSlipOffsetX },
                    { rotate: "6deg" },
                  ],
                  zIndex: 1,
                },
              ]}
            />
            <PeekingThumbnail
              uri={visibleUris[0]}
              width={metrics.thumbWidth + 6}
              height={metrics.thumbHeight + 2}
              top={metrics.thumbBaseTop}
              radius={metrics.thumbRadius}
              translateX={-3}
              rotateDeg={-2}
              zIndex={2}
              borderColor={palette.thumbBorder}
              placeholderColor={palette.thumbPlaceholder}
              isDark={isDark}
              onError={handleImageError}
            />
          </>
        ) : visibleUris.length === 2 ? (
          <>
            <PeekingThumbnail
              uri={visibleUris[1]}
              width={metrics.thumbWidth}
              height={metrics.thumbHeight}
              top={metrics.thumbBaseTop + 4}
              radius={metrics.thumbRadius}
              translateX={metrics.pairSpreadX}
              rotateDeg={5}
              zIndex={1}
              borderColor={palette.thumbBorder}
              placeholderColor={palette.thumbPlaceholder}
              isDark={isDark}
              onError={handleImageError}
            />
            <PeekingThumbnail
              uri={visibleUris[0]}
              width={metrics.thumbWidth}
              height={metrics.thumbHeight}
              top={metrics.thumbBaseTop + 2}
              radius={metrics.thumbRadius}
              translateX={-metrics.pairSpreadX}
              rotateDeg={-5}
              zIndex={2}
              borderColor={palette.thumbBorder}
              placeholderColor={palette.thumbPlaceholder}
              isDark={isDark}
              onError={handleImageError}
            />
          </>
        ) : (
          <>
            <PeekingThumbnail
              uri={visibleUris[1]}
              width={metrics.thumbWidth - 2}
              height={metrics.thumbHeight - 2}
              top={metrics.thumbBaseTop + metrics.sideDropY}
              radius={metrics.thumbRadius}
              translateX={-metrics.spreadX}
              rotateDeg={-7}
              zIndex={1}
              borderColor={palette.thumbBorder}
              placeholderColor={palette.thumbPlaceholder}
              isDark={isDark}
              onError={handleImageError}
            />
            <PeekingThumbnail
              uri={visibleUris[2]}
              width={metrics.thumbWidth - 2}
              height={metrics.thumbHeight - 2}
              top={metrics.thumbBaseTop + metrics.sideDropY}
              radius={metrics.thumbRadius}
              translateX={metrics.spreadX}
              rotateDeg={7}
              zIndex={2}
              borderColor={palette.thumbBorder}
              placeholderColor={palette.thumbPlaceholder}
              isDark={isDark}
              onError={handleImageError}
            />
            <PeekingThumbnail
              uri={visibleUris[0]}
              width={metrics.thumbWidth + 2}
              height={metrics.thumbHeight + 2}
              top={metrics.thumbBaseTop}
              radius={metrics.thumbRadius}
              translateX={0}
              rotateDeg={0}
              zIndex={3}
              borderColor={palette.thumbBorder}
              placeholderColor={palette.thumbPlaceholder}
              isDark={isDark}
              onError={handleImageError}
            />
          </>
        )}
      </View>

      {/* Layer 3: Raised front pocket */}
      <View
        style={[
          styles.frontPocket,
          {
            height: metrics.pocketHeight,
            borderTopLeftRadius: metrics.pocketTopRadius,
            borderTopRightRadius: metrics.pocketTopRadius,
            borderBottomLeftRadius: metrics.outerRadius,
            borderBottomRightRadius: metrics.outerRadius,
            backgroundColor: palette.frontPocket,
            borderWidth: 1,
            borderColor: palette.sleeveBorder,
            borderTopWidth: 0,
            paddingHorizontal: metrics.pocketPadX,
            paddingTop: metrics.pocketPadTop,
            paddingBottom: metrics.pocketPadBottom,
            shadowColor: "#000000",
            shadowOpacity: isDark ? 0.28 : 0.08,
            shadowRadius: 4,
            shadowOffset: { width: 0, height: -2 },
          },
        ]}
      >
        {/* Subtle 1px top-edge rim highlight */}
        <View
          pointerEvents="none"
          style={[
            styles.pocketRim,
            {
              backgroundColor: palette.frontRim,
              borderTopLeftRadius: metrics.pocketTopRadius,
              borderTopRightRadius: metrics.pocketTopRadius,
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
              hitSlop={8}
              rippleVariant="borderless"
              rippleRadius={18}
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

        <View style={styles.copy}>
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
    </ExpressivePressable>
  );
}

const PeekingThumbnail = memo(function PeekingThumbnail({
  uri,
  width,
  height,
  top,
  radius,
  translateX,
  rotateDeg,
  zIndex,
  borderColor,
  placeholderColor,
  isDark,
  onError,
}: {
  uri: string;
  width: number;
  height: number;
  top: number;
  radius: number;
  translateX: number;
  rotateDeg: number;
  zIndex: number;
  borderColor: string;
  placeholderColor: string;
  isDark: boolean;
  onError: (uri: string) => void;
}) {
  return (
    <View
      style={[
        styles.thumbWrap,
        {
          width,
          height,
          top,
          borderRadius: radius,
          borderColor,
          backgroundColor: placeholderColor,
          zIndex,
          shadowColor: "#000000",
          shadowOpacity: isDark ? 0.34 : 0.14,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
          elevation: isDark ? 0 : 2,
          transform: [{ translateX }, { rotate: `${rotateDeg}deg` }],
        },
      ]}
    >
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
});

const EmptyPaperSlips = memo(function EmptyPaperSlips({
  metrics,
  palette,
}: {
  metrics: VariantMetrics;
  palette: PocketPalette;
}) {
  const slipWidth = metrics.thumbWidth + 2;
  const slipHeight = metrics.thumbHeight - 2;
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
        <View style={[styles.paperLine, { width: "58%", backgroundColor: palette.paperLine }]} />
        <View style={[styles.paperLine, { width: "76%", backgroundColor: palette.paperLine }]} />
        <View style={[styles.paperLine, { width: "44%", backgroundColor: palette.paperLine }]} />
      </View>
    </>
  );
});

const PrivacySlips = memo(function PrivacySlips({
  metrics,
  palette,
}: {
  metrics: VariantMetrics;
  palette: PocketPalette;
}) {
  const slipWidth = metrics.thumbWidth;
  const slipHeight = metrics.thumbHeight - 4;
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
  tab: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  backSleeve: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  peekLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  thumbWrap: {
    position: "absolute",
    borderWidth: 1,
    overflow: "hidden",
    backgroundColor: "rgba(128, 128, 128, 0.14)",
  },
  thumbImage: {
    width: "100%",
    height: "100%",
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
  frontPocket: {
    width: "100%",
    justifyContent: "space-between",
    overflow: "hidden",
    zIndex: 10,
  },
  pocketRim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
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
    width: 28,
    height: 28,
    marginRight: -4,
    marginTop: -2,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: {
    gap: 1,
  },
  title: {
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  meta: {
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
});
