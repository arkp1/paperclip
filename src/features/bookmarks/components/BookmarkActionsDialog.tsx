import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from "react-native";
import type { TextFieldRef } from "@expo/ui/jetpack-compose";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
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
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { appSnackbar } from "@/shared/ui/appSnackbar";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";

import {
  moveBookmark,
  setBookmarkFavorite,
  updateBookmarkContent,
} from "@/features/bookmarks/data/bookmarkRepository";
import {
  deleteBookmarkWithAssets,
  refreshBookmarkPreview,
} from "@/features/bookmarks/services/previewService";
import type { Bookmark, BookmarkView } from "@/features/bookmarks/types";
import {
  openBookmarkInBrowser,
  openBookmarkInReader,
} from "@/features/bookmarks/utils/openBookmarkDestination";
import { getBookmarkPrivacy } from "@/core/database/privateVaultRepository";
import { isReadableArticleUrl } from "@/features/reader/utils/isReadableArticleUrl";
import { classifyLink } from "@/shared/utils/linkClassifier";
import { haptics } from "@/shared/utils/haptics";
import { getAllFolders } from "@/features/folders/data/folderRepository";
import { FolderPickerContent } from "@/features/folders/components/FolderPickerDialog";
import type { Folder } from "@/features/folders/types";
import { useKeyboardInset } from "@/shared/hooks/useKeyboardInset";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { ActionRow } from "@/shared/ui/ActionRow";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { TextField } from "@/shared/ui/TextField";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { styles } from "@/styles/features/bookmarks/BookmarkActionsDialog.styles";
import { getSegmentedItemRadius, motion, spacing, springs, useTheme } from "@/theme";

type Mode = "actions" | "edit" | "move" | "delete";

type DeleteTarget = {
  id: string;
  title: string;
};

const EXIT_EASE = Easing.out(Easing.cubic);
const ENTER_EASE = Easing.out(Easing.quad);
const COPY_TIMING = { duration: 120, easing: Easing.out(Easing.cubic) };
const COPY_HOLD_MS = 1200;

function getHeaderDomain(bookmark: Bookmark | BookmarkView): string {
  const domain = bookmark.domain?.trim();
  if (domain) {
    return domain;
  }
  try {
    return new URL(bookmark.originalUrl).hostname.replace(/^www\./, "");
  } catch {
    return bookmark.originalUrl;
  }
}

type QuickActionTileProps = {
  icon: IconName;
  label: string;
  backgroundColor: string;
  borderColor: string;
  contentColor: string;
  onPress: () => void;
  active?: boolean;
  popTrigger?: number;
  reduceMotion?: boolean;
};

function QuickActionTile({
  icon,
  label,
  backgroundColor,
  borderColor,
  contentColor,
  onPress,
  popTrigger = 0,
  reduceMotion = false,
}: QuickActionTileProps) {
  const iconScale = useSharedValue(1);
  const prevTriggerRef = useRef(popTrigger);

  useEffect(() => {
    if (popTrigger === prevTriggerRef.current) {
      return;
    }
    prevTriggerRef.current = popTrigger;
    if (reduceMotion) {
      iconScale.value = 1;
      return;
    }
    cancelAnimation(iconScale);
    iconScale.value = withSequence(
      withTiming(1.18, { duration: 85, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: 110, easing: Easing.out(Easing.cubic) })
    );
  }, [iconScale, popTrigger, reduceMotion]);

  const iconAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.value }],
  }));

  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      scaleTo={0.94}
      style={[
        styles.quickTile,
        {
          backgroundColor,
          borderColor,
        },
      ]}
    >
      <Animated.View style={iconAnimStyle}>
        <MaterialCommunityIcons name={icon} size={22} color={contentColor} />
      </Animated.View>
      <AppText variant="labelLarge" color={contentColor} numberOfLines={1}>
        {label}
      </AppText>
    </ScalePressable>
  );
}

type CopyActionTileProps = {
  copied: boolean;
  copiedProgress: SharedValue<number>;
  baseBg: string;
  baseBorder: string;
  baseFg: string;
  copiedBg: string;
  copiedFg: string;
  onPress: () => void;
};

