import { useCallback, useEffect, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { usePrivateSpaceSession } from "@/core/security/privateSpaceSession";
import { usePrivateScreenCapture } from "@/core/security/usePrivateScreenCapture";

import { BookmarkActionsDialog } from "@/features/bookmarks/components/BookmarkActionsDialog";
import { useBookmarkDetails } from "@/features/bookmarks/hooks/useBookmarkDetails";
import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";
import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { navigateBack } from "@/shared/navigation/navigateBack";
import { haptics } from "@/shared/utils/haptics";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { IconButton } from "@/shared/ui/IconButton";
import { LoadingState } from "@/shared/ui/LoadingState";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { Screen } from "@/shared/ui/Screen";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/features/bookmarks/BookmarkDetailsScreen.styles";
import { useTheme } from "@/theme";

const COPY_TIMING = { duration: 120, easing: Easing.out(Easing.cubic) };
const COPY_HOLD_MS = 1200;

type BookmarkDetailsScreenProps = {
  bookmarkId: string;
};

export function BookmarkDetailsScreen({
  bookmarkId,
}: BookmarkDetailsScreenProps) {
  const { theme, isDark, amoled } = useTheme();
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const { bookmark, isPrivate, status, errorMessage, reload } =
    useBookmarkDetails(bookmarkId);
  const audioInset = useReaderAudioInset();
  const [actionsVisible, setActionsVisible] = useState(false);
  const [titleExpanded, setTitleExpanded] = useState(false);
  const [titleOverflows, setTitleOverflows] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [descriptionOverflows, setDescriptionOverflows] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedProgress = useSharedValue(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isUnlocked } = usePrivateSpaceSession();

  const clearCopyTimer = useCallback(() => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearCopyTimer, [clearCopyTimer]);

  useEffect(() => {
    setTitleExpanded(false);
    setTitleOverflows(false);
    setDescriptionExpanded(false);
    setDescriptionOverflows(false);
    setCopied(false);
    cancelAnimation(copiedProgress);
    copiedProgress.value = 0;
    clearCopyTimer();
  }, [bookmark?.id, clearCopyTimer, copiedProgress]);

  useEffect(() => {
    if (isPrivate && !isUnlocked) {
      navigateBack(router);
    }
  }, [isPrivate, isUnlocked, router]);

  const privateLocked = isPrivate && !isUnlocked;
  const capture = usePrivateScreenCapture(isPrivate || privateLocked);
  const captureBlocked = isPrivate && !capture.isReady;
  const previewUri = bookmark?.previewImagePath
    ? resolvePreviewImageUri(bookmark.previewImagePath)
    : null;
  const titleLength = bookmark?.title.length ?? 0;
  const isLongTitle = titleLength > 90;
  const canToggleTitle = titleOverflows || titleLength > 110;
  const description = bookmark?.description?.trim() ?? "";
  const showAbout =
    Boolean(bookmark && description) &&
    !isDescriptionRedundant(bookmark?.title ?? "", description);
  const canToggleDescription =
    descriptionOverflows || description.length > 160;
  const showSourceRow =
    Boolean(bookmark?.sourceName) &&
    normalizeDomainLabel(bookmark?.sourceName ?? "") !==
      normalizeDomainLabel(bookmark?.domain ?? "Unknown");

  return (
    <Screen>
      <TopAppBar
        title="Saved link"
        icon="link-variant"
        onBack={() => navigateBack(router)}
        actions={
          bookmark && !privateLocked ? (
            <IconButton
              icon="dots-vertical"
              label="Link actions"
              onPress={() => setActionsVisible(true)}
            />
          ) : undefined
        }
      />

      {captureBlocked && capture.status === "failed" ? (
        <ErrorState
          message="Could not protect this private link from screenshots or screen recording."
          onRetry={capture.retry}
        />
      ) : privateLocked ? (
        <LoadingState message="Locking private content…" />
      ) : captureBlocked ? (
        <LoadingState message="Securing saved link…" />
      ) : status === "loading" ? (
        <LoadingState message="Opening saved link…" />
      ) : status === "not_found" ? (
        <ErrorState message="This saved link may have been deleted." />
      ) : status === "error" || !bookmark ? (
        <ErrorState
          message={errorMessage ?? "Could not open this saved link."}
          onRetry={() => {
            void reload();
          }}
        />
      ) : (
        <>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: audioInset + 24 },
            ]}
          >
            {previewUri ? (
              <Image
                source={{ uri: previewUri }}
                style={styles.preview}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={bookmark.id}
              />
            ) : (
              <View
                style={[
                  styles.fallbackBanner,
                  { backgroundColor: theme.colors.primaryContainer },
                ]}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
              >
                <MaterialCommunityIcons
                  name="link-variant"
                  size={32}
                  color={theme.colors.primary}
                />
              </View>
            )}

            <View style={styles.titleBlock}>
              <View style={styles.titleRow}>
                <AppText
                  variant="headlineSmall"
                  numberOfLines={titleExpanded ? undefined : 3}
                  onTextLayout={(event) => {
                    if (!titleExpanded && event.nativeEvent.lines.length > 3) {
                      setTitleOverflows(true);
                    }
                  }}
                  style={[
                    styles.title,
                    isLongTitle ? styles.longTitle : null,
                  ]}
                >
                  {bookmark.title}
                </AppText>
                <AnimatedFavoriteHeart
                  isFavorite={bookmark.isFavorite}
                  color={theme.colors.primary}
                  reduceMotion={reduceMotion}
                />
              </View>

              {canToggleTitle ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    titleExpanded ? "Show less of title" : "Show more of title"
                  }
                  hitSlop={8}
                  onPress={() => setTitleExpanded((expanded) => !expanded)}
                  style={styles.titleToggle}
                >
                  <AppText
                    variant="labelLarge"
                    color={theme.colors.primary}
                    style={styles.titleToggleText}
                  >
                    {titleExpanded ? "Show less" : "Show more"}
                  </AppText>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.meta}>
              <MaterialCommunityIcons
                name={bookmark.folderName ? "folder-outline" : "inbox-outline"}
                size={16}
                color={theme.colors.onSurfaceVariant}
              />
              <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
                {[bookmark.domain, bookmark.folderName]
                  .filter(Boolean)
                  .join(" · ")}
              </AppText>
            </View>

            {showAbout ? (
              <View style={styles.section}>
                <AppText variant="eyebrow" color={theme.colors.primary}>
                  About
                </AppText>
                <AppText
                  variant="bodyMedium"
                  numberOfLines={descriptionExpanded ? undefined : 3}
                  onTextLayout={(event) => {
                    if (
                      !descriptionExpanded &&
                      event.nativeEvent.lines.length > 3
                    ) {
                      setDescriptionOverflows(true);
                    }
                  }}
                >
                  {description}
                </AppText>
                {canToggleDescription ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      descriptionExpanded
                        ? "Show less of description"
                        : "Show more of description"
                    }
                    hitSlop={8}
                    onPress={() =>
                      setDescriptionExpanded((expanded) => !expanded)
                    }
                    style={styles.titleToggle}
                  >
                    <AppText
                      variant="labelLarge"
                      color={theme.colors.primary}
                      style={styles.titleToggleText}
                    >
                      {descriptionExpanded ? "Show less" : "Show more"}
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {bookmark.note ? (
              <View style={styles.section}>
                <AppText variant="eyebrow" color={theme.colors.primary}>
                  Your note
                </AppText>
                <View
                  style={[
                    styles.noteCard,
                    {
                      backgroundColor: theme.colors.surfaceContainerLowest,
                      borderColor: theme.colors.outlineVariant,
                    },
                  ]}
                >
                  <AppText variant="bodyMedium">{bookmark.note}</AppText>
                </View>
              </View>
            ) : null}

            <View style={styles.actions}>
              <View style={styles.actionItem}>
                <Button
                  label="Open"
                  onPress={() => {
                    void openBookmarkDestination(bookmark, router);
                  }}
                />
              </View>
              <View style={styles.actionItem}>
                <CopyLinkButton
                  copied={copied}
                  copiedProgress={copiedProgress}
                  baseBg={theme.colors.primaryContainer}
                  baseFg={theme.colors.onPrimaryContainer}
                  copiedBg={
                    amoled && isDark
                      ? "#182820"
                      : isDark
                        ? "#243A2F"
                        : "#DDF2E5"
                  }
                  copiedFg={
                    amoled && isDark
                      ? "#A4E2BD"
                      : isDark
                        ? "#A3DFBC"
                        : "#1F6B43"
                  }
                  onPress={() => {
                    void Clipboard.setStringAsync(bookmark.originalUrl).then(() => {
                      haptics.success();
                      setCopied(true);
                      clearCopyTimer();
                      cancelAnimation(copiedProgress);
                      copiedProgress.value = reduceMotion
                        ? 1
                        : withTiming(1, COPY_TIMING);
                      copyTimerRef.current = setTimeout(() => {
                        copyTimerRef.current = null;
                        if (reduceMotion) {
                          copiedProgress.value = 0;
                          setCopied(false);
                        } else {
                          copiedProgress.value = withTiming(
                            0,
                            COPY_TIMING,
                            (finished) => {
                              if (finished) {
                                runOnJS(setCopied)(false);
                              }
                            }
                          );
                        }
                      }, COPY_HOLD_MS);
                    });
                  }}
                />
              </View>
            </View>

            <View
              style={[
                styles.metaGroup,
                { borderColor: theme.colors.outlineVariant },
              ]}
            >
              <MetaRow
                label="Domain"
                value={bookmark.domain ?? "Unknown"}
              />
              <MetaRow
                label="Folder"
                value={bookmark.folderName ?? "Uncategorized"}
              />
              {showSourceRow && bookmark.sourceName ? (
                <MetaRow label="Source" value={bookmark.sourceName} />
              ) : null}
              <MetaRow label="Saved" value={formatDate(bookmark.createdAt)} />
            </View>
          </ScrollView>

          <BookmarkActionsDialog
            bookmark={bookmark}
            visible={actionsVisible}
            showDetails={false}
            onClose={() => setActionsVisible(false)}
            onChanged={() => {
              void reload();
            }}
          />
        </>
      )}
    </Screen>
  );
}

