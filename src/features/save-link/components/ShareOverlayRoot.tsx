import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  NativeModules,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import {
  getBookmarkById,
  moveBookmark,
  updateBookmarkNote,
} from "@/features/bookmarks/data/bookmarkRepository";
import {
  emitBookmarkChanged,
  subscribeBookmarkChanges,
} from "@/features/bookmarks/services/bookmarkEvents";
import { PaperFolderIcon } from "@/features/folders/components/PaperFolderIcon";
import { getAllFolders } from "@/features/folders/data/folderRepository";
import type { Folder } from "@/features/folders/types";
import {
  getSheetBorderStyle,
  getSheetHandleColor,
  getSheetRadiusStyle,
  getSheetSurfaceColor,
  SHEET_HANDLE_HEIGHT,
  SHEET_HANDLE_RADIUS,
  SHEET_HANDLE_WIDTH,
  SHEET_HEADER_HEIGHT,
} from "@/features/save-link/components/sheetChrome";
import { quickSaveLink } from "@/features/save-link/services/quickSaveService";
import { enqueueShareRetry } from "@/features/save-link/services/shareRetryQueue";
import { extractSharedUrl } from "@/features/save-link/utils/sharePayload";
import { useKeyboardInset } from "@/shared/hooks/useKeyboardInset";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { haptics } from "@/shared/utils/haptics";
import { validateHttpUrl } from "@/shared/utils/url";
import {
  getSegmentedItemRadius,
  motion,
  pickFolderColorKey,
  spacing,
  ThemeProvider,
  typography,
  useTheme,
  type FolderColorKey,
} from "@/theme";

type ShareOverlayProps = {
  sharedText?: string;
  sharedSubject?: string;
  launchId?: string;
};

type SavePhase =
  | "saving"
  | "saved"
  | "duplicate"
  | "invalid"
  | "error"
  | "actionDone";

type ExpandedPanel = "none" | "folder" | "note";

const AUTO_DISMISS_MS = 2800;
const ACTION_DONE_DISMISS_MS = 480;
const INITIAL_SHEET_TRAVEL = 360;
const SHEET_ENTER_EASE = Easing.bezier(0.2, 0, 0, 1);
const SHEET_EXIT_EASE = Easing.out(Easing.cubic);
const FONT_FAMILY = "GoogleSansFlex-Regular";

type ShareOverlayNativeModule = {
  finish?: () => void;
  setNavigationBarAppearance?: (isLight: boolean) => void;
};

function getShareOverlayModule(): ShareOverlayNativeModule | undefined {
  return NativeModules.ShareOverlay as ShareOverlayNativeModule | undefined;
}

function finishNativeOverlay(): void {
  const nativeModule = getShareOverlayModule();
  if (typeof nativeModule?.finish === "function") {
    nativeModule.finish();
  }
}

function syncNavigationBarAppearance(isLight: boolean): void {
  const nativeModule = getShareOverlayModule();
  if (typeof nativeModule?.setNavigationBarAppearance === "function") {
    nativeModule.setNavigationBarAppearance(isLight);
  }
}

function getDisplaySubtitle(
  title: string | null,
  domain: string | null,
  fallback: string
): string {
  const trimmedTitle = title?.trim();
  if (trimmedTitle) {
    return trimmedTitle;
  }
  const trimmedDomain = domain?.trim();
  if (trimmedDomain) {
    return trimmedDomain;
  }
  return fallback;
}

