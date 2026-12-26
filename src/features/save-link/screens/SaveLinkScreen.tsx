import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import type { TextFieldRef } from "@expo/ui/jetpack-compose";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  createBookmark,
  findBookmarkByUrl,
} from "@/features/bookmarks/data/bookmarkRepository";
import { enrichBookmarkPreview } from "@/features/bookmarks/services/previewService";
import { emitBookmarkChanged } from "@/features/bookmarks/services/bookmarkEvents";
import { cacheArticleInBackground } from "@/features/reader/services/articleService";
import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";
import type { Bookmark, PreviewStatus } from "@/features/bookmarks/types";
import { FolderPickerDialog } from "@/features/folders/components/FolderPickerDialog";
import { useFolders } from "@/features/folders/hooks/useFolders";
import {
  fetchLinkMetadata,
  type LinkMetadata,
} from "@/features/save-link/services/metadataService";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { navigateBack } from "@/shared/navigation/navigateBack";
import { haptics } from "@/shared/utils/haptics";
import { appSnackbar } from "@/shared/ui/appSnackbar";
import { AppDialog } from "@/shared/ui/AppDialog";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { IconButton } from "@/shared/ui/IconButton";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { Screen } from "@/shared/ui/Screen";
import { TextField } from "@/shared/ui/TextField";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { validateHttpUrl } from "@/shared/utils/url";
import {
  previewImageStyle,
  styles,
} from "@/styles/features/save-link/SaveLinkScreen.styles";
import { spacing, useTheme } from "@/theme";