function AnimatedFavoriteHeart({
  isFavorite,
  color,
  reduceMotion,
}: {
  isFavorite: boolean;
  color: string;
  reduceMotion: boolean;
}) {
  const scale = useSharedValue(isFavorite ? 1 : 0);
  const opacity = useSharedValue(isFavorite ? 1 : 0);
  const prevRef = useRef(isFavorite);

  useEffect(() => {
    const wasFavorite = prevRef.current;
    prevRef.current = isFavorite;

    if (wasFavorite === isFavorite) {
      return;
    }

    if (reduceMotion) {
      scale.value = isFavorite ? 1 : 0;
      opacity.value = isFavorite ? 1 : 0;
      return;
    }

    if (isFavorite) {
      cancelAnimation(opacity);
      cancelAnimation(scale);
      opacity.value = withTiming(1, {
        duration: 85,
        easing: Easing.out(Easing.quad),
      });
      scale.value = withSequence(
        withTiming(1.18, { duration: 85, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 110, easing: Easing.out(Easing.cubic) })
      );
    } else {
      cancelAnimation(opacity);
      cancelAnimation(scale);
      opacity.value = withTiming(0, {
        duration: 110,
        easing: Easing.out(Easing.cubic),
      });
      scale.value = withTiming(0.72, {
        duration: 110,
        easing: Easing.out(Easing.cubic),
      });
    }
  }, [isFavorite, opacity, reduceMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!isFavorite) {
    return null;
  }

  return (
    <Animated.View style={animStyle}>
      <MaterialCommunityIcons name="heart" size={22} color={color} />
    </Animated.View>
  );
}

function CopyLinkButton({
  copied,
  copiedProgress,
  baseBg,
  baseFg,
  copiedBg,
  copiedFg,
  onPress,
}: {
  copied: boolean;
  copiedProgress: SharedValue<number>;
  baseBg: string;
  baseFg: string;
  copiedBg: string;
  copiedFg: string;
  onPress: () => void;
}) {
  const buttonStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(copiedProgress.value, [0, 1], [baseBg, copiedBg]),
  }));

  const copyIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(copiedProgress.value, [0, 1], [1, 0], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(
          copiedProgress.value,
          [0, 1],
          [1, 0.78],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const checkIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(copiedProgress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(
          copiedProgress.value,
          [0, 1],
          [0.78, 1],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const copyLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(copiedProgress.value, [0, 1], [1, 0], Extrapolation.CLAMP),
  }));

  const copiedLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(copiedProgress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <Animated.View
      style={[
        copyButtonStyles.button,
        { paddingHorizontal: 0, overflow: "hidden" },
        buttonStyle,
      ]}
    >
      <ExpressivePressable
        accessibilityRole="button"
        accessibilityLabel={copied ? "Link copied" : "Copy link"}
        onPress={onPress}
        onContainerColor={copied ? copiedFg : baseFg}
        rippleVariant="circular"
        style={copyButtonStyles.touch}
      >
        <View style={copyButtonStyles.iconSlot}>
          <Animated.View style={[copyButtonStyles.iconLayer, copyIconStyle]}>
            <MaterialCommunityIcons name="content-copy" size={18} color={baseFg} />
          </Animated.View>
          <Animated.View style={[copyButtonStyles.iconLayer, checkIconStyle]}>
            <MaterialCommunityIcons name="check" size={18} color={copiedFg} />
          </Animated.View>
        </View>
        <View style={copyButtonStyles.labelSlot}>
          <Animated.View style={copyLabelStyle}>
            <AppText
              variant="labelLarge"
              color={baseFg}
              numberOfLines={1}
              style={{ fontWeight: "600", letterSpacing: -0.2 }}
            >
              Copy link
            </AppText>
          </Animated.View>
          <Animated.View style={[copyButtonStyles.labelLayer, copiedLabelStyle]}>
            <AppText
              variant="labelLarge"
              color={copiedFg}
              numberOfLines={1}
              style={{ fontWeight: "600", letterSpacing: -0.2 }}
            >
              Copied
            </AppText>
          </Animated.View>
        </View>
      </ExpressivePressable>
    </Animated.View>
  );
}

