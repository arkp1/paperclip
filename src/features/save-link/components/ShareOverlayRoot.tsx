import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  Keyboard,
  NativeModules,
  Platform,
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
import { getAllFolders } from "@/features/folders/data/folderRepository";
import { enqueueShareRetry } from "@/features/save-link/services/shareRetryQueue";
import type { Folder } from "@/features/folders/types";
import { quickSaveLink } from "@/features/save-link/services/quickSaveService";
import { extractSharedUrl } from "@/features/save-link/utils/sharePayload";
import { haptics } from "@/shared/utils/haptics";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { validateHttpUrl } from "@/shared/utils/url";
import { ThemeProvider, useTheme } from "@/theme";
import { folderTone } from "@/theme/folderTones";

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

type ShareOverlayNativeModule = {
  finish?: () => void;
};

function finishNativeOverlay(): void {
  const nativeModule = NativeModules.ShareOverlay as
    | ShareOverlayNativeModule
    | undefined;
  if (typeof nativeModule?.finish === "function") {
    nativeModule.finish();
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
  const insets = useSafeAreaInsets();
  const isAmoled = amoled && isDark;
  const sheetBorderColor = isAmoled
    ? "rgba(255, 255, 255, 0.11)"
    : theme.colors.popupBorder;
  const dividerColor = isAmoled
    ? "rgba(255, 255, 255, 0.1)"
    : theme.colors.outlineVariant;
  const tileBackground = theme.colors.primaryContainer;
  const tileForeground = theme.colors.onPrimaryContainer;
  const tileBorder = isAmoled ? "rgba(255, 255, 255, 0.08)" : "transparent";

  const [phase, setPhase] = useState<SavePhase>("saving");
  const [actionDoneLabel, setActionDoneLabel] = useState("");
  const [bookmarkId, setBookmarkId] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState("");
  const [expanded, setExpanded] = useState<ExpandedPanel>("none");
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [foldersError, setFoldersError] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  const dismissedRef = useRef(false);
  const interactedRef = useRef(false);
  const autoDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const noteFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxContainerHeightRef = useRef(0);
  const currentContainerHeightRef = useRef(0);
  const activeBookmarkIdRef = useRef<string | null>(null);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(40)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;

  const clearAutoDismiss = useCallback(() => {
    if (autoDismissTimerRef.current) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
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

  const dismiss = useCallback(() => {
    if (dismissedRef.current) {
      return;
    }
    dismissedRef.current = true;
    clearAutoDismiss();
    if (noteFocusTimerRef.current) {
      clearTimeout(noteFocusTimerRef.current);
      noteFocusTimerRef.current = null;
    }
    dismissKeyboard(noteInputRef.current);

    refreshWidgetsSoon();

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetOpacity, {
        toValue: 0,
        duration: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 28,
        duration: 160,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      finishNativeOverlay();
    });
  }, [backdropOpacity, clearAutoDismiss, sheetOpacity, sheetTranslateY]);

  const scheduleAutoDismiss = useCallback(
    (delayMs: number) => {
      clearAutoDismiss();
      autoDismissTimerRef.current = setTimeout(() => {
        dismiss();
      }, delayMs);
    },
    [clearAutoDismiss, dismiss]
  );

  // Entry animation on mount
  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, sheetOpacity, sheetTranslateY]);

  // Android Back button immediately dismisses the overlay
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        dismiss();
        return true;
      }
    );
    return () => subscription.remove();
  }, [dismiss]);

  // Keyboard tracking that adapts whether adjustResize already shrunk the root view
  useEffect(() => {
    if (Platform.OS !== "android") {
      return;
    }
    const showSub = Keyboard.addListener("keyboardDidShow", (event) => {
      const keyboardHeight = event.endCoordinates?.height ?? 0;
      const layoutShrink = Math.max(
        0,
        maxContainerHeightRef.current - currentContainerHeightRef.current
      );
      const residual = Math.max(0, keyboardHeight - layoutShrink);
      setKeyboardOffset(residual);
    });
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardOffset(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleRootLayout = useCallback((event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    currentContainerHeightRef.current = height;
    if (height > maxContainerHeightRef.current) {
      maxContainerHeightRef.current = height;
    }
  }, []);

  // Instant save as soon as the overlay mounts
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
      setSubtitle(rawPayload || "No link found");
      scheduleAutoDismiss(AUTO_DISMISS_MS);
      return () => {
        active = false;
      };
    }

    setPhase("saving");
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
        setSubtitle(
          getDisplaySubtitle(result.title, result.domain, validation.domain)
        );
        setPhase(result.status);
        haptics.success();
        refreshWidgetsSoon();
      } else if (result.status === "invalid") {
        setPhase("invalid");
        setSubtitle(rawPayload || "No link found");
      } else {
        setPhase("error");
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

  // Update the 1-line subtitle if background metadata resolves while open
  useEffect(() => {
    return subscribeBookmarkChanges((changedIds) => {
      const id = activeBookmarkIdRef.current;
      if (!id || !changedIds.has(id)) {
        return;
      }
      void getBookmarkById(id)
        .then((bookmark) => {
          if (bookmark) {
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
      if (noteFocusTimerRef.current) {
        clearTimeout(noteFocusTimerRef.current);
        noteFocusTimerRef.current = null;
      }
      dismissKeyboard(noteInputRef.current);
      return;
    }
    noteFocusTimerRef.current = setTimeout(() => {
      noteFocusTimerRef.current = null;
      if (!dismissedRef.current) {
        noteInputRef.current?.focus();
      }
    }, 80);
    return () => {
      if (noteFocusTimerRef.current) {
        clearTimeout(noteFocusTimerRef.current);
        noteFocusTimerRef.current = null;
      }
    };
  }, [expanded]);

  const handleOpenFolders = useCallback(() => {
    cancelAutoDismiss();
    setActionError(null);
    if (expanded === "folder") {
      setExpanded("none");
      return;
    }
    dismissKeyboard(noteInputRef.current);
    setExpanded("folder");
    if (folders === null) {
      setFoldersError(false);
      void getAllFolders()
        .then((list) => setFolders(list))
        .catch(() => setFoldersError(true));
    }
  }, [cancelAutoDismiss, expanded, folders]);

  const handleOpenNote = useCallback(() => {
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
    [bookmarkId, busyAction, cancelAutoDismiss, refreshWidgetsSoon, scheduleAutoDismiss]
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
        Keyboard.dismiss();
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

  const canAct =
    bookmarkId !== null &&
    (phase === "saved" || phase === "duplicate");

  const bottomPadding =
    keyboardOffset > 0 ? keyboardOffset + 12 : insets.bottom + 14;

  const isErrorState = phase === "invalid" || phase === "error";
  const badgeBg = isErrorState
    ? theme.colors.errorContainer
    : theme.colors.primaryContainer;
  const badgeIconColor = isErrorState
    ? theme.colors.onErrorContainer
    : theme.colors.onPrimaryContainer;

  return (
    <View style={styles.root} onLayout={handleRootLayout}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Animated.View
        style={[
          styles.backdrop,
          { opacity: backdropOpacity },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
      </Animated.View>

      <View
        pointerEvents="box-none"
        style={[styles.sheetAnchor, { paddingBottom: bottomPadding }]}
      >
        <Animated.View
          needsOffscreenAlphaCompositing
          renderToHardwareTextureAndroid
          onTouchStart={cancelAutoDismiss}
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.popup,
              borderColor: sheetBorderColor,
              opacity: sheetOpacity,
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={[styles.badge, { backgroundColor: badgeBg }]}>
              {phase === "saving" ? (
                <ActivityIndicator size="small" color={badgeIconColor} />
              ) : (
                <MaterialCommunityIcons
                  name={isErrorState ? "alert-circle-outline" : "check"}
                  size={18}
                  color={badgeIconColor}
                />
              )}
            </View>
            <View style={styles.headerText}>
              <Text
                numberOfLines={1}
                style={[styles.title, { color: theme.colors.onSurface }]}
              >
                {statusTitle}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.subtitle,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {subtitle}
              </Text>
            </View>
          </View>

          {canAct ? (
            <View style={styles.pillRow}>
              <Pressable
                onPress={handleOpenFolders}
                disabled={busyAction}
                style={({ pressed }) => [
                  styles.pill,
                  {
                    backgroundColor:
                      expanded === "folder"
                        ? theme.colors.primary
                        : tileBackground,
                    borderColor:
                      expanded === "folder" ? "transparent" : tileBorder,
                    borderWidth: isAmoled ? StyleSheet.hairlineWidth : 0,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Move to folder"
              >
                <MaterialCommunityIcons
                  name="folder-outline"
                  size={16}
                  color={
                    expanded === "folder"
                      ? theme.colors.onPrimary
                      : tileForeground
                  }
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.pillLabel,
                    {
                      color:
                        expanded === "folder"
                          ? theme.colors.onPrimary
                          : tileForeground,
                    },
                  ]}
                >
                  Move to folder
                </Text>
              </Pressable>

              <Pressable
                onPress={handleOpenNote}
                disabled={busyAction}
                style={({ pressed }) => [
                  styles.pill,
                  {
                    backgroundColor:
                      expanded === "note"
                        ? theme.colors.primary
                        : tileBackground,
                    borderColor:
                      expanded === "note" ? "transparent" : tileBorder,
                    borderWidth: isAmoled ? StyleSheet.hairlineWidth : 0,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Add note"
              >
                <MaterialCommunityIcons
                  name="note-text-outline"
                  size={16}
                  color={
                    expanded === "note"
                      ? theme.colors.onPrimary
                      : tileForeground
                  }
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.pillLabel,
                    {
                      color:
                        expanded === "note"
                          ? theme.colors.onPrimary
                          : tileForeground,
                    },
                  ]}
                >
                  Add note
                </Text>
              </Pressable>
            </View>
          ) : null}

          {expanded === "folder" ? (
            <View
              style={[
                styles.expandedSection,
                { borderTopColor: dividerColor },
              ]}
            >
              {foldersError ? (
                <Text
                  style={[
                    styles.helperText,
                    { color: theme.colors.error },
                  ]}
                >
                  Could not load folders.
                </Text>
              ) : folders === null ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.primary}
                  />
                </View>
              ) : (
                <ScrollView
                  style={styles.folderList}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <Pressable
                    onPress={() => handlePickFolder(null, "Uncategorized")}
                    disabled={busyAction}
                    style={({ pressed }) => [
                      styles.folderRow,
                      {
                        backgroundColor: pressed
                          ? theme.colors.surfaceContainerHigh
                          : currentFolderId === null
                            ? theme.colors.surfaceContainer
                            : "transparent",
                      },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name="inbox-outline"
                      size={18}
                      color={theme.colors.onSurfaceVariant}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.folderName,
                        { color: theme.colors.onSurface },
                      ]}
                    >
                      Uncategorized
                    </Text>
                    {currentFolderId === null ? (
                      <MaterialCommunityIcons
                        name="check"
                        size={17}
                        color={theme.colors.primary}
                      />
                    ) : null}
                  </Pressable>

                  {folders.map((folder) => {
                    const selected = currentFolderId === folder.id;
                    const tint = folder.colorKey
                      ? folderTone(
                          folder.colorKey,
                          theme.scheme,
                          theme.colors.background
                        ).icon
                      : theme.colors.primary;
                    return (
                      <Pressable
                        key={folder.id}
                        onPress={() => handlePickFolder(folder.id, folder.name)}
                        disabled={busyAction}
                        style={({ pressed }) => [
                          styles.folderRow,
                          {
                            backgroundColor: pressed
                              ? theme.colors.surfaceContainerHigh
                              : selected
                                ? theme.colors.surfaceContainer
                                : "transparent",
                          },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name="folder"
                          size={18}
                          color={tint}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.folderName,
                            { color: theme.colors.onSurface },
                          ]}
                        >
                          {folder.name}
                        </Text>
                        {selected ? (
                          <MaterialCommunityIcons
                            name="check"
                            size={17}
                            color={theme.colors.primary}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}

                  {folders.length === 0 ? (
                    <Text
                      style={[
                        styles.helperText,
                        { color: theme.colors.onSurfaceVariant },
                      ]}
                    >
                      No folders yet.
                    </Text>
                  ) : null}
                </ScrollView>
              )}
              {actionError ? (
                <Text
                  style={[styles.helperText, { color: theme.colors.error }]}
                >
                  {actionError}
                </Text>
              ) : null}
            </View>
          ) : null}

          {expanded === "note" ? (
            <View
              style={[
                styles.expandedSection,
                { borderTopColor: dividerColor },
              ]}
            >
              <TextInput
                ref={noteInputRef}
                value={noteText}
                onChangeText={(value) => {
                  cancelAutoDismiss();
                  setNoteText(value);
                }}
                editable={expanded === "note"}
                showSoftInputOnFocus={expanded === "note"}
                multiline
                placeholder="Write a quick note…"
                placeholderTextColor={theme.colors.onSurfaceVariant}
                textAlignVertical="top"
                style={[
                  styles.noteInput,
                  {
                    color: theme.colors.onSurface,
                    backgroundColor: theme.colors.surfaceContainer,
                    borderColor: theme.colors.outlineVariant,
                  },
                ]}
              />
              {actionError ? (
                <Text
                  style={[styles.helperText, { color: theme.colors.error }]}
                >
                  {actionError}
                </Text>
              ) : null}
              <View style={styles.noteActions}>
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setExpanded("none");
                  }}
                  style={({ pressed }) => [
                    styles.cancelButton,
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillLabel,
                      { color: theme.colors.onSurfaceVariant },
                    ]}
                  >
                    Cancel
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleSaveNote}
                  disabled={busyAction}
                  style={({ pressed }) => [
                    styles.saveNotePill,
                    {
                      backgroundColor: theme.colors.primary,
                      opacity: pressed || busyAction ? 0.8 : 1,
                    },
                  ]}
                >
                  {busyAction ? (
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.onPrimary}
                    />
                  ) : (
                    <Text
                      style={[
                        styles.pillLabel,
                        { color: theme.colors.onPrimary },
                      ]}
                    >
                      Save note
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          ) : null}
        </Animated.View>
      </View>
    </View>
  );
}

const FONT_FAMILY = "GoogleSansFlex-Regular";

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "transparent",
    justifyContent: "flex-end",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.35)",
  },
  sheetAnchor: {
    paddingHorizontal: 16,
  },
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 14,
    elevation: 10,
    shadowColor: "#000000",
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  badge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 20,
  },
  subtitle: {
    fontFamily: FONT_FAMILY,
    fontSize: 13,
    lineHeight: 17,
  },
  pillRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  pill: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
  },
  pillLabel: {
    fontFamily: FONT_FAMILY,
    fontSize: 13,
    fontWeight: "600",
  },
  expandedSection: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  loadingRow: {
    paddingVertical: 14,
    alignItems: "center",
  },
  folderList: {
    maxHeight: 210,
  },
  folderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 40,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  folderName: {
    flex: 1,
    fontFamily: FONT_FAMILY,
    fontSize: 14,
    fontWeight: "500",
  },
  noteInput: {
    fontFamily: FONT_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    minHeight: 72,
    maxHeight: 132,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noteActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
  },
  cancelButton: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  saveNotePill: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 16,
    minWidth: 96,
    alignItems: "center",
    justifyContent: "center",
  },
  helperText: {
    fontFamily: FONT_FAMILY,
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