function CopyActionTile({
  copied,
  copiedProgress,
  baseBg,
  baseBorder,
  baseFg,
  copiedBg,
  copiedFg,
  onPress,
}: CopyActionTileProps) {
  const tileStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(copiedProgress.value, [0, 1], [baseBg, copiedBg]),
    borderColor: interpolateColor(
      copiedProgress.value,
      [0, 1],
      [baseBorder, "transparent"]
    ),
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
        styles.quickTile,
        {
          paddingVertical: 0,
          paddingHorizontal: 0,
          overflow: "hidden",
        },
        tileStyle,
      ]}
    >
      <ScalePressable
        accessibilityRole="button"
        accessibilityLabel={copied ? "Link copied" : "Copy link"}
        onPress={onPress}
        scaleTo={0.94}
        style={{
          flex: 1,
          alignSelf: "stretch",
          borderRadius: 18,
          alignItems: "center",
          justifyContent: "center",
          paddingVertical: spacing[3],
          paddingHorizontal: spacing[2],
          gap: spacing[1],
        }}
      >
        <View
          style={{
            width: 22,
            height: 22,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Animated.View style={[{ position: "absolute" }, copyIconStyle]}>
            <MaterialCommunityIcons name="content-copy" size={22} color={baseFg} />
          </Animated.View>
          <Animated.View style={[{ position: "absolute" }, checkIconStyle]}>
            <MaterialCommunityIcons name="check" size={22} color={copiedFg} />
          </Animated.View>
        </View>
        <View style={{ alignItems: "center", justifyContent: "center" }}>
          <Animated.View style={copyLabelStyle}>
            <AppText variant="labelLarge" color={baseFg} numberOfLines={1}>
              Copy
            </AppText>
          </Animated.View>
          <Animated.View style={[{ position: "absolute" }, copiedLabelStyle]}>
            <AppText variant="labelLarge" color={copiedFg} numberOfLines={1}>
              Copied
            </AppText>
          </Animated.View>
        </View>
      </ScalePressable>
    </Animated.View>
  );
}

type BookmarkActionsDialogProps = {
  bookmark: Bookmark | BookmarkView | null;
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
  showDetails?: boolean;
  isPrivate?: boolean;
};

