import { useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { appAlert as Alert } from "@/shared/ui/appAlert";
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
import { MaterialCommunityIcons, type IconName } from "@/shared/ui/icons";
import { styles } from "@/styles/features/bookmarks/BookmarkActionsDialog.styles";
import { spacing, useTheme } from "@/theme";

type Mode = "actions" | "edit" | "move" | "delete";

type DeleteTarget = {
  id: string;
  title: string;
};

const CLOSE_MS = 220;
const EASE = Easing.bezier(0.2, 0, 0, 1);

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
};

function QuickActionTile({
  icon,
  label,
  backgroundColor,
  borderColor,
  contentColor,
  onPress,
}: QuickActionTileProps) {
  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      scaleTo={0.95}
      style={[
        styles.quickTile,
        {
          backgroundColor,
          borderColor,
        },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={22} color={contentColor} />
      <AppText variant="labelLarge" color={contentColor} numberOfLines={1}>
        {label}
      </AppText>
    </ScalePressable>
  );
}

type BookmarkActionsDialogProps = {
  bookmark: Bookmark | BookmarkView | null;
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
  showDetails?: boolean;
};

export function BookmarkActionsDialog({
  bookmark,
  visible,
  onClose,
  onChanged,
  showDetails = true,
}: BookmarkActionsDialogProps) {
  const router = useRouter();
  const { theme, isDark, amoled } = useTheme();
  const insets = useSafeAreaInsets();
  const height = Dimensions.get("screen").height;
  const reduceMotion = useReducedMotion();
  const sheetTravel = Math.max(520, height * 0.8);
  const offset = useSharedValue(sheetTravel);
  const dragStart = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);
  const visibleRef = useRef(visible);
  const closeFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editNote, setEditNote] = useState("");
  const [folders, setFolders] = useState<Folder[]>([]);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Keep the last bookmark while the sheet animates out.
  const [displayedBookmark, setDisplayedBookmark] = useState(bookmark);

  useEffect(() => {
    if (bookmark) {
      setDisplayedBookmark(bookmark);
    }
  }, [bookmark]);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (visible) {
      if (closeFallbackRef.current) {
        clearTimeout(closeFallbackRef.current);
        closeFallbackRef.current = null;
      }
      setMounted(true);
      setMode("actions");
      setError(null);
      if (reduceMotion) {
        offset.value = 0;
      } else {
        offset.value = sheetTravel;
        offset.value = withSpring(0, {
          damping: 27,
          stiffness: 260,
          mass: 0.9,
          overshootClamping: true,
        });
      }
      return;
    }
    if (!mounted) {
      return;
    }
    if (reduceMotion) {
      offset.value = sheetTravel;
      setMounted(false);
      return;
    }
    offset.value = withTiming(
      sheetTravel,
      { duration: CLOSE_MS, easing: EASE },
      (finished) => {
        if (finished && !visibleRef.current) {
          runOnJS(setMounted)(false);
        }
      }
    );
    closeFallbackRef.current = setTimeout(() => {
      if (!visibleRef.current) {
        setMounted(false);
      }
    }, CLOSE_MS + 120);
    // Visibility drives the sheet lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => {
      if (closeFallbackRef.current) {
        clearTimeout(closeFallbackRef.current);
        closeFallbackRef.current = null;
      }
    };
  }, [visible]);

  useEffect(() => {
    if (visible) {
      setMode("actions");
      setError(null);
    }
  }, [bookmark?.id, visible]);

  const sheetStyle = useAnimatedStyle(() => {
    const progress = Math.max(
      0,
      Math.min(1, 1 - offset.value / sheetTravel)
    );
    return {
      transform: [
        { translateY: offset.value },
        { scale: 0.985 + progress * 0.015 },
      ],
    };
  });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - offset.value / sheetTravel) * 0.5,
  }));

  const activeBookmark = bookmark ?? displayedBookmark;

  const closeAll = () => {
    Keyboard.dismiss();
    setMode("actions");
    setDeleteTarget(null);
    setError(null);
    onClose();
  };

  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      dragStart.value = offset.value;
    })
    .onUpdate((event) => {
      offset.value = Math.max(0, dragStart.value + event.translationY);
    })
    .onEnd((event) => {
      if (offset.value > 96 || event.velocityY > 850) {
        runOnJS(closeAll)();
        return;
      }
      offset.value = withSpring(0, {
        damping: 28,
        stiffness: 300,
        overshootClamping: true,
      });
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
      onChanged();
      closeAll();
    } catch {
      setError("Could not move this link.");
    }
  };

  const copyLink = async () => {
    try {
      await Clipboard.setStringAsync(activeBookmark.originalUrl);
      haptics.light();
      closeAll();
      if (Platform.OS === "android" && Number(Platform.Version) < 33) {
        appSnackbar.show("Link copied");
      }
    } catch {
      Alert.alert("Could not copy the link", "Please try again.");
    }
  };

  const shareLink = async () => {
    try {
      await Share.share({ message: activeBookmark.originalUrl });
      closeAll();
    } catch {
      Alert.alert("Could not share the link", "Please try again.");
    }
  };

  const refreshPreview = async () => {
    setRefreshing(true);
    setError(null);

    try {
      await refreshBookmarkPreview(activeBookmark.id);
      onChanged();
      closeAll();
    } catch {
      setError("Could not refresh this preview.");
    } finally {
      setRefreshing(false);
    }
  };

  const toggleFavorite = async () => {
    try {
      await setBookmarkFavorite(activeBookmark.id, !activeBookmark.isFavorite);
      haptics.selection();
      onChanged();
      closeAll();
    } catch {
      setError("Could not update favorites.");
    }
  };

  const removeBookmark = async () => {
    const target = deleteTarget ?? {
      id: activeBookmark.id,
      title: activeBookmark.title,
    };
    setSaving(true);
    setError(null);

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
    ? "rgba(255, 255, 255, 0.11)"
    : theme.colors.popupBorder;
  const dividerColor = isAmoled
    ? "rgba(255, 255, 255, 0.1)"
    : theme.colors.outlineVariant;
  const tileBackground = theme.colors.primaryContainer;
  const tileForeground = theme.colors.onPrimaryContainer;
  const tileBorder = isAmoled ? "rgba(255, 255, 255, 0.08)" : "transparent";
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
      onRequestClose={() => {
        if (saving) {
          return;
        }
        if (isActionsMode) {
          closeAll();
        } else {
          setMode("actions");
        }
      }}
    >
      <GestureHandlerRootView style={styles.flex}>
        <View style={styles.flex} onLayout={onContainerLayout}>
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
            style={[
              styles.sheet,
              {
                maxHeight: maxSheetHeight,
                paddingBottom: bottomPadding,
                backgroundColor: theme.colors.popup,
                borderColor: sheetBorderColor,
                borderTopLeftRadius: theme.shapes.sheet,
                borderTopRightRadius: theme.shapes.sheet,
              },
              sheetStyle,
            ]}
          >
            <GestureDetector gesture={drag}>
              <View collapsable={false} style={styles.handleHit}>
                <View style={styles.handle} />
              </View>
            </GestureDetector>

            {mode === "delete" ? (
              <View style={styles.moveContainer}>
                <View style={styles.deleteHeader}>
                  <View
                    style={[
                      styles.deleteBadge,
                      { backgroundColor: theme.colors.errorContainer },
                    ]}
                    accessible={false}
                    importantForAccessibility="no-hide-descendants"
                  >
                    <MaterialCommunityIcons
                      name="delete-outline"
                      size={24}
                      color={theme.colors.onErrorContainer}
                    />
                  </View>
                  <View style={styles.deleteCopy}>
                    <AppText variant="titleLarge" accessibilityRole="header">
                      Delete this link?
                    </AppText>
                    <AppText
                      variant="bodySmall"
                      color={theme.colors.popupMuted}
                      numberOfLines={2}
                      ellipsizeMode="tail"
                    >
                      {deleteTarget?.title || headerTitle}
                    </AppText>
                  </View>
                </View>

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
                    label="Delete link"
                    variant="destructive"
                    loading={saving}
                    disabled={saving}
                    onPress={() => {
                      void removeBookmark();
                    }}
                  />
                  <Button
                    label="Cancel"
                    variant="text"
                    disabled={saving}
                    onPress={() => {
                      setDeleteTarget(null);
                      setError(null);
                      setMode("actions");
                    }}
                  />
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
                    variant="text"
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
                      >
                        {headerTitle}
                      </AppText>
                      {showHeaderDomain ? (
                        <AppText
                          variant="bodySmall"
                          color={theme.colors.popupMuted}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {headerDomain}
                        </AppText>
                      ) : null}
                    </View>

                    <View
                      style={[
                        styles.divider,
                        { backgroundColor: dividerColor },
                      ]}
                    />

                    <View style={styles.quickRow}>
                      <QuickActionTile
                        icon="content-copy"
                        label="Copy"
                        backgroundColor={tileBackground}
                        borderColor={tileBorder}
                        contentColor={tileForeground}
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
                        onPress={() => {
                          void shareLink();
                        }}
                      />
                      <QuickActionTile
                        icon={
                          activeBookmark.isFavorite ? "heart" : "heart-outline"
                        }
                        label={
                          activeBookmark.isFavorite ? "Favorited" : "Favorite"
                        }
                        backgroundColor={
                          activeBookmark.isFavorite
                            ? favoriteActiveBg
                            : tileBackground
                        }
                        borderColor={
                          activeBookmark.isFavorite ? "transparent" : tileBorder
                        }
                        contentColor={
                          activeBookmark.isFavorite
                            ? favoriteActiveColor
                            : tileForeground
                        }
                        onPress={() => {
                          void toggleFavorite();
                        }}
                      />
                    </View>

                    <View
                      style={[
                        styles.divider,
                        { backgroundColor: dividerColor },
                      ]}
                    />

                    <View style={styles.actionGroup}>
                      {showDetails ? (
                        <ActionRow
                          icon="information-outline"
                          label="View details"
                          trailing="chevron"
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
                        onPress={startEdit}
                      />
                      <ActionRow
                        icon="folder-move-outline"
                        label="Move to folder"
                        trailing="chevron"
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
                        onPress={() => {
                          void refreshPreview();
                        }}
                      />
                    </View>

                    <View
                      style={[
                        styles.divider,
                        { backgroundColor: dividerColor },
                      ]}
                    />

                    <ActionRow
                      icon="delete-outline"
                      label="Delete link"
                      destructive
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
                        label="Title"
                        value={editTitle}
                        onChangeText={(value) => {
                          setEditTitle(value);
                          if (error) {
                            setError(null);
                          }
                        }}
                        maxLength={300}
                        containerColor={theme.colors.popup}
                        autoFocus
                      />
                      <TextField
                        key={`edit-note-${activeBookmark.id}`}
                        label="Note"
                        value={editNote}
                        onChangeText={setEditNote}
                        containerColor={theme.colors.popup}
                        multiline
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
                        variant="text"
                        onPress={() => setMode("actions")}
                        disabled={saving}
                      />
                    </View>
                  </>
                )}
              </ScrollView>
            )}
          </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