export function SaveLinkScreen({
  embedded = false,
  active = true,
  onSaved,
  onRequestClose,
}: {
  embedded?: boolean;
  active?: boolean;
  onSaved?: (folderId: string | null) => void;
  onRequestClose?: () => void;
} = {}) {
  const { theme, isDark, amoled } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const audioInset = useReaderAudioInset();
  const reduceMotion = useReducedMotion();
  const { folders } = useFolders();
  const params = useLocalSearchParams<{ sharedUrl?: string | string[] }>();
  const sharedUrlParam =
    typeof params.sharedUrl === "string" ? params.sharedUrl : null;
  const handledSharedUrl = useRef<string | null>(null);
  const urlInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const titleInputRef = useRef<TextFieldRef>(null);
  const noteInputRef = useRef<TextFieldRef>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const [urlFocused, setUrlFocused] = useState(false);

  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [folderPickerVisible, setFolderPickerVisible] = useState(false);
  const [duplicate, setDuplicate] = useState<Bookmark | null>(null);
  const [metadata, setMetadata] = useState<LinkMetadata | null>(null);
  const [metadataStatus, setMetadataStatus] = useState<
    "idle" | "loading" | "ready" | "unavailable"
  >("idle");
  const [duplicateHint, setDuplicateHint] = useState<Bookmark | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const titleEditedRef = useRef(false);
  const lastDestinationRef = useRef<string | null>(null);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => {
      setKeyboardOpen(true);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardOpen(false);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!active) {
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      dismissKeyboard(
        urlInputRef.current,
        titleInputRef.current,
        noteInputRef.current
      );
      return;
    }
    if (sharedUrlParam) {
      return;
    }
    focusTimerRef.current = setTimeout(() => {
      focusTimerRef.current = null;
      if (activeRef.current) {
        urlInputRef.current?.focus();
      }
    }, embedded ? 260 : 200);
    return () => {
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, [active, embedded, sharedUrlParam]);

  useEffect(() => {
    if (!sharedUrlParam || handledSharedUrl.current === sharedUrlParam) {
      return;
    }

    const validation = validateHttpUrl(sharedUrlParam);
    if (!validation.valid) {
      return;
    }

    handledSharedUrl.current = sharedUrlParam;
    setUrl(validation.url);
    setUrlError(null);
  }, [sharedUrlParam]);

  useEffect(() => {
    // A new destination gets a fresh title; only edits made after this point
    // should block metadata enrichment. Whitespace-only edits do not change
    // the destination and must preserve the user's title.
    const validation = validateHttpUrl(url);
    const nextDestination = validation.valid ? validation.url : url.trim();
    if (lastDestinationRef.current === nextDestination) {
      return;
    }
    lastDestinationRef.current = nextDestination;
    titleEditedRef.current = false;
  }, [url]);

  useEffect(() => {
    const validation = validateHttpUrl(url);

    if (!validation.valid) {
      setMetadata(null);
      setMetadataStatus("idle");
      return;
    }

    let cancelled = false;
    setMetadataStatus("loading");

    const timer = setTimeout(() => {
      void fetchLinkMetadata(validation.url)
        .then((result) => {
          if (cancelled) {
            return;
          }

          setMetadata(result);
          setMetadataStatus("ready");

          if (!titleEditedRef.current) {
            setTitle(result.title ?? validation.domain);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setMetadata(null);
            setMetadataStatus("unavailable");
          }
        });
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url]);

  const parsedUrl = validateHttpUrl(url);
  const parsedUrlValue = parsedUrl.valid ? parsedUrl.url : null;
  const previewDomain = parsedUrl.valid ? parsedUrl.domain : null;
  const hasUrl = url.trim().length > 0;
  const showPreview = parsedUrl.valid || metadataStatus !== "idle";

  useEffect(() => {
    let cancelled = false;
    setDuplicateHint(null);
    if (!parsedUrlValue) {
      return;
    }
    const targetUrl = parsedUrlValue;
    const timer = setTimeout(() => {
      void findBookmarkByUrl(targetUrl)
        .then((existing) => {
          if (!cancelled) {
            setDuplicateHint(existing);
          }
        })
        .catch(() => undefined);
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [parsedUrlValue]);

  const previewTitle = title.trim() || previewDomain || "Your saved link";
  const selectedFolder = folders.find((folder) => folder.id === folderId);
  const folderLabel = selectedFolder?.name ?? "Uncategorized";
  const metadataMessage =
    metadataStatus === "loading"
      ? "Fetching preview…"
      : metadataStatus === "ready"
        ? previewDomain ?? "Preview ready"
        : metadataStatus === "unavailable"
          ? `${previewDomain ?? "Link"} · preview unavailable`
          : previewDomain ?? "Preview pending";

  const isAmoled = amoled && isDark;
  // Match outlined input cutout/label background exactly to the parent surface.
  const fieldContainerColor = embedded
    ? theme.colors.surfaceContainerHigh
    : theme.colors.background;
  const cardBorderColor = isAmoled
    ? "rgba(255, 255, 255, 0.11)"
    : theme.colors.outlineVariant;
  const cardSurfaceColor = embedded
    ? theme.colors.surfaceContainer
    : isAmoled
      ? theme.colors.surfaceContainer
      : theme.colors.surface;
  const helperColor = theme.colors.onSurfaceVariant;

  const handlePaste = () => {
    void Clipboard.getStringAsync()
      .then((text) => {
        const trimmed = text.trim();
        const validation = validateHttpUrl(trimmed);
        if (!validation.valid) {
          setUrlError("The clipboard does not contain a valid link.");
          return;
        }
        haptics.light();
        setUrl(validation.url);
        setUrlError(null);
        urlInputRef.current?.focus();
      })
      .catch(() => setUrlError("The clipboard could not be read."));
  };

  const handleClearUrl = () => {
    setUrl("");
    setUrlError(null);
    urlInputRef.current?.focus();
  };

  const performSave = async (allowDuplicate: boolean) => {
    const validation = validateHttpUrl(url);
    if (!validation.valid) {
      setUrlError(validation.message);
      return;
    }

    setUrlError(null);
    setSaveError(null);
    setSaving(true);

    try {
      if (!allowDuplicate) {
        const existing = await findBookmarkByUrl(validation.url);
        if (existing) {
          setDuplicate(existing);
          return;
        }
      }

      const saved = await createBookmark({
        originalUrl: validation.url,
        canonicalUrl: metadata?.canonicalUrl ?? null,
        title: title.trim() || validation.domain,
        titleIsUserEdited: titleEditedRef.current,
        description: metadata?.description ?? null,
        note: note.trim() || null,
        folderId,
        sourceName: metadata?.siteName ?? validation.domain,
        domain: validation.domain,
        previewStatus: previewStatusFor(metadataStatus, metadata),
      });

      void enrichBookmarkPreview(saved.id, metadata?.imageUrl ?? null);
      void cacheArticleInBackground(saved.id);
      emitBookmarkChanged(saved.id);
      haptics.success();
      appSnackbar.show("Link saved");
      if (onSaved) {
        onSaved(folderId);
        return;
      }

      if (folderId) {
        router.replace({
          pathname: "/folders/[folderId]",
          params: { folderId },
        });
      } else {
        router.replace("/bookmarks/uncategorized");
      }
    } catch (error) {
      console.warn("Could not save the link.", error);
      setSaveError("Could not save this link. Your library was not changed.");
    } finally {
      setSaving(false);
    }
  };

  const Container = embedded ? View : Screen;
  const footerBottomPadding = embedded
    ? keyboardOpen
      ? spacing[3]
      : Math.max(insets.bottom, spacing[3])
    : insets.bottom + spacing[3] + (keyboardOpen ? 0 : audioInset);

  return (
    <Container style={embedded ? styles.flex : undefined}>
      {!embedded ? (
        <View style={styles.headerRow}>
          <IconButton icon="close" label="Cancel" onPress={() => navigateBack(router)} />
          <MaterialCommunityIcons
            name="link-variant"
            size={22}
            color={theme.colors.onSurfaceVariant}
          />
          <AppText variant="headlineMedium" accessibilityRole="header" style={styles.title}>
            Save link
          </AppText>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.intro}>
            {embedded ? (
              <AppText variant="titleLarge" style={styles.sheetTitle} accessibilityRole="header">
                Save link
              </AppText>
            ) : null}
            <AppText variant="bodySmall" color={helperColor}>
              A little context makes it easier to find later.
            </AppText>
          </View>

          <View style={styles.urlFieldWrapper}>
            <View
              style={[
                styles.urlField,
                {
                  backgroundColor: fieldContainerColor,
                  borderColor: urlError
                    ? theme.colors.error
                    : urlFocused
                      ? theme.colors.primary
                      : cardBorderColor,
                  borderWidth: urlFocused || urlError ? 1.5 : 1,
                  borderRadius: theme.shapes.input,
                },
              ]}
            >
              <AppText
                variant="labelMedium"
                color={
                  urlError
                    ? theme.colors.error
                    : urlFocused
                      ? theme.colors.primary
                      : helperColor
                }
                style={[
                  styles.urlFloatingLabel,
                  { backgroundColor: fieldContainerColor },
                ]}
              >
                URL
              </AppText>

              <TextInput
                ref={urlInputRef}
                value={url}
                onChangeText={(value) => {
                  setUrl(value);
                  if (urlError) {
                    setUrlError(null);
                  }
                }}
                onFocus={() => setUrlFocused(true)}
                onBlur={() => setUrlFocused(false)}
                placeholder="https://example.com/article"
                placeholderTextColor={theme.colors.onSurfaceVariant}
                selectionColor={theme.colors.primary}
                cursorColor={theme.colors.primary}
                editable={active && !saving}
                showSoftInputOnFocus={active && !saving}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="URL"
                style={[styles.urlInput, { color: theme.colors.onSurface }]}
              />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={hasUrl ? "Clear URL" : "Paste link"}
                onPress={hasUrl ? handleClearUrl : handlePaste}
                android_ripple={{
                  color: isDark
                    ? "rgba(255, 255, 255, 0.14)"
                    : "rgba(0, 0, 0, 0.10)",
                  borderless: true,
                  radius: 21,
                }}
                style={styles.urlIconButton}
              >
                <MaterialCommunityIcons
                  name={hasUrl ? "close" : "content-paste"}
                  size={20}
                  color={
                    hasUrl
                      ? theme.colors.onSurfaceVariant
                      : theme.colors.primary
                  }
                />
              </Pressable>
            </View>

            {urlError ? (
              <AppText
                variant="bodySmall"
                color={theme.colors.error}
                style={styles.urlError}
                accessibilityLiveRegion="polite"
              >
                {urlError}
              </AppText>
            ) : null}
          </View>

          {duplicateHint ? (
            <AppText
              variant="bodySmall"
              color={theme.colors.primary}
              accessibilityLiveRegion="polite"
            >
              Already saved as “{duplicateHint.title}”.
            </AppText>
          ) : null}

          {showPreview ? (
            <Animated.View
              entering={reduceMotion ? undefined : FadeInDown.duration(180)}
              style={[
                styles.previewCard,
                {
                  backgroundColor: cardSurfaceColor,
                  borderColor: embedded ? "transparent" : cardBorderColor,
                  borderWidth: embedded ? 0 : 1,
                  borderRadius: embedded ? 20 : 16,
                },
              ]}
            >
              <View
                style={[
                  styles.previewThumb,
                  { backgroundColor: theme.colors.primaryContainer },
                ]}
              >
                <MaterialCommunityIcons
                  name="link-variant"
                  size={24}
                  color={theme.colors.primary}
                />
                {metadata?.imageUrl ? (
                  <Image
                    source={{ uri: metadata.imageUrl }}
                    style={previewImageStyle}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    accessible={false}
                  />
                ) : null}
              </View>

              <View style={styles.previewCopy}>
                <AppText variant="titleSmall" numberOfLines={2}>
                  {previewTitle}
                </AppText>
                <AppText
                  variant="bodySmall"
                  color={theme.colors.onSurfaceVariant}
                  numberOfLines={1}
                >
                  {metadataMessage}
                </AppText>
              </View>
            </Animated.View>
          ) : null}

          <TextField
            inputRef={titleInputRef}
            label="Title (optional)"
            value={title}
            onChangeText={(value) => {
              setTitle(value);
              titleEditedRef.current = true;
            }}
            placeholder="A short, recognizable title"
            containerColor={fieldContainerColor}
            editable={active && !saving}
          />

          <TextField
            inputRef={noteInputRef}
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            placeholder="Why are you saving this?"
            containerColor={fieldContainerColor}
            multiline
            editable={active && !saving}
          />

          <View style={styles.folderSection}>
            <AppText variant="bodySmall" color={helperColor}>
              Save to folder
            </AppText>

            <ScalePressable
              accessibilityRole="button"
              accessibilityLabel={`Save to folder: ${folderLabel}`}
              onPress={() => setFolderPickerVisible(true)}
              scaleTo={0.99}
              style={[
                styles.folderRow,
                {
                  backgroundColor: cardSurfaceColor,
                  borderColor: embedded ? "transparent" : cardBorderColor,
                  borderWidth: embedded ? 0 : 1,
                  borderRadius: embedded ? 22 : 20,
                },
              ]}
            >
              <View
                style={[
                  styles.folderTile,
                  { backgroundColor: theme.colors.primaryContainer },
                ]}
              >
                <MaterialCommunityIcons
                  name="folder"
                  size={20}
                  color={theme.colors.onPrimaryContainer}
                />
              </View>
              <AppText variant="titleSmall" style={styles.folderName}>
                {folderLabel}
              </AppText>
              <MaterialCommunityIcons
                name="chevron-right"
                size={22}
                color={theme.colors.onSurfaceVariant}
              />
            </ScalePressable>
          </View>

          {saveError ? (
            <AppText
              variant="bodySmall"
              color={theme.colors.error}
              accessibilityLiveRegion="polite"
            >
              {saveError}
            </AppText>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.footer,
            {
              backgroundColor: fieldContainerColor,
              borderTopColor: cardBorderColor,
              paddingBottom: footerBottomPadding,
            },
          ]}
        >
          <Button
            label="Save link"
            onPress={() => {
              void performSave(false);
            }}
            loading={saving}
            disabled={saving || !hasUrl}
          />
        </View>
      </KeyboardAvoidingView>

      <FolderPickerDialog
        visible={folderPickerVisible}
        folders={folders}
        selectedFolderId={folderId}
        onSelect={setFolderId}
        onClose={() => setFolderPickerVisible(false)}
      />

      <AppDialog
        visible={duplicate !== null}
        onRequestClose={() => setDuplicate(null)}
        icon="bookmark-check-outline"
        tone="accent"
        title="Already in Paperclip"
        description={
          duplicate
            ? `“${duplicate.title}” is already saved. You can keep another copy if you want.`
            : undefined
        }
        actions={
          <>
            <Button
              label="Open existing"
              variant="tonal"
              onPress={() => {
                if (!duplicate) {
                  return;
                }
                const existing = duplicate;
                setDuplicate(null);
                onRequestClose?.();
                void openBookmarkDestination(existing, router);
              }}
            />
            <Button
              label="Save another copy"
              variant="tonal"
              onPress={() => {
                setDuplicate(null);
                void performSave(true);
              }}
            />
            <Button
              label="Cancel"
              variant="subtle"
              onPress={() => setDuplicate(null)}
            />
          </>
        }
      />
    </Container>
  );
}

function previewStatusFor(
  status: "idle" | "loading" | "ready" | "unavailable",
  metadata: LinkMetadata | null
): PreviewStatus {
  if (status === "idle" || status === "loading") {
    return "pending";
  }
  if (metadata && (metadata.title || metadata.description)) {
    return "partial";
  }
  return "unavailable";
}