export function BookmarkActionsDialog({
  bookmark,
  visible,
  onClose,
  onChanged,
  showDetails = true,
  isPrivate,
}: BookmarkActionsDialogProps) {
  const router = useRouter();
  const { theme, isDark, amoled } = useTheme();
  const insets = useSafeAreaInsets();
  const height = Dimensions.get("screen").height;
  const reduceMotion = useReducedMotion();
  const sheetTravel = Math.max(520, height * 0.8);

  const offset = useSharedValue(sheetTravel);
  const backdropProgress = useSharedValue(0);
  const sheetOpacity = useSharedValue(1);
  const modeProgress = useSharedValue(1);
  const dragStart = useSharedValue(0);

  const [mounted, setMounted] = useState(visible);
  const visibleRef = useRef(visible);
  const mountedRef = useRef(mounted);
  const visibleShared = useSharedValue(visible);
  const closeTokenShared = useSharedValue(0);
  const closeTokenRef = useRef(0);
  const enterStartedRef = useRef(false);
  const enterFrameRef = useRef<number | null>(null);
  const enterFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleInputRef = useRef<TextFieldRef>(null);
  const noteInputRef = useRef<TextFieldRef>(null);

  const {
    keyboardOpen,
    keyboardInset,
    containerHeight,
    onContainerLayout,
  } = useKeyboardInset();
  const hostHeight = containerHeight > 0 ? containerHeight : height;
  const maxSheetHeight = Math.max(320, hostHeight - insets.top - 16);
  const bottomPadding =
    keyboardInset +
    (keyboardOpen
      ? spacing[2]
      : Math.max(insets.bottom + spacing[2], spacing[4]));

  const [mode, setMode] = useState<Mode>("actions");
  const modeRef = useRef<Mode>(mode);
  const prevModeRef = useRef<Mode>(mode);
  modeRef.current = mode;
  visibleRef.current = visible;
  mountedRef.current = mounted;

  const cancelFocusTimer = useCallback(() => {
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
  }, []);

  const clearMotionTimers = useCallback(() => {
    if (enterFrameRef.current !== null) {
      cancelAnimationFrame(enterFrameRef.current);
      enterFrameRef.current = null;
    }
    if (enterFallbackRef.current) {
      clearTimeout(enterFallbackRef.current);
      enterFallbackRef.current = null;
    }
    if (closeFallbackRef.current) {
      clearTimeout(closeFallbackRef.current);
      closeFallbackRef.current = null;
    }
  }, []);

  const exitEditMode = useCallback(() => {
    cancelFocusTimer();
    dismissKeyboard(titleInputRef.current, noteInputRef.current);
    setError(null);
    setMode("actions");
  }, [cancelFocusTimer]);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editNote, setEditNote] = useState("");
  const [folders, setFolders] = useState<Folder[]>([]);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copiedProgress = useSharedValue(0);
  const [favoriteOverride, setFavoriteOverride] = useState<boolean | null>(null);
  const confirmedFavoriteRef = useRef<boolean>(bookmark?.isFavorite ?? false);
  const favoriteReqIdRef = useRef(0);
  const prevBookmarkIdRef = useRef<string | null>(bookmark?.id ?? null);
  const [favoritePopTick, setFavoritePopTick] = useState(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Keep the last bookmark while the sheet animates out.
  const [displayedBookmark, setDisplayedBookmark] = useState(bookmark);
  // Conservative default: hide "Open in Browser" until confirmed public.
  const [resolvedIsPrivate, setResolvedIsPrivate] = useState<boolean>(
    isPrivate ?? true
  );

  useEffect(() => {
    if (!visible || !bookmark) {
      return;
    }
    if (typeof isPrivate === "boolean") {
      setResolvedIsPrivate(isPrivate);
      return;
    }
    let cancelled = false;
    setResolvedIsPrivate(true);
    void getBookmarkPrivacy(bookmark.id)
      .then((privacy) => {
        if (!cancelled) {
          setResolvedIsPrivate(privacy !== "public");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedIsPrivate(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [bookmark, isPrivate, visible]);

  const clearCopyTimer = useCallback(() => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (bookmark) {
      setDisplayedBookmark(bookmark);
      if (prevBookmarkIdRef.current !== bookmark.id) {
        prevBookmarkIdRef.current = bookmark.id;
        confirmedFavoriteRef.current = bookmark.isFavorite;
        favoriteReqIdRef.current += 1;
        setFavoriteOverride(null);
      }
    }
  }, [bookmark]);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  // Subtle crossfade + lift when switching between actions/edit/move/delete views.
  useEffect(() => {
    if (prevModeRef.current === mode) {
      return;
    }
    prevModeRef.current = mode;
    if (reduceMotion) {
      modeProgress.value = 0;
      modeProgress.value = withTiming(1, {
        duration: motion.reduceMotionFade,
        easing: ENTER_EASE,
      });
      return;
    }
    modeProgress.value = 0;
    modeProgress.value = withTiming(1, {
      duration: 170,
      easing: EXIT_EASE,
    });
  }, [mode, modeProgress, reduceMotion]);

  const startEnterAnimation = useCallback(() => {
    if (!visibleRef.current || enterStartedRef.current) {
      return;
    }
    enterStartedRef.current = true;
    if (enterFrameRef.current !== null) {
      cancelAnimationFrame(enterFrameRef.current);
      enterFrameRef.current = null;
    }
    if (enterFallbackRef.current) {
      clearTimeout(enterFallbackRef.current);
      enterFallbackRef.current = null;
    }

    if (reduceMotion) {
      offset.value = 0;
      backdropProgress.value = withTiming(1, {
        duration: motion.reduceMotionFade,
        easing: ENTER_EASE,
      });
      sheetOpacity.value = withTiming(1, {
        duration: motion.reduceMotionFade,
        easing: ENTER_EASE,
      });
      return;
    }

    sheetOpacity.value = 1;
    backdropProgress.value = withTiming(1, {
      duration: motion.dialogScrimIn,
      easing: ENTER_EASE,
    });
    offset.value = withSpring(0, springs.sheetEnter);
  }, [backdropProgress, offset, reduceMotion, sheetOpacity]);

  const handleModalShow = useCallback(() => {
    if (!visibleRef.current) {
      return;
    }
    // Wait one frame after Android attaches the Modal window so frame 0 paints
    // at the closed position before the enter spring begins.
    enterFrameRef.current = requestAnimationFrame(() => {
      enterFrameRef.current = null;
      startEnterAnimation();
    });
  }, [startEnterAnimation]);

  const finishClose = useCallback(
    (token: number) => {
      if (visibleRef.current || closeTokenRef.current !== token) {
        return;
      }
      if (closeFallbackRef.current) {
        clearTimeout(closeFallbackRef.current);
        closeFallbackRef.current = null;
      }
      if (mountedRef.current) {
        mountedRef.current = false;
        setMounted(false);
        // Reset internal mode and transient state only after the exit animation unmounts.
        setMode("actions");
        setDeleteTarget(null);
        setError(null);
        setCopied(false);
        cancelAnimation(copiedProgress);
        copiedProgress.value = 0;
        setFavoriteOverride(null);
        setDisplayedBookmark(null);
      }
    },
    [copiedProgress]
  );

  useEffect(() => {
    if (visible) {
      clearMotionTimers();
      closeTokenRef.current += 1;
      closeTokenShared.value = closeTokenRef.current;
      visibleShared.value = true;
      enterStartedRef.current = false;
      cancelFocusTimer();
      dismissKeyboard();

      // Cancel any in-flight exit animation so it cannot race this open cycle.
      cancelAnimation(offset);
      cancelAnimation(backdropProgress);
      cancelAnimation(sheetOpacity);

      // Initialize in the closed state BEFORE mounting the Modal window.
      offset.value = reduceMotion ? 0 : sheetTravel;
      sheetOpacity.value = reduceMotion ? 0 : 1;
      backdropProgress.value = 0;
      modeProgress.value = 1;

      mountedRef.current = true;
      setMounted(true);
      setMode("actions");
      setDeleteTarget(null);
      setError(null);

      enterFallbackRef.current = setTimeout(() => {
        enterFallbackRef.current = null;
        startEnterAnimation();
      }, 64);
      return;
    }

    clearMotionTimers();
    enterStartedRef.current = false;
    visibleShared.value = false;
    cancelFocusTimer();
    dismissKeyboard(titleInputRef.current, noteInputRef.current);

    if (!mountedRef.current) {
      return;
    }

    const token = closeTokenRef.current + 1;
    closeTokenRef.current = token;
    closeTokenShared.value = token;

    const exitDuration = reduceMotion
      ? motion.reduceMotionFade
      : motion.sheetOut;

    cancelAnimation(offset);
    cancelAnimation(backdropProgress);
    cancelAnimation(sheetOpacity);

    backdropProgress.value = withTiming(0, {
      duration: exitDuration,
      easing: EXIT_EASE,
    });

    if (reduceMotion) {
      sheetOpacity.value = withTiming(
        0,
        { duration: exitDuration, easing: EXIT_EASE },
        (finished) => {
          if (
            finished &&
            !visibleShared.value &&
            closeTokenShared.value === token
          ) {
            runOnJS(finishClose)(token);
          }
        }
      );
    } else {
      offset.value = withTiming(
        sheetTravel,
        { duration: exitDuration, easing: EXIT_EASE },
        (finished) => {
          if (
            finished &&
            !visibleShared.value &&
            closeTokenShared.value === token
          ) {
            runOnJS(finishClose)(token);
          }
        }
      );
    }

    closeFallbackRef.current = setTimeout(() => {
      finishClose(token);
    }, exitDuration + 100);
    // Visibility drives the sheet lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (visible && mode === "edit") {
      cancelFocusTimer();
      focusTimerRef.current = setTimeout(() => {
        focusTimerRef.current = null;
        if (!visibleRef.current || modeRef.current !== "edit") {
          return;
        }
        titleInputRef.current?.focus().catch(() => undefined);
      }, 140);
      return cancelFocusTimer;
    }
    cancelFocusTimer();
  }, [cancelFocusTimer, mode, visible]);

  useEffect(
    () => () => {
      cancelFocusTimer();
      clearMotionTimers();
      clearCopyTimer();
    },
    [cancelFocusTimer, clearCopyTimer, clearMotionTimers]
  );

  useEffect(() => {
    if (visible) {
      setMode("actions");
      setError(null);
      setCopied(false);
      cancelAnimation(copiedProgress);
      copiedProgress.value = 0;
      setFavoriteOverride(null);
      clearCopyTimer();
    }
  }, [bookmark?.id, clearCopyTimer, copiedProgress, visible]);

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, sheetOpacity.value)),
    transform: [{ translateY: offset.value }],
  }));

  const modeContentStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, modeProgress.value)),
    transform: [{ translateY: (1 - modeProgress.value) * (reduceMotion ? 0 : 8) }],
  }));

  const backdropStyle = useAnimatedStyle(() => {
    const dragFactor = Math.max(0, Math.min(1, 1 - Math.max(0, offset.value) / sheetTravel));
    const baseOpacity = Math.max(0, Math.min(1, backdropProgress.value));
    return {
      opacity: baseOpacity * dragFactor * 0.5,
    };
  });

  const activeBookmark = bookmark ?? displayedBookmark;

  const closeAll = () => {
    cancelFocusTimer();
    clearCopyTimer();
    dismissKeyboard(titleInputRef.current, noteInputRef.current);
    // Keep mode, deleteTarget, error, and displayedBookmark frozen during the
    // exit animation; finishClose() resets them only after the Modal unmounts.
    onClose();
  };

  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      dragStart.value = offset.value;
    })
    .onUpdate((event) => {
      const raw = dragStart.value + event.translationY;
      // Gentle rubber-band resistance if pulled upward past 0.
      offset.value = raw >= 0 ? raw : raw / (1 + Math.abs(raw) / 90);
    })
    .onEnd((event) => {
      if (offset.value > 96 || event.velocityY > 850) {
        runOnJS(closeAll)();
        return;
      }
      offset.value = withSpring(0, springs.sheetSnap);
    });

  if (!activeBookmark) {
    return null;
  }

  const startEdit = () => {
    setEditTitle(activeBookmark.title);
    setEditNote(activeBookmark.note ?? "");
    setError(null);
    setMode("edit");
  };

  const saveEdit = async () => {
    if (editTitle.trim().length === 0) {
      setError("A title is required.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await updateBookmarkContent(activeBookmark.id, {
        title: editTitle,
        note: editNote.trim() || null,
      });
      haptics.light();
      onChanged();
      closeAll();
    } catch {
      setError("Could not update this link.");
    } finally {
      setSaving(false);
    }
  };

  const openMove = async () => {
    setError(null);

    try {
      const loadedFolders = await getAllFolders();
      setFolders(loadedFolders);
      setMode("move");
    } catch {
      setError("Could not load your folders.");
    }
  };

  const applyMove = async (folderId: string | null) => {
    try {
      await moveBookmark(activeBookmark.id, folderId);
      haptics.light();
      onChanged();
      closeAll();
    } catch {
      setError("Could not move this link.");
    }
  };

  const copyLink = async () => {
    try {
      await Clipboard.setStringAsync(activeBookmark.originalUrl);
      haptics.success();
      setCopied(true);
      clearCopyTimer();
      cancelAnimation(copiedProgress);
      copiedProgress.value = reduceMotion ? 1 : withTiming(1, COPY_TIMING);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (reduceMotion) {
          copiedProgress.value = 0;
          setCopied(false);
        } else {
          copiedProgress.value = withTiming(0, COPY_TIMING, (finished) => {
            if (finished) {
              runOnJS(setCopied)(false);
            }
          });
        }
      }, COPY_HOLD_MS);
      if (Platform.OS === "android" && Number(Platform.Version) < 33) {
        appSnackbar.show("Link copied");
      }
    } catch (err) {
      console.warn("[copy-link]", err);
      haptics.error();
      setError("Could not copy the link. Please try again.");
    }
  };

  const shareLink = async () => {
    try {
      await Share.share({ message: activeBookmark.originalUrl });
      closeAll();
    } catch (err) {
      console.warn("[share-link]", err);
      haptics.error();
      setError("Could not share the link. Please try again.");
    }
  };

  const refreshPreview = async () => {
    setRefreshing(true);
    setError(null);

    try {
      await refreshBookmarkPreview(activeBookmark.id);
      haptics.light();
      onChanged();
      closeAll();
    } catch {
      setError("Could not refresh this preview.");
    } finally {
      setRefreshing(false);
    }
  };

  const effectiveIsFavorite = favoriteOverride ?? activeBookmark.isFavorite;

  const toggleFavorite = async () => {
    const nextFavorite = !effectiveIsFavorite;
    const reqId = ++favoriteReqIdRef.current;
    setError(null);
    setFavoriteOverride(nextFavorite);
    setFavoritePopTick((tick) => tick + 1);
    haptics.selection();
    try {
      await setBookmarkFavorite(activeBookmark.id, nextFavorite);
      confirmedFavoriteRef.current = nextFavorite;
      onChanged();
    } catch {
      if (favoriteReqIdRef.current === reqId) {
        setFavoriteOverride(confirmedFavoriteRef.current);
        setError("Could not update favorites.");
      }
    }
  };

  const removeBookmark = async () => {
    const target = deleteTarget ?? {
      id: activeBookmark.id,
      title: activeBookmark.title,
    };
    setSaving(true);
    setError(null);
    haptics.warning();

    try {
      await deleteBookmarkWithAssets(target.id);
      haptics.success();
      appSnackbar.show("Link deleted");
      onChanged();
      closeAll();
    } catch (err) {
      console.warn("[delete]", target.id, err);
      haptics.error();
      setError("Could not delete this link.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () => {
    haptics.warning();
    setError(null);
    setDeleteTarget({
      id: activeBookmark.id,
      title: activeBookmark.title.trim() || getHeaderDomain(activeBookmark),
    });
    setMode("delete");
  };

  const isActionsMode = mode === "actions";
  const isAmoled = amoled && isDark;
  const sheetBorderColor = isAmoled
    ? "rgba(255, 255, 255, 0.1)"
    : "transparent";
  const tileBackground = theme.colors.accentContainer;
  const tileForeground = theme.colors.onAccentContainer;
  const tileBorder = "transparent";
  const rowSurface = theme.colors.surfaceContainer;
  const activeLinkType = classifyLink({
    originalUrl: activeBookmark.originalUrl,
    canonicalUrl: activeBookmark.canonicalUrl,
    domain: activeBookmark.domain,
    wordCount: activeBookmark.wordCount,
    previewStatus: activeBookmark.previewStatus,
  });
  const isActiveArticle = activeLinkType === "article";
  const showOpenInBrowser = !resolvedIsPrivate && isActiveArticle;
  const showOpenInReader =
    !isActiveArticle &&
    (isReadableArticleUrl(activeBookmark.originalUrl) ||
      (activeBookmark.wordCount ?? 0) > 0);
  const hasAlternateOpenAction = showOpenInBrowser || showOpenInReader;
  const actionCount = (hasAlternateOpenAction ? 1 : 0) + (showDetails ? 4 : 3);
  let actionIdx = 0;
  const favoriteActiveBg = isAmoled
    ? "#2A1B21"
    : isDark
      ? "#432E36"
      : "#F6E2E5";
  const favoriteActiveColor = isAmoled
    ? "#F0B8C3"
    : isDark
      ? "#EBB7C1"
      : "#9A4A57";
  const copiedActiveBg = isAmoled
    ? "#182820"
    : isDark
      ? "#243A2F"
      : "#DDF2E5";
  const copiedActiveColor = isAmoled
    ? "#A4E2BD"
    : isDark
      ? "#A3DFBC"
      : "#1F6B43";
  const headerTitle =
    activeBookmark.title.trim() || getHeaderDomain(activeBookmark);
  const headerDomain = getHeaderDomain(activeBookmark);
  const normalizeHeaderValue = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/+$/, "");
  const showHeaderDomain =
    Boolean(headerDomain) &&
    normalizeHeaderValue(headerDomain) !== normalizeHeaderValue(headerTitle);

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onShow={handleModalShow}
      onRequestClose={() => {
        if (saving) {
          return;
        }
        if (isActionsMode) {
          closeAll();
        } else {
          exitEditMode();
        }
      }}
    >
      <GestureHandlerRootView style={styles.flex}>
        <View
          style={styles.flex}
          pointerEvents={visible ? "auto" : "none"}
          onLayout={onContainerLayout}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: theme.colors.scrim },
              backdropStyle,
            ]}
          />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!saving) {
                closeAll();
              }
            }}
            accessibilityLabel="Dismiss link actions"
          />

          <Animated.View
            needsOffscreenAlphaCompositing={reduceMotion}
            renderToHardwareTextureAndroid={reduceMotion}
            style={[
              styles.sheet,
              {
                maxHeight: maxSheetHeight,
                paddingBottom: bottomPadding,
                backgroundColor: theme.colors.surfaceContainerHigh,
                borderColor: sheetBorderColor,
                borderTopWidth: isAmoled ? 1 : 0,
                borderTopLeftRadius: theme.shapes.sheet,
                borderTopRightRadius: theme.shapes.sheet,
              },
              sheetStyle,
            ]}
          >
            <GestureDetector gesture={drag}>
              <View collapsable={false} style={styles.handleHit}>
                <View
                  style={[
                    styles.handle,
                    {
                      backgroundColor: isDark
                        ? "rgba(255, 255, 255, 0.24)"
                        : "rgba(40, 36, 49, 0.22)",
                    },
                  ]}
                />
              </View>
            </GestureDetector>

            <Animated.View
              needsOffscreenAlphaCompositing
              renderToHardwareTextureAndroid
              style={[{ flexShrink: 1 }, modeContentStyle]}
            >
              {mode === "delete" ? (
                <View style={styles.moveContainer}>
                  <View style={styles.deleteHeader}>
                    <View
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: 20,
                        alignItems: "center",
                        justifyContent: "center",
                        marginBottom: spacing[1],
                        backgroundColor: isDark
                          ? amoled
                            ? "rgba(236, 156, 147, 0.14)"
                            : "rgba(236, 156, 147, 0.16)"
                          : "rgba(184, 66, 58, 0.12)",
                      }}
                      accessible={false}
                      importantForAccessibility="no-hide-descendants"
                    >
                      <View
                        style={[
                          styles.deleteBadge,
                          {
                            width: 44,
                            height: 44,
                            borderRadius: 14,
                            marginBottom: 0,
                            backgroundColor: theme.colors.errorContainer,
                          },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name="delete-outline"
                          size={22}
                          color={theme.colors.onErrorContainer}
                        />
                      </View>
                    </View>
                    <View style={styles.deleteCopy}>
                      <AppText
                        variant="titleLarge"
                        style={styles.deleteTitle}
                        accessibilityRole="header"
                      >
                        Delete this link?
                      </AppText>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          paddingHorizontal: spacing[3],
                          paddingVertical: 6,
                          marginTop: 4,
                          borderRadius: 999,
                          borderWidth: 1,
                          maxWidth: 290,
                          backgroundColor: isDark
                            ? amoled
                              ? "rgba(255, 255, 255, 0.06)"
                              : "rgba(255, 255, 255, 0.07)"
                            : theme.colors.surfaceContainerLow,
                          borderColor: isDark
                            ? "rgba(255, 255, 255, 0.1)"
                            : "rgba(0, 0, 0, 0.08)",
                        }}
                      >
                        <MaterialCommunityIcons
                          name="link-variant"
                          size={14}
                          color={theme.colors.popupMuted}
                        />
                        <AppText
                          variant="labelMedium"
                          color={theme.colors.onSurface}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          style={{ flexShrink: 1 }}
                        >
                          {deleteTarget?.title || headerDomain || headerTitle}
                        </AppText>
                      </View>
                    </View>
                  </View>

                  {error ? (
                    <AppText
                      variant="bodySmall"
                      color={theme.colors.error}
                      style={[styles.errorText, { textAlign: "center" }]}
                    >
                      {error}
                    </AppText>
                  ) : null}

                  <View style={styles.actionsRow}>
                    <View style={styles.actionCell}>
                      <Button
                        label="Cancel"
                        variant="subtle"
                        disabled={saving}
                        onPress={() => {
                          setDeleteTarget(null);
                          setError(null);
                          setMode("actions");
                        }}
                      />
                    </View>
                    <View style={styles.actionCell}>
                      <Button
                        label="Delete link"
                        variant="destructive"
                        loading={saving}
                        disabled={saving}
                        onPress={() => {
                          void removeBookmark();
                        }}
                      />
                    </View>
                  </View>
                </View>
              ) : mode === "move" ? (
                <View style={styles.moveContainer}>
                  <View style={styles.subHeader}>
                    <AppText variant="titleLarge">Move to folder</AppText>
                    <AppText variant="bodySmall" color={theme.colors.popupMuted}>
                      Choose a destination. Uncategorized removes it from its folder.
                    </AppText>
                  </View>

                  <FolderPickerContent
                    folders={folders}
                    selectedFolderId={activeBookmark.folderId}
                    onSelect={(folderId) => {
                      void applyMove(folderId);
                    }}
                  />

                  {error ? (
                    <AppText
                      variant="bodySmall"
                      color={theme.colors.error}
                      style={styles.errorText}
                    >
                      {error}
                    </AppText>
                  ) : null}

                  <View style={styles.actions}>
                    <Button
                      label="Cancel"
                      variant="subtle"
                      onPress={() => setMode("actions")}
                    />
                  </View>
                </View>
              ) : (
                <ScrollView
                  style={styles.scroller}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.sheetContent}
                >
                  {isActionsMode ? (
                    <>
                      <View style={styles.linkHeader}>
                        <AppText
                          variant="titleMedium"
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          style={{ fontWeight: "700" }}
                        >
                          {headerTitle}
                        </AppText>
                        {showHeaderDomain ? (
                          <AppText
                            variant="bodySmall"
                            color={theme.colors.onSurfaceVariant}
                            numberOfLines={1}
                            ellipsizeMode="tail"
                          >
                            {headerDomain}
                          </AppText>
                        ) : null}
                      </View>

                      <View style={styles.quickRow}>
                        <CopyActionTile
                          copied={copied}
                          copiedProgress={copiedProgress}
                          baseBg={tileBackground}
                          baseBorder={tileBorder}
                          baseFg={tileForeground}
                          copiedBg={copiedActiveBg}
                          copiedFg={copiedActiveColor}
                          onPress={() => {
                            void copyLink();
                          }}
                        />
                        <QuickActionTile
                          icon="share-variant"
                          label="Share"
                          backgroundColor={tileBackground}
                          borderColor={tileBorder}
                          contentColor={tileForeground}
                          reduceMotion={reduceMotion}
                          onPress={() => {
                            void shareLink();
                          }}
                        />
                        <QuickActionTile
                          icon={
                            effectiveIsFavorite ? "heart" : "heart-outline"
                          }
                          label={
                            effectiveIsFavorite ? "Favorited" : "Favorite"
                          }
                          backgroundColor={
                            effectiveIsFavorite
                              ? favoriteActiveBg
                              : tileBackground
                          }
                          borderColor={
                            effectiveIsFavorite ? "transparent" : tileBorder
                          }
                          contentColor={
                            effectiveIsFavorite
                              ? favoriteActiveColor
                              : tileForeground
                          }
                          popTrigger={favoritePopTick}
                          reduceMotion={reduceMotion}
                          onPress={() => {
                            void toggleFavorite();
                          }}
                        />
                      </View>

                      <View style={styles.actionGroup}>
                        {showOpenInReader ? (
                          <ActionRow
                            icon="book-open-page-variant-outline"
                            label="Open in Reader"
                            style={[
                              styles.segmentedActionRow,
                              { backgroundColor: rowSurface },
                              getSegmentedItemRadius(actionIdx++, actionCount),
                            ]}
                            onPress={() => {
                              closeAll();
                              openBookmarkInReader(activeBookmark, router);
                            }}
                          />
                        ) : showOpenInBrowser ? (
                          <ActionRow
                            icon="open-in-new"
                            label="Open in Browser"
                            style={[
                              styles.segmentedActionRow,
                              { backgroundColor: rowSurface },
                              getSegmentedItemRadius(actionIdx++, actionCount),
                            ]}
                            onPress={() => {
                              closeAll();
                              void openBookmarkInBrowser(activeBookmark, router);
                            }}
                          />
                        ) : null}
                        {showDetails ? (
                          <ActionRow
                            icon="information-outline"
                            label="View details"
                            trailing="chevron"
                            style={[
                              styles.segmentedActionRow,
                              { backgroundColor: rowSurface },
                              getSegmentedItemRadius(actionIdx++, actionCount),
                            ]}
                            onPress={() => {
                              closeAll();
                              router.push({
                                pathname: "/bookmarks/[bookmarkId]",
                                params: { bookmarkId: activeBookmark.id },
                              });
                            }}
                          />
                        ) : null}
                        <ActionRow
                          icon="pencil-outline"
                          label="Edit title & note"
                          style={[
                            styles.segmentedActionRow,
                            { backgroundColor: rowSurface },
                            getSegmentedItemRadius(actionIdx++, actionCount),
                          ]}
                          onPress={startEdit}
                        />
                        <ActionRow
                          icon="folder-move-outline"
                          label="Move to folder"
                          trailing="chevron"
                          style={[
                            styles.segmentedActionRow,
                            { backgroundColor: rowSurface },
                            getSegmentedItemRadius(actionIdx++, actionCount),
                          ]}
                          onPress={() => {
                            void openMove();
                          }}
                        />
                        <ActionRow
                          icon="refresh"
                          label={
                            refreshing
                              ? "Refreshing preview…"
                              : "Refresh preview"
                          }
                          disabled={refreshing}
                          style={[
                            styles.segmentedActionRow,
                            { backgroundColor: rowSurface },
                            getSegmentedItemRadius(actionIdx++, actionCount),
                          ]}
                          onPress={() => {
                            void refreshPreview();
                          }}
                        />
                      </View>

                      <ActionRow
                        icon="delete-outline"
                        label="Delete link"
                        destructive
                        style={[
                          styles.deleteActionRow,
                          { backgroundColor: theme.colors.errorContainer },
                        ]}
                        onPress={() => {
                          setError(null);
                          confirmDelete();
                        }}
                      />

                      {error ? (
                        <AppText
                          variant="bodySmall"
                          color={theme.colors.error}
                          style={styles.errorText}
                        >
                          {error}
                        </AppText>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <View style={styles.subHeader}>
                        <AppText variant="titleLarge">Edit link</AppText>
                        <AppText
                          variant="bodySmall"
                          color={theme.colors.popupMuted}
                        >
                          Update the title or note. The URL is never changed here.
                        </AppText>
                      </View>

                      <View style={styles.form}>
                        <TextField
                          key={`edit-title-${activeBookmark.id}`}
                          inputRef={titleInputRef}
                          label="Title"
                          value={editTitle}
                          onChangeText={(value) => {
                            setEditTitle(value);
                            if (error) {
                              setError(null);
                            }
                          }}
                          maxLength={300}
                          containerColor={theme.colors.surfaceContainerHigh}
                          editable={visible && !saving && mode === "edit"}
                        />
                        <TextField
                          key={`edit-note-${activeBookmark.id}`}
                          inputRef={noteInputRef}
                          label="Note"
                          value={editNote}
                          onChangeText={setEditNote}
                          containerColor={theme.colors.surfaceContainerHigh}
                          multiline
                          editable={visible && !saving && mode === "edit"}
                        />
                        {error ? (
                          <AppText variant="bodySmall" color={theme.colors.error}>
                            {error}
                          </AppText>
                        ) : null}
                      </View>

                      <View style={styles.actions}>
                        <Button
                          label="Save changes"
                          onPress={() => {
                            void saveEdit();
                          }}
                          loading={saving}
                          disabled={saving || editTitle.trim().length === 0}
                        />
                        <Button
                          label="Cancel"
                          variant="subtle"
                          onPress={exitEditMode}
                          disabled={saving}
                        />
                      </View>
                    </>
                  )}
                </ScrollView>
              )}
            </Animated.View>
          </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