const copyButtonStyles = StyleSheet.create({
  button: {
    width: "100%",
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.06)",
  },
  touch: {
    flex: 1,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  iconSlot: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  iconLayer: {
    position: "absolute",
  },
  labelSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
  labelLayer: {
    position: "absolute",
  },
});

function MetaRow({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();

  return (
    <View style={styles.metaRow}>
      <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
        {label}
      </AppText>
      <AppText variant="bodySmall" style={styles.metaValue} numberOfLines={1}>
        {value}
      </AppText>
    </View>
  );
}

function normalizeDomainLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

function normalizeComparableText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/(?:\.\.\.|…)+$/g, "")
    .replace(/[\s,.;:!?-]+$/g, "")
    .trim();
}

function stripAuthorPrefix(value: string): string {
  return value.replace(/^[^:]{1,60}:\s+/, "").trim();
}

function isDescriptionRedundant(title: string, description: string): boolean {
  const normDesc = normalizeComparableText(description);
  if (!normDesc) {
    return true;
  }

  const normTitle = normalizeComparableText(title);
  if (!normTitle) {
    return false;
  }

  const strippedTitle = normalizeComparableText(stripAuthorPrefix(title));
  const titleCandidates =
    strippedTitle && strippedTitle !== normTitle
      ? [normTitle, strippedTitle]
      : [normTitle];

  for (const candidate of titleCandidates) {
    if (normDesc === candidate) {
      return true;
    }
    if (normDesc.length >= 20 && candidate.startsWith(normDesc)) {
      return true;
    }
    if (
      candidate.length >= 20 &&
      normDesc.startsWith(candidate) &&
      normDesc.length <= candidate.length + 40
    ) {
      return true;
    }
    if (
      candidate.length >= 24 &&
      normDesc.includes(candidate) &&
      normDesc.length <= candidate.length * 1.4
    ) {
      return true;
    }
  }

  return false;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