export function ShareOverlayRoot(props: ShareOverlayProps) {
  useFonts({
    ...MaterialCommunityIcons.font,
    "GoogleSansFlex-Regular": require("../../../../assets/fonts/GoogleSansFlex-Variable.ttf"),
  });

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ShareOverlayContent {...props} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function ShareOverlayContent({
  sharedText = "",
  sharedSubject = "",
  launchId = "",
}: ShareOverlayProps) {
  const { theme, isDark, amoled } = useTheme();
  const { colors, shapes } = theme;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const {
    keyboardOpen,
    keyboardInset,
    containerHeight,
    onContainerLayout,
  } = useKeyboardInset();

  const isAmoled = amoled && isDark;
  const sheetSurfaceColor = getSheetSurfaceColor(theme, isDark, true);
  const tonalSurfaceColor = colors.surfaceContainer;
  const subtleButtonBg = isDark
    ? isAmoled
      ? "#2A2A2E"
      : colors.surfaceContainerHighest
    : colors.surfaceContainer;
  const dividerColor = isAmoled
    ? "rgba(255, 255, 255, 0.1)"
    : colors.outlineVariant;
  const subtleBorderColor = isAmoled
    ? "rgba(255, 255, 255, 0.08)"
    : "transparent";

  const [phase, setPhase] = useState<SavePhase>("saving");
  const [actionDoneLabel, setActionDoneLabel] = useState("");
  const [bookmarkId, setBookmarkId] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [domainLabel, setDomainLabel] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [expanded, setExpanded] = useState<ExpandedPanel>("none");
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [foldersError, setFoldersError] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteFocused, setNoteFocused] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const dismissedRef = useRef(false);
  const interactedRef = useRef(false);
  const autoDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const noteFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeBookmarkIdRef = useRef<string | null>(null);
  const measuredSheetHeightRef = useRef(INITIAL_SHEET_TRAVEL);
  const reduceMotionRef = useRef(reduceMotion);
  const entryAnimationRef = useRef<Animated.CompositeAnimation | null>(null);
  const entryStartedRef = useRef(false);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(
    new Animated.Value(reduceMotion ? 0 : INITIAL_SHEET_TRAVEL)
  ).current;
  const sheetOpacity = useRef(new Animated.Value(reduceMotion ? 0 : 1)).current;

  useLayoutEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  // Keep native Android navigation bar icons matched to the docked sheet fill.
  useEffect(() => {
    syncNavigationBarAppearance(!isDark);
  }, [isDark]);

  const clearAutoDismiss = useCallback(() => {
    if (autoDismissTimerRef.current) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
  }, []);

  const clearCloseFallback = useCallback(() => {
    if (closeFallbackRef.current) {
      clearTimeout(closeFallbackRef.current);
      closeFallbackRef.current = null;
    }
  }, []);

  const clearNoteFocusTimer = useCallback(() => {
    if (noteFocusTimerRef.current) {
      clearTimeout(noteFocusTimerRef.current);
      noteFocusTimerRef.current = null;
    }
  }, []);

  const cancelAutoDismiss = useCallback(() => {
    interactedRef.current = true;
    clearAutoDismiss();
  }, [clearAutoDismiss]);

  const refreshWidgetsSoon = useCallback(() => {
    void import("@/features/widgets/widgetUpdater")
      .then((module) => module.refreshPaperclipWidgets())
      .catch(() => undefined);
  }, []);

  const finishOnce = useCallback(() => {
    clearCloseFallback();
    finishNativeOverlay();
  }, [clearCloseFallback]);

  const dismiss = useCallback(() => {
    if (dismissedRef.current) {
      return;
    }
    dismissedRef.current = true;
    entryAnimationRef.current?.stop();
    entryAnimationRef.current = null;
    clearAutoDismiss();
    clearNoteFocusTimer();
    dismissKeyboard(noteInputRef.current);
    refreshWidgetsSoon();

    const useFade = reduceMotionRef.current;
    const exitDuration = useFade ? motion.reduceMotionFade : motion.sheetOut;
    const travel = Math.max(INITIAL_SHEET_TRAVEL, measuredSheetHeightRef.current);

    clearCloseFallback();
    closeFallbackRef.current = setTimeout(() => {
      finishOnce();
    }, exitDuration + 120);

    if (useFade) {
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: exitDuration,
          easing: SHEET_EXIT_EASE,
          useNativeDriver: true,
        }),
        Animated.timing(sheetOpacity, {
          toValue: 0,
          duration: exitDuration,
          easing: SHEET_EXIT_EASE,
          useNativeDriver: true,
        }),
      ]).start(() => {
        finishOnce();
      });
      return;
    }

    // Keep the sheet surface strictly opaque during slide-out to avoid ghosting.
    sheetOpacity.setValue(1);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: exitDuration,
        easing: SHEET_EXIT_EASE,
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: travel,
        duration: exitDuration,
        easing: SHEET_EXIT_EASE,
        useNativeDriver: true,
      }),
    ]).start(() => {
      finishOnce();
    });
  }, [
    backdropOpacity,
    clearAutoDismiss,
    clearCloseFallback,
    clearNoteFocusTimer,
    finishOnce,
    refreshWidgetsSoon,
    sheetOpacity,
    sheetTranslateY,
  ]);

  const scheduleAutoDismiss = useCallback(
    (delayMs: number) => {
      clearAutoDismiss();
      autoDismissTimerRef.current = setTimeout(() => {
        dismiss();
      }, delayMs);
    },
    [clearAutoDismiss, dismiss]
  );

  // Wait for the OS reduced-motion preference before starting entry so cold
  // launches with "Remove animations" enabled never play the slide translation.
  useEffect(() => {
    let active = true;
    const startEntry = (shouldReduceMotion: boolean) => {
      if (!active || dismissedRef.current || entryStartedRef.current) {
        return;
      }
      entryStartedRef.current = true;
      reduceMotionRef.current = shouldReduceMotion;

      if (shouldReduceMotion) {
        sheetTranslateY.setValue(0);
        sheetOpacity.setValue(0);
        const anim = Animated.parallel([
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: motion.reduceMotionFade,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(sheetOpacity, {
            toValue: 1,
            duration: motion.reduceMotionFade,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]);
        entryAnimationRef.current = anim;
        anim.start(() => {
          if (entryAnimationRef.current === anim) {
            entryAnimationRef.current = null;
          }
        });
        return;
      }

      sheetOpacity.setValue(1);
      const anim = Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: motion.dialogScrimIn,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 0,
          duration: 240,
          easing: SHEET_ENTER_EASE,
          useNativeDriver: true,
        }),
      ]);
      entryAnimationRef.current = anim;
      anim.start(() => {
        if (entryAnimationRef.current === anim) {
          entryAnimationRef.current = null;
        }
      });
    };

    if (reduceMotionRef.current) {
      startEntry(true);
    } else {
      void AccessibilityInfo.isReduceMotionEnabled()
        .then((enabled) => {
          startEntry(Boolean(enabled));
        })
        .catch(() => {
          startEntry(false);
        });
    }

    return () => {
      active = false;
      entryAnimationRef.current?.stop();
      entryAnimationRef.current = null;
    };
  }, [backdropOpacity, sheetOpacity, sheetTranslateY]);

  // Cancel any in-flight slide immediately if reduced-motion flips on.
  useEffect(() => {
    if (!reduceMotion || dismissedRef.current) {
      return;
    }
    if (entryAnimationRef.current) {
      entryAnimationRef.current.stop();
      entryAnimationRef.current = null;
      sheetTranslateY.setValue(0);
      sheetOpacity.setValue(1);
      backdropOpacity.setValue(1);
    }
  }, [backdropOpacity, reduceMotion, sheetOpacity, sheetTranslateY]);

  useEffect(() => {
    return () => {
      clearAutoDismiss();
      clearCloseFallback();
      clearNoteFocusTimer();
    };
  }, [clearAutoDismiss, clearCloseFallback, clearNoteFocusTimer]);

  // Android Back collapses nested folder/note panels first, otherwise exits cleanly.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (expanded !== "none") {
          clearNoteFocusTimer();
          dismissKeyboard(noteInputRef.current);
          setExpanded("none");
          return true;
        }
        dismiss();
        return true;
      }
    );
    return () => subscription.remove();
  }, [clearNoteFocusTimer, dismiss, expanded]);

  const loadFoldersIfNeeded = useCallback(() => {
    if (folders !== null) {
      return;
    }
    setFoldersError(false);
    void getAllFolders()
      .then((list) => setFolders(list))
      .catch(() => setFoldersError(true));
  }, [folders]);

  // Instant save as soon as the overlay mounts (preserves extraction & background enrichment).
  useEffect(() => {
    let active = true;
    dismissedRef.current = false;
    interactedRef.current = false;
    clearAutoDismiss();

    const rawPayload = sharedText.trim() || sharedSubject.trim();
    const extracted = extractSharedUrl(rawPayload);
    const validation = validateHttpUrl(extracted);

    if (!validation.valid) {
      setPhase("invalid");
      setDomainLabel("");
      setSubtitle(rawPayload || "No link found");
      scheduleAutoDismiss(AUTO_DISMISS_MS);
      return () => {
        active = false;
      };
    }

    setPhase("saving");
    setDomainLabel(validation.domain);
    setSubtitle(validation.domain);

    void quickSaveLink(validation.url).then((result) => {
      if (!active) {
        return;
      }
      if (result.status === "saved" || result.status === "duplicate") {
        activeBookmarkIdRef.current = result.bookmarkId;
        setBookmarkId(result.bookmarkId);
        setCurrentFolderId(result.folderId);
        setNoteText(result.note ?? "");
        setDomainLabel(result.domain || validation.domain);
        setSubtitle(
          getDisplaySubtitle(result.title, result.domain, validation.domain)
        );
        setPhase(result.status);
        haptics.success();
        refreshWidgetsSoon();
        if (result.folderId !== null) {
          setFoldersError(false);
          void getAllFolders()
            .then((list) => {
              if (active) {
                setFolders(list);
              }
            })
            .catch(() => {
              if (active) {
                setFoldersError(true);
              }
            });
        }
      } else if (result.status === "invalid") {
        setPhase("invalid");
        setDomainLabel("");
        setSubtitle(rawPayload || "No link found");
      } else {
        setPhase("error");
        setDomainLabel(validation.domain);
        setSubtitle(validation.domain);
        void enqueueShareRetry(validation.url);
        haptics.error();
      }

      if (!interactedRef.current) {
        scheduleAutoDismiss(AUTO_DISMISS_MS);
      }
    });

    return () => {
      active = false;
      clearAutoDismiss();
    };
  }, [
    clearAutoDismiss,
    launchId,
    refreshWidgetsSoon,
    scheduleAutoDismiss,
    sharedSubject,
    sharedText,
  ]);

  // Update the preview subtitle if background metadata resolves while open.
  useEffect(() => {
    return subscribeBookmarkChanges((changedIds) => {
      const id = activeBookmarkIdRef.current;
      if (!id || !changedIds.has(id)) {
        return;
      }
      void getBookmarkById(id)
        .then((bookmark) => {
          if (bookmark) {
            if (bookmark.domain) {
              setDomainLabel(bookmark.domain);
            }
            setSubtitle(
              getDisplaySubtitle(bookmark.title, bookmark.domain, "")
            );
          }
        })
        .catch(() => undefined);
    });
  }, []);

  useEffect(() => {
    if (expanded !== "note" || dismissedRef.current) {
      clearNoteFocusTimer();
      setNoteFocused(false);
      dismissKeyboard(noteInputRef.current);
      return;
    }
    noteFocusTimerRef.current = setTimeout(() => {
      noteFocusTimerRef.current = null;
      if (!dismissedRef.current) {
        noteInputRef.current?.focus();
      }
    }, 80);
    return clearNoteFocusTimer;
  }, [clearNoteFocusTimer, expanded]);

  const handleToggleFolders = useCallback(() => {
    cancelAutoDismiss();
    setActionError(null);
    if (expanded === "folder") {
      setExpanded("none");
      return;
    }
    dismissKeyboard(noteInputRef.current);
    setExpanded("folder");
    loadFoldersIfNeeded();
  }, [cancelAutoDismiss, expanded, loadFoldersIfNeeded]);

  const handleToggleNote = useCallback(() => {
    cancelAutoDismiss();
    setActionError(null);
    if (expanded === "note") {
      dismissKeyboard(noteInputRef.current);
      setExpanded("none");
      return;
    }
    setExpanded("note");
  }, [cancelAutoDismiss, expanded]);

  const handlePickFolder = useCallback(
    (targetFolderId: string | null, label: string) => {
      if (!bookmarkId || busyAction) {
        return;
      }
      cancelAutoDismiss();
      setBusyAction(true);
      setActionError(null);

      void moveBookmark(bookmarkId, targetFolderId)
        .then(() => {
          setCurrentFolderId(targetFolderId);
          emitBookmarkChanged(bookmarkId);
          refreshWidgetsSoon();
          haptics.success();
          setExpanded("none");
          setActionDoneLabel(`Moved to ${label}`);
          setPhase("actionDone");
          scheduleAutoDismiss(ACTION_DONE_DISMISS_MS);
        })
        .catch(() => {
          haptics.error();
          setActionError("Could not move bookmark.");
        })
        .finally(() => {
          setBusyAction(false);
        });
    },
    [
      bookmarkId,
      busyAction,
      cancelAutoDismiss,
      refreshWidgetsSoon,
      scheduleAutoDismiss,
    ]
  );

  const handleSaveNote = useCallback(() => {
    if (!bookmarkId || busyAction) {
      return;
    }
    cancelAutoDismiss();
    setBusyAction(true);
    setActionError(null);
    const trimmed = noteText.trim();

    void updateBookmarkNote(bookmarkId, trimmed.length > 0 ? trimmed : null)
      .then(() => {
        emitBookmarkChanged(bookmarkId);
        dismissKeyboard(noteInputRef.current);
        haptics.success();
        setExpanded("none");
        setActionDoneLabel(trimmed.length > 0 ? "Note saved" : "Note cleared");
        setPhase("actionDone");
        scheduleAutoDismiss(ACTION_DONE_DISMISS_MS);
      })
      .catch(() => {
        haptics.error();
        setActionError("Could not save note.");
      })
      .finally(() => {
        setBusyAction(false);
      });
  }, [bookmarkId, busyAction, cancelAutoDismiss, noteText, scheduleAutoDismiss]);

  const handleSheetLayout = useCallback((event: LayoutChangeEvent) => {
    const height = Math.ceil(event.nativeEvent.layout.height);
    if (height > 0) {
      measuredSheetHeightRef.current = height;
    }
  }, []);

  const statusTitle = useMemo(() => {
    switch (phase) {
      case "saving":
        return "Saving to Paperclip…";
      case "saved":
        return "Saved to Paperclip";
      case "duplicate":
        return "Already saved";
      case "invalid":
        return "No link found";
      case "error":
        return "Could not save link";
      case "actionDone":
        return actionDoneLabel || "Updated";
    }
  }, [actionDoneLabel, phase]);

  const selectedFolder = useMemo(
    () => folders?.find((folder) => folder.id === currentFolderId) ?? null,
    [currentFolderId, folders]
  );
  const selectedFolderLabel = useMemo(() => {
    if (currentFolderId === null) {
      return "Uncategorized";
    }
    if (selectedFolder) {
      return selectedFolder.name;
    }
    if (folders === null) {
      return foldersError ? "Saved folder" : "Loading folder…";
    }
    return "Saved folder";
  }, [currentFolderId, folders, foldersError, selectedFolder]);
  const selectedFolderMeta = useMemo(() => {
    if (currentFolderId === null) {
      return "No folder";
    }
    if (selectedFolder) {
      return `${selectedFolder.bookmarkCount ?? 0} saved`;
    }
    if (folders === null) {
      return foldersError
        ? "Folder unavailable · tap to change"
        : "Checking folder…";
    }
    return "Tap to change folder";
  }, [currentFolderId, folders, foldersError, selectedFolder]);
  const selectedFolderColorKey: FolderColorKey = selectedFolder
    ? (selectedFolder.colorKey ?? pickFolderColorKey(selectedFolder.id))
    : currentFolderId !== null
      ? pickFolderColorKey(currentFolderId)
      : "marigold";

  const canAct =
    bookmarkId !== null && (phase === "saved" || phase === "duplicate");
  const isErrorState = phase === "invalid" || phase === "error";
  const hasNote = noteText.trim().length > 0;

  const badgeColors = isErrorState
    ? {
        background: colors.errorContainer,
        foreground: colors.onErrorContainer,
      }
    : {
        background: colors.accentContainer,
        foreground: colors.onAccentContainer,
      };

  const hostHeight =
    containerHeight > 0 ? containerHeight : Dimensions.get("screen").height;
  const maxSheetHeight = Math.max(260, hostHeight - insets.top - spacing[6]);
  const sheetBottomPadding = keyboardOpen
    ? keyboardInset > 0
      ? keyboardInset + spacing[3]
      : spacing[3]
    : Math.max(insets.bottom + spacing[2], spacing[5]);

  const folderItems = useMemo(() => {
    const base: {
      id: string | null;
      title: string;
      subtitle: string;
      colorKey: FolderColorKey;
      iconKey?: string | null;
      disabled: boolean;
    }[] = [
      {
        id: null,
        title: "Uncategorized",
        subtitle: "No folder",
        colorKey: "marigold",
        disabled: false,
      },
    ];
    if (folders) {
      for (const folder of folders) {
        const isLocked = folder.isPrivate;
        base.push({
          id: folder.id,
          title: folder.name,
          subtitle: isLocked
            ? "Locked private folder"
            : `${folder.bookmarkCount ?? 0} saved`,
          colorKey: folder.colorKey ?? pickFolderColorKey(folder.id),
          iconKey: folder.iconKey,
          disabled: isLocked,
        });
      }
    }
    return base;
  }, [folders]);

  const headerRowNode = (
    <View style={styles.headerRow}>
      <View
        style={[
          styles.statusBadge,
          { backgroundColor: badgeColors.background },
        ]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        {phase === "saving" ? (
          <ActivityIndicator size="small" color={badgeColors.foreground} />
        ) : (
          <MaterialCommunityIcons
            name={isErrorState ? "alert-circle-outline" : "check"}
            size={24}
            color={badgeColors.foreground}
          />
        )}
      </View>

      <View style={styles.headerText}>
        <Text
          numberOfLines={1}
          accessibilityRole="header"
          style={[styles.title, { color: colors.onSurface }]}
        >
          {statusTitle}
        </Text>
        {!canAct && subtitle ? (
          <Text
            numberOfLines={2}
            style={[styles.subtitle, { color: colors.onSurfaceVariant }]}
          >
            {subtitle}
          </Text>
        ) : (
          <Text
            numberOfLines={1}
            style={[styles.subtitle, { color: colors.onSurfaceVariant }]}
          >
            Adjust folder or add a note below.
          </Text>
        )}
      </View>

      <ExpressivePressable
        accessibilityRole="button"
        accessibilityLabel="Close share sheet"
        rippleVariant="borderless"
        rippleRadius={21}
        hitSlop={6}
        onPress={dismiss}
        style={styles.closeButton}
      >
        <MaterialCommunityIcons
          name="close"
          size={22}
          color={colors.onSurfaceVariant}
        />
      </ExpressivePressable>
    </View>
  );

  const previewCardNode = canAct ? (
    <View
      style={[
        styles.previewCard,
        {
          backgroundColor: tonalSurfaceColor,
          borderColor: subtleBorderColor,
          borderWidth: isAmoled ? StyleSheet.hairlineWidth : 0,
        },
      ]}
    >
      <View
        style={[
          styles.previewTile,
          { backgroundColor: colors.accentContainer },
        ]}
      >
        <MaterialCommunityIcons
          name="link-variant"
          size={20}
          color={colors.onAccentContainer}
        />
      </View>
      <View style={styles.previewCopy}>
        <Text
          numberOfLines={1}
          style={[styles.previewTitle, { color: colors.onSurface }]}
        >
          {subtitle || domainLabel}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.previewDomain, { color: colors.onSurfaceVariant }]}
        >
          {domainLabel || "Saved link"}
        </Text>
      </View>
    </View>
  ) : null;

  return (
    <View style={styles.root} onLayout={onContainerLayout}>
      <StatusBar style={isDark ? "light" : "dark"} />

      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: colors.scrim,
            opacity: backdropOpacity,
          },
        ]}
      />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={dismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss share sheet"
      />

      <Animated.View
        accessibilityViewIsModal
        needsOffscreenAlphaCompositing={reduceMotion}
        renderToHardwareTextureAndroid={reduceMotion}
        onLayout={handleSheetLayout}
        onTouchStart={cancelAutoDismiss}
        style={[
          styles.sheet,
          {
            maxHeight: maxSheetHeight,
            backgroundColor: sheetSurfaceColor,
            paddingBottom: sheetBottomPadding,
            opacity: sheetOpacity,
            transform: [{ translateY: sheetTranslateY }],
            ...getSheetBorderStyle(isDark, amoled),
            ...getSheetRadiusStyle(theme),
          },
        ]}
      >
        <View
          style={styles.handleHeader}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          <View
            style={[
              styles.handle,
              { backgroundColor: getSheetHandleColor(isDark) },
            ]}
          />
        </View>

        {canAct && expanded === "note" ? (
          <View style={[styles.body, styles.constrainedBody]}>
            <ScrollView
              style={styles.constrainedScroll}
              contentContainerStyle={styles.noteScrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {headerRowNode}
              {previewCardNode}

              <View style={styles.noteFieldWrapper}>
                <View
                  style={[
                    styles.noteField,
                    {
                      backgroundColor: sheetSurfaceColor,
                      borderColor: noteFocused
                        ? colors.primary
                        : colors.outlineVariant,
                      borderWidth: noteFocused ? 1.5 : 1,
                      borderRadius: shapes.inputMultiline,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.noteFloatingLabel,
                      {
                        backgroundColor: sheetSurfaceColor,
                        color: noteFocused
                          ? colors.primary
                          : colors.onSurfaceVariant,
                      },
                    ]}
                  >
                    Note (optional)
                  </Text>
                  <TextInput
                    ref={noteInputRef}
                    value={noteText}
                    onChangeText={(value) => {
                      cancelAutoDismiss();
                      setNoteText(value);
                    }}
                    onFocus={() => {
                      cancelAutoDismiss();
                      setNoteFocused(true);
                    }}
                    onBlur={() => setNoteFocused(false)}
                    editable={expanded === "note" && !busyAction}
                    showSoftInputOnFocus={expanded === "note" && !busyAction}
                    multiline
                    placeholder="Why are you saving this?"
                    placeholderTextColor={colors.onSurfaceVariant}
                    selectionColor={colors.primary}
                    cursorColor={colors.primary}
                    textAlignVertical="top"
                    accessibilityLabel="Note"
                    style={[styles.noteInput, { color: colors.onSurface }]}
                  />
                </View>
              </View>

              {actionError ? (
                <Text style={[styles.helperText, { color: colors.error }]}>
                  {actionError}
                </Text>
              ) : null}
            </ScrollView>

            <View style={styles.actionRow}>
              <ExpressivePressable
                accessibilityRole="button"
                accessibilityLabel="Cancel note"
                onPress={() => {
                  clearNoteFocusTimer();
                  dismissKeyboard(noteInputRef.current);
                  setExpanded("none");
                }}
                style={[
                  styles.pillButton,
                  styles.flexButton,
                  { backgroundColor: subtleButtonBg },
                ]}
              >
                <Text
                  style={[
                    styles.pillButtonLabel,
                    { color: colors.onSurface },
                  ]}
                >
                  Cancel
                </Text>
              </ExpressivePressable>
              <ExpressivePressable
                accessibilityRole="button"
                accessibilityLabel="Save note"
                disabled={busyAction}
                onContainerColor={colors.onPrimary}
                onPress={handleSaveNote}
                style={[
                  styles.pillButton,
                  styles.flexButton,
                  { backgroundColor: colors.primary },
                  busyAction ? styles.disabledRow : null,
                ]}
              >
                {busyAction ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Text
                    style={[
                      styles.pillButtonLabel,
                      { color: colors.onPrimary },
                    ]}
                  >
                    Save note
                  </Text>
                )}
              </ExpressivePressable>
            </View>
          </View>
        ) : canAct && expanded === "folder" ? (
          <View style={[styles.body, styles.constrainedBody]}>
            {headerRowNode}
            {previewCardNode}

            <View style={[styles.expandedSection, styles.constrainedScroll]}>
              <View style={styles.expandedHeader}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  Choose a folder
                </Text>
              </View>

              {foldersError ? (
                <Text style={[styles.helperText, { color: colors.error }]}>
                  Could not load folders.
                </Text>
              ) : folders === null ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : (
                <ScrollView
                  style={[styles.folderList, styles.constrainedScroll]}
                  contentContainerStyle={styles.folderListContent}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {folderItems.map((item, index) => {
                    const selected = currentFolderId === item.id;
                    const radiusStyle = getSegmentedItemRadius(
                      index,
                      folderItems.length,
                      shapes.groupOuterRadius,
                      shapes.groupInnerRadius
                    );
                    return (
                      <ExpressivePressable
                        key={item.id ?? "__uncategorized__"}
                        accessibilityRole="radio"
                        accessibilityLabel={`${item.title}. ${item.subtitle}.`}
                        accessibilityState={{
                          checked: selected,
                          disabled: item.disabled || busyAction,
                        }}
                        disabled={item.disabled || busyAction}
                        onContainerColor={
                          selected ? colors.onAccentContainer : undefined
                        }
                        onPress={() => {
                          if (!item.disabled) {
                            handlePickFolder(item.id, item.title);
                          }
                        }}
                        style={[
                          styles.segmentedFolderRow,
                          radiusStyle,
                          {
                            backgroundColor: selected
                              ? colors.accentContainer
                              : tonalSurfaceColor,
                            borderColor: selected
                              ? "transparent"
                              : subtleBorderColor,
                            borderWidth:
                              isAmoled && !selected
                                ? StyleSheet.hairlineWidth
                                : 0,
                          },
                          item.disabled ? styles.disabledRow : null,
                        ]}
                      >
                        <PaperFolderIcon
                          colorKey={item.colorKey}
                          iconKey={item.iconKey}
                          size={36}
                        />
                        <View style={styles.folderCopy}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.folderName,
                              {
                                color: selected
                                  ? colors.onAccentContainer
                                  : colors.onSurface,
                              },
                            ]}
                          >
                            {item.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.folderMeta,
                              {
                                color: selected
                                  ? colors.onAccentContainer
                                  : colors.onSurfaceVariant,
                              },
                            ]}
                          >
                            {item.subtitle}
                          </Text>
                        </View>
                        <MaterialCommunityIcons
                          name={
                            item.disabled
                              ? "lock-outline"
                              : selected
                                ? "radiobox-marked"
                                : "radiobox-blank"
                          }
                          size={22}
                          color={
                            selected ? colors.primary : colors.onSurfaceVariant
                          }
                        />
                      </ExpressivePressable>
                    );
                  })}

                  {folders.length === 0 ? (
                    <Text
                      style={[
                        styles.helperText,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      No custom folders yet.
                    </Text>
                  ) : null}
                </ScrollView>
              )}

              {actionError ? (
                <Text style={[styles.helperText, { color: colors.error }]}>
                  {actionError}
                </Text>
              ) : null}
            </View>

            <View
              style={[
                styles.pickerFooter,
                { borderTopColor: dividerColor },
              ]}
            >
              <ExpressivePressable
                accessibilityRole="button"
                accessibilityLabel="Done choosing folder"
                onContainerColor={colors.onAccentContainer}
                onPress={() => setExpanded("none")}
                style={[
                  styles.pillButton,
                  styles.fullWidthButton,
                  { backgroundColor: colors.accentContainer },
                ]}
              >
                <Text
                  style={[
                    styles.pillButtonLabel,
                    { color: colors.onAccentContainer },
                  ]}
                >
                  Done
                </Text>
              </ExpressivePressable>
            </View>
          </View>
        ) : (
          <ScrollView
            style={styles.constrainedScroll}
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {headerRowNode}
            {previewCardNode}

            {canAct ? (
              <View style={styles.folderSection}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  Save to folder
                </Text>
                <ExpressivePressable
                  accessibilityRole="button"
                  accessibilityLabel={`Save to folder: ${selectedFolderLabel}`}
                  disabled={busyAction}
                  onPress={handleToggleFolders}
                  style={[
                    styles.folderSelectorRow,
                    {
                      backgroundColor: tonalSurfaceColor,
                      borderColor: subtleBorderColor,
                      borderWidth: isAmoled ? StyleSheet.hairlineWidth : 0,
                    },
                  ]}
                >
                  <PaperFolderIcon
                    colorKey={selectedFolderColorKey}
                    iconKey={selectedFolder?.iconKey}
                    size={36}
                  />
                  <View style={styles.folderCopy}>
                    <Text
                      numberOfLines={1}
                      style={[styles.folderName, { color: colors.onSurface }]}
                    >
                      {selectedFolderLabel}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.folderMeta,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      {selectedFolderMeta}
                    </Text>
                  </View>
                  <MaterialCommunityIcons
                    name="chevron-down"
                    size={22}
                    color={colors.onSurfaceVariant}
                  />
                </ExpressivePressable>
              </View>
            ) : null}

            {canAct ? (
              <View style={styles.actionRow}>
                <ExpressivePressable
                  accessibilityRole="button"
                  accessibilityLabel={hasNote ? "Edit note" : "Add note"}
                  disabled={busyAction}
                  onContainerColor={colors.onAccentContainer}
                  onPress={handleToggleNote}
                  style={[
                    styles.pillButton,
                    styles.flexButton,
                    { backgroundColor: colors.accentContainer },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="note-text-outline"
                    size={18}
                    color={colors.onAccentContainer}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.pillButtonLabel,
                      { color: colors.onAccentContainer },
                    ]}
                  >
                    {hasNote ? "Edit note" : "Add note"}
                  </Text>
                </ExpressivePressable>

                <ExpressivePressable
                  accessibilityRole="button"
                  accessibilityLabel="Done"
                  onContainerColor={colors.onPrimary}
                  onPress={dismiss}
                  style={[
                    styles.pillButton,
                    styles.flexButton,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.pillButtonLabel,
                      { color: colors.onPrimary },
                    ]}
                  >
                    Done
                  </Text>
                </ExpressivePressable>
              </View>
            ) : null}

            {isErrorState ? (
              <ExpressivePressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onContainerColor={colors.onPrimary}
                onPress={dismiss}
                style={[
                  styles.pillButton,
                  styles.fullWidthButton,
                  { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={[styles.pillButtonLabel, { color: colors.onPrimary }]}
                >
                  Close
                </Text>
              </ExpressivePressable>
            ) : null}
          </ScrollView>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "transparent",
    justifyContent: "flex-end",
  },
  sheet: {
    width: "100%",
    overflow: "hidden",
    elevation: 20,
    shadowColor: "#000000",
    shadowOpacity: 0.24,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
  },
  handleHeader: {
    height: SHEET_HEADER_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  handle: {
    width: SHEET_HANDLE_WIDTH,
    height: SHEET_HANDLE_HEIGHT,
    borderRadius: SHEET_HANDLE_RADIUS,
  },
  body: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[1],
    gap: spacing[4],
  },
  constrainedBody: {
    flexShrink: 1,
  },
  constrainedScroll: {
    flexShrink: 1,
  },
  noteScrollContent: {
    gap: spacing[4],
    paddingBottom: spacing[1],
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  statusBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 0,
    elevation: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...typography.titleLarge,
    fontFamily: FONT_FAMILY,
    fontWeight: "700",
  },
  subtitle: {
    ...typography.bodySmall,
    fontFamily: FONT_FAMILY,
  },
  closeButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  previewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    padding: spacing[2] + 2,
    borderRadius: 20,
  },
  previewTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  previewCopy: {
    flex: 1,
    gap: 2,
    paddingRight: spacing[1],
  },
  previewTitle: {
    ...typography.titleSmall,
    fontFamily: FONT_FAMILY,
    fontWeight: "600",
  },
  previewDomain: {
    ...typography.bodySmall,
    fontFamily: FONT_FAMILY,
  },
  folderSection: {
    gap: spacing[2],
  },
  sectionLabel: {
    ...typography.bodySmall,
    fontFamily: FONT_FAMILY,
    fontWeight: "500",
    paddingHorizontal: spacing[1],
  },
  folderSelectorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    padding: spacing[3],
    borderRadius: 22,
  },
  folderCopy: {
    flex: 1,
    gap: 1,
  },
  folderName: {
    ...typography.titleSmall,
    fontFamily: FONT_FAMILY,
    fontWeight: "600",
  },
  folderMeta: {
    ...typography.bodySmall,
    fontFamily: FONT_FAMILY,
  },
  expandedSection: {
    gap: spacing[3],
  },
  expandedHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  loadingRow: {
    paddingVertical: spacing[6],
    alignItems: "center",
  },
  folderList: {
    maxHeight: 280,
  },
  folderListContent: {
    gap: 2,
  },
  segmentedFolderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
  },
  disabledRow: {
    opacity: 0.55,
  },
  pickerFooter: {
    paddingTop: spacing[3],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  noteFieldWrapper: {
    paddingTop: 8,
  },
  noteField: {
    position: "relative",
    minHeight: 96,
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    paddingBottom: spacing[3],
  },
  noteFloatingLabel: {
    ...typography.labelMedium,
    fontFamily: FONT_FAMILY,
    position: "absolute",
    top: -9,
    left: 16,
    paddingHorizontal: 6,
  },
  noteInput: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    lineHeight: 22,
    minHeight: 72,
    maxHeight: 140,
    paddingVertical: 0,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  pillButton: {
    height: 48,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[4],
  },
  flexButton: {
    flex: 1,
  },
  fullWidthButton: {
    width: "100%",
  },
  pillButtonLabel: {
    ...typography.labelLarge,
    fontFamily: FONT_FAMILY,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  helperText: {
    ...typography.bodySmall,
    fontFamily: FONT_FAMILY,
    paddingHorizontal: spacing[2],
  },
});
