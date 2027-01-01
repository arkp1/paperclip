import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ComponentType,
  type Ref,
} from "react";
import {
  BackHandler,
  Platform,
  Share,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { scheduleAfterTransition } from "@/shared/utils/scheduleAfterTransition";
import * as Clipboard from "expo-clipboard";
import { isLoaded } from "expo-font";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  WebView as RawWebView,
  type WebViewMessageEvent,
  type WebViewProps,
} from "react-native-webview";

import { moveBookmark } from "@/features/bookmarks/data/bookmarkRepository";
import { openBookmarkInBrowser } from "@/features/bookmarks/utils/openBookmarkDestination";
import { deleteBookmarkWithAssets } from "@/features/bookmarks/services/previewService";
import { usePrivateSpaceSession } from "@/core/security/privateSpaceSession";
import { usePrivateScreenCapture } from "@/core/security/usePrivateScreenCapture";
import {
  getBookmarkPrivacy,
  isVaultBookmark,
} from "@/core/database/privateVaultRepository";
import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import { FolderPickerContent } from "@/features/folders/components/FolderPickerDialog";
import { getAllFolders } from "@/features/folders/data/folderRepository";
import type { Folder } from "@/features/folders/types";
import { ReaderActionMenu } from "@/features/reader/components/ReaderActionMenu";
import { ReaderAnnotationSheet } from "@/features/reader/components/ReaderAnnotationSheet";
import { ReaderHighlightToolbar } from "@/features/reader/components/ReaderHighlightToolbar";
import { ReaderImageViewer } from "@/features/reader/components/ReaderImageViewer";
import { ReaderSearchBar } from "@/features/reader/components/ReaderSearchBar";
import { ReaderSettingsSheet } from "@/features/reader/components/ReaderSettingsSheet";
import { WebViewArticleExtractor } from "@/features/reader/components/WebViewArticleExtractor";
import { useReaderAudio } from "@/features/reader/audio/ReaderAudioProvider";
import { useArticleReader } from "@/features/reader/hooks/useArticleReader";
import { navigateBack } from "@/shared/navigation/navigateBack";
import {
  readerFontFamily,
  readerLineHeightMultiplier,
  readerPalette,
  useReaderPreferences,
} from "@/features/reader/hooks/useReaderPreferences";
import type { ArticleBlock } from "@/features/reader/services/articleService";
import {
  blockAnnotationKey,
  contentAnnotationKey,
  loadAnnotations,
  saveAnnotations,
  type HighlightColor,
  type ReaderAnnotation,
} from "@/features/reader/services/annotationService";
import {
  loadReadingProgress,
  saveReadingProgress,
} from "@/features/reader/services/readingProgressService";
import { stableBlockKey } from "@/features/reader/utils/paginate";
import {
  buildReaderAnnotateModeScript,
  buildReaderApplyHighlightsScript,
  buildReaderClearSelectionScript,
  buildReaderClearTtsHighlightScript,
  buildReaderCommitHighlightScript,
  buildReaderDocumentHtml,
  buildReaderFollowTtsScript,
  buildReaderJumpToTopScript,
  buildReaderRecolorHighlightScript,
  buildReaderRemoveHighlightScript,
  buildReaderSearchScript,
  buildReaderSetTtsHighlightScript,
  buildReaderUpdatePrefsScript,
  isVideoMediaUrl,
  type ReaderWebViewBlock,
} from "@/features/reader/utils/readerWebViewHtml";
import { AppDialog } from "@/shared/ui/AppDialog";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { IconButton } from "@/shared/ui/IconButton";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { LoadingState } from "@/shared/ui/LoadingState";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { haptics } from "@/shared/utils/haptics";
import { Screen } from "@/shared/ui/Screen";
import { appAlert as Alert } from "@/shared/ui/appAlert";
import { appSnackbar } from "@/shared/ui/appSnackbar";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { openExternalUrl } from "@/shared/utils/openExternalUrl";
import { styles } from "@/styles/features/reader/ReaderScreen.styles";
import { hexToRgba, mixHex, spacing, useTheme } from "@/theme";

const WEBVIEW_ORIGIN_WHITELIST = ["*"];

type WebViewHandle = { injectJavaScript: (script: string) => void };
type RenderProcessGoneProps = {
  onRenderProcessGone?: (event: { nativeEvent?: { didCrash?: boolean } }) => void;
};
const WebView = RawWebView as unknown as ComponentType<
  WebViewProps & RenderProcessGoneProps & { ref?: Ref<WebViewHandle> }
>;

type ReaderScreenProps = {
  bookmarkId: string;
  previewTitle?: string;
  previewDomain?: string;
};

type PendingWebViewSelection = {
  text: string;
  trimmedText: string;
  blockKey: string;
  legacyKey: string;
  startOffset?: number;
  endOffset?: number;
  globalStartOffset?: number;
  globalEndOffset?: number;
};

type ReaderWebViewMessage =
  | {
      type: "ready";
      mode: "pages" | "scroll";
      currentPage: number;
      totalPages: number;
      progress: number;
      scrollTop: number;
      maxScroll: number;
    }
  | {
      type: "layout";
      mode: "pages" | "scroll";
      currentPage: number;
      totalPages: number;
      progress: number;
      scrollTop: number;
      maxScroll: number;
    }
  | {
      type: "pageChange";
      currentPage: number;
      totalPages: number;
      progress: number;
    }
  | {
      type: "scroll";
      mode: "scroll";
      progress: number;
      scrollTop: number;
      maxScroll: number;
    }
  | {
      type: "selectionChange";
      hasSelection: boolean;
      text?: string;
      trimmedText?: string;
      blockKey?: string;
      legacyKey?: string;
      startOffset?: number;
      endOffset?: number;
      globalStartOffset?: number;
      globalEndOffset?: number;
    }
  | { type: "selectionClear" }
  | { type: "bodyTap" }
  | { type: "toggleFullscreen" }
  | { type: "toggleChrome" }
  | { type: "link"; url: string }
  | { type: "highlightTap"; id: string }
  | { type: "imageTap"; src: string; alt: string }
  | { type: "blockTap"; blockKey: string; legacyKey: string }
  | { type: "searchResults"; count: number; activeIndex: number }
  | { type: "ttsFollowState"; paused: boolean }
  | { type: "ttsFollowArrived"; arrived: boolean; currentPage: number; totalPages: number };

/**
 * Distraction-free offline article reader powered by a local WebView renderer
 * for true Android draggable text selection, exact partial highlights, crisp
 * CSS horizontal pagination, and zero-reload typography updates.
 */
export function ReaderScreen({
  bookmarkId,
  previewTitle: _previewTitle,
  previewDomain: _previewDomain,
}: ReaderScreenProps) {
  const router = useRouter();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [ttsFollowPaused, setTtsFollowPaused] = useState(false);
  const [ttsFollowPending, setTtsFollowPending] = useState(false);

  // Defer heavy article/SQLite reads and native WebView inflation until the
  // navigation push transition finishes so frame 1 paints the clean Reader shell.
  const [transitionReady, setTransitionReady] = useState(false);
  useEffect(() => {
    setTransitionReady(false);
    let settled = false;
    const markReady = () => {
      if (!settled) {
        settled = true;
        setTransitionReady(true);
      }
    };
    const task = scheduleAfterTransition(markReady, 180);
    const fallback = setTimeout(markReady, 280);
    return () => {
      settled = true;
      task.cancel();
      clearTimeout(fallback);
    };
  }, [bookmarkId]);

  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenRef = useRef(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const chromeVisibleRef = useRef(true);

  const [pendingSelection, setPendingSelection] =
    useState<PendingWebViewSelection | null>(null);
  const pendingSelectionRef = useRef<PendingWebViewSelection | null>(null);
  pendingSelectionRef.current = pendingSelection;

  const [pendingColor, setPendingColor] = useState<HighlightColor>("yellow");
  const [lastHighlightColor, setLastHighlightColor] =
    useState<HighlightColor>("yellow");
  const [editingHighlightId, setEditingHighlightId] = useState<string | null>(
    null
  );
  const [selectionCopied, setSelectionCopied] = useState(false);
  const selectionCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const {
    preferences,
    setFont,
    setFontSize,
    setLineHeight,
    setParagraphSpacing,
    setWidth,
    setAlign,
    setBackground,
    setPaginate,
  } = useReaderPreferences({
    onBeforeErrorAlert: () => setSettingsVisible(false),
  });

  const [measuredViewport, setMeasuredViewport] = useState({
    width: 0,
    height: 0,
  });

  const webViewRef = useRef<WebViewHandle>(null);
  const webViewReadyRef = useRef(false);
  const webViewFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const webViewOpacity = useSharedValue(0);
  const [webViewCrashed, setWebViewCrashed] = useState(false);
  const [webViewReloadToken, setWebViewReloadToken] = useState(0);

  const topBarShown = !fullscreen && chromeVisible;
  const topBarProgress = useSharedValue(topBarShown ? 1 : 0);
  const footerProgressValue = useSharedValue(0);

  useEffect(() => {
    topBarProgress.value = reduceMotion
      ? topBarShown
        ? 1
        : 0
      : withTiming(topBarShown ? 1 : 0, {
          duration: 135,
          easing: Easing.out(Easing.cubic),
        });
  }, [reduceMotion, topBarProgress, topBarShown]);

  const topBarAnimatedStyle = useAnimatedStyle(() => ({
    opacity: topBarProgress.value,
    transform: [{ translateY: (1 - topBarProgress.value) * -14 }],
  }));

  const webViewFadeStyle = useAnimatedStyle(() => ({
    opacity: webViewOpacity.value,
  }));

  const footerFillAnimatedStyle = useAnimatedStyle(() => ({
    width: `${Math.max(0, Math.min(100, footerProgressValue.value * 100))}%`,
  }));

  const clearPendingSelection = useCallback((notifyWebView = false) => {
    if (selectionCopyTimerRef.current) {
      clearTimeout(selectionCopyTimerRef.current);
      selectionCopyTimerRef.current = null;
    }
    setSelectionCopied(false);
    pendingSelectionRef.current = null;
    setPendingSelection(null);
    if (notifyWebView) {
      webViewRef.current?.injectJavaScript(buildReaderClearSelectionScript());
    }
  }, []);

  const toggleChrome = useCallback(() => {
    if (fullscreenRef.current) {
      fullscreenRef.current = false;
      setFullscreen(false);
      chromeVisibleRef.current = true;
      setChromeVisible(true);
      return;
    }
    const next = !chromeVisibleRef.current;
    chromeVisibleRef.current = next;
    setChromeVisible(next);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const nextFullscreen = !fullscreenRef.current;
    fullscreenRef.current = nextFullscreen;
    chromeVisibleRef.current = !nextFullscreen;
    setChromeVisible(!nextFullscreen);
    setFullscreen(nextFullscreen);
  }, []);

  useEffect(() => {
    if (!fullscreen && !pendingSelection && !editingHighlightId) {
      return;
    }
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (pendingSelection) {
          clearPendingSelection(true);
          return true;
        }
        if (editingHighlightId) {
          setEditingHighlightId(null);
          return true;
        }
        if (fullscreen) {
          toggleFullscreen();
          return true;
        }
        return false;
      }
    );
    return () => subscription.remove();
  }, [
    clearPendingSelection,
    editingHighlightId,
    fullscreen,
    pendingSelection,
    toggleFullscreen,
  ]);

  const {
    bookmark,
    blocks,
    wordCount,
    status,
    errorMessage,
    extractionRun,
    reload,
    completeWebViewExtraction,
    failWebViewExtraction,
  } = useArticleReader(bookmarkId, transitionReady);
  const {
    track: audioTrack,
    speaking: audioSpeaking,
    activeChunk: audioActiveChunk,
    expanded: audioExpanded,
    play: playAudio,
    clear: clearAudio,
    setReaderFullscreen,
    setActiveReaderTheme,
  } = useReaderAudio();
  const palette = readerPalette(preferences.background);
  const requestedFontFamily = readerFontFamily(preferences.font);
  const fontFamily = isLoaded(requestedFontFamily)
    ? requestedFontFamily
    : preferences.font === "serif"
      ? Platform.select({ android: "serif", default: "serif" })
      : preferences.font === "mono"
        ? Platform.select({ android: "monospace", default: "monospace" })
        : requestedFontFamily;
  const lineHeightMultiplier = readerLineHeightMultiplier(
    preferences.font,
    preferences.lineHeight
  );

  const { isUnlocked } = usePrivateSpaceSession();
  const previousUnlocked = useRef(isUnlocked);
  const [bookmarkIsPrivate, setBookmarkIsPrivate] = useState(false);
  const [canOpenInBrowser, setCanOpenInBrowser] = useState(false);
  const capture = usePrivateScreenCapture(bookmarkIsPrivate);
  const captureBlocked = bookmarkIsPrivate && !capture.isReady;

  const menuTriggerRef = useRef<ComponentRef<typeof View>>(null);
  const [actionsVisible, setActionsVisible] = useState(false);
  const [actionsAnchor, setActionsAnchor] = useState<MenuAnchor | null>(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [moveVisible, setMoveVisible] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);

  const [pageIndex, setPageIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [readingProgress, setReadingProgress] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [progressHydrated, setProgressHydrated] = useState(false);
  const [progressReloadToken, setProgressReloadToken] = useState(0);

  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCursor, setSearchCursor] = useState(0);
  const [searchMatchCount, setSearchMatchCount] = useState(0);

  const [annotateMode, setAnnotateMode] = useState(false);
  const [annotations, setAnnotations] = useState<ReaderAnnotation[]>([]);
  const annotationsRef = useRef<ReaderAnnotation[]>([]);
  annotationsRef.current = annotations;
  const [annotationsStatus, setAnnotationsStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [annotationsReloadToken, setAnnotationsReloadToken] = useState(0);
  const [annotationWritePending, setAnnotationWritePending] = useState(false);
  const annotationWriteRef = useRef(false);
  const [annotationKey, setAnnotationKey] = useState<string | null>(null);
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(
    null
  );
  const [annotationVisible, setAnnotationVisible] = useState(false);
  const [viewerImage, setViewerImage] = useState<{
    src: string;
    alt: string;
  } | null>(null);

  const savedProgressRef = useRef<Awaited<
    ReturnType<typeof loadReadingProgress>
  > | null>(null);
  const lastSavedProgress = useRef(-1);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestProgress = useRef<{
    progress: number;
    offset: number;
    pageIndex: number;
    mode: "scroll" | "pages";
    completed: boolean;
  } | null>(null);

  const contentWidth =
    preferences.width === "narrow"
      ? Math.min(560, width - 80)
      : preferences.width === "wide"
        ? width - 16
        : Math.min(680, width - 48);
  const contentWidthStyle = {
    width: "100%" as const,
    maxWidth: Math.max(220, contentWidth),
    alignSelf: "center" as const,
  };

  useEffect(() => {
    return () => {
      if (selectionCopyTimerRef.current) {
        clearTimeout(selectionCopyTimerRef.current);
      }
      if (webViewFadeTimerRef.current) {
        clearTimeout(webViewFadeTimerRef.current);
      }
    };
  }, []);

  const keyedBlocks = useMemo(() => {
    const occurrences = new Map<string, number>();
    return blocks.map((block) => {
      const identity =
        block.type === "image"
          ? `image:${block.src}:${block.alt}`
          : block.type === "hr"
            ? "hr"
            : `${block.type}:${block.text}`;
      const occurrence = occurrences.get(identity) ?? 0;
      occurrences.set(identity, occurrence + 1);
      return {
        ...block,
        sourceKey: stableBlockKey(identity, occurrence),
      };
    });
  }, [blocks]);

  const webViewBlocks = useMemo<ReaderWebViewBlock[]>(() => {
    const result: ReaderWebViewBlock[] = [];
    for (const block of keyedBlocks) {
      const blockKey = block.sourceKey ?? blockAnnotationKey(block);
      if (block.type === "hr") {
        result.push({ type: "hr", blockKey });
      } else if (block.type === "image") {
        const localUri = block.localSrc
          ? resolvePreviewImageUri(block.localSrc)
          : null;
        const resolvedSrc = localUri ?? block.src;
        result.push({
          type: "image",
          src: resolvedSrc,
          fallbackSrc: localUri && localUri !== block.src ? block.src : undefined,
          poster: block.poster,
          mediaType:
            block.mediaType ??
            (isVideoMediaUrl(resolvedSrc) || isVideoMediaUrl(block.src)
              ? "video"
              : "image"),
          alt: block.alt,
          caption: block.caption,
          captionHtml: block.captionHtml,
          blockKey,
        });
      } else if (block.type === "list") {
        result.push({
          type: "list",
          ordered: block.ordered,
          items: block.items,
          text: block.text,
          blockKey,
          legacyKey: contentAnnotationKey(block),
        });
      } else if (block.type === "code") {
        result.push({
          type: "code",
          text: block.text,
          blockKey,
          legacyKey: contentAnnotationKey(block),
        });
      } else {
        result.push({
          type: block.type,
          text: block.text,
          html: block.html,
          level: block.level,
          blockKey,
          legacyKey: contentAnnotationKey(block),
        });
      }
    }

    // Fallback to the bookmark's card preview image/cinemagraph when the
    // cached article has no leading hero visual, avoiding duplicates.
    const previewUri = bookmark?.previewImagePath
      ? resolvePreviewImageUri(bookmark.previewImagePath)
      : null;
    if (previewUri) {
      const firstIsMedia = result[0]?.type === "image";
      const previewFile = previewUri.split("?")[0]?.split("/").pop() ?? "";
      const alreadyPresent = result.some((item) => {
        if (item.type !== "image") {
          return false;
        }
        if (item.src === previewUri || item.fallbackSrc === previewUri || item.poster === previewUri) {
          return true;
        }
        if (previewFile && (item.src.endsWith(previewFile) || item.fallbackSrc?.endsWith(previewFile))) {
          return true;
        }
        return false;
      });
      if (!firstIsMedia && !alreadyPresent) {
        result.unshift({
          type: "image",
          src: previewUri,
          mediaType: isVideoMediaUrl(previewUri) ? "video" : "image",
          alt: "Article image",
          blockKey: "hero-bookmark-preview",
        });
      }
    }
    return result;
  }, [bookmark?.previewImagePath, keyedBlocks]);

  const blockTextByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const block of keyedBlocks) {
      if (block.type !== "image" && block.type !== "hr") {
        const key = block.sourceKey ?? blockAnnotationKey(block);
        map.set(key, block.text);
        map.set(contentAnnotationKey(block), block.text);
      }
    }
    return map;
  }, [keyedBlocks]);

  const displayProgress = completed
    ? 1
    : preferences.paginate && totalPages > 0
      ? Math.max(0, Math.min(1, (pageIndex + 1) / totalPages))
      : readingProgress;

  useEffect(() => {
    footerProgressValue.value = reduceMotion
      ? displayProgress
      : withTiming(displayProgress, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
        });
  }, [displayProgress, footerProgressValue, reduceMotion]);

  const editingAnnotation = useMemo(() => {
    if (!editingHighlightId) {
      return null;
    }
    return (
      annotations.find((item) => item.id === editingHighlightId) ?? null
    );
  }, [annotations, editingHighlightId]);

  const activeAnnotation = useMemo(() => {
    if (activeAnnotationId) {
      return annotations.find((item) => item.id === activeAnnotationId) ?? null;
    }
    if (annotationKey) {
      return annotations.find((item) => item.blockKey === annotationKey) ?? null;
    }
    return null;
  }, [activeAnnotationId, annotationKey, annotations]);

  const speechBlocks = useMemo(
    () =>
      keyedBlocks
        .filter(
          (block): block is Extract<ArticleBlock, { text: string }> & { sourceKey: string } =>
            block.type !== "image" && block.type !== "hr"
        )
        .map((block) => ({
          text: block.type === "list"
            ? block.items.map((item) => item.text).join(". ")
            : block.text,
          blockKey: block.sourceKey ?? blockAnnotationKey(block),
        })),
    [keyedBlocks]
  );

  const speechParagraphs = useMemo(
    () => speechBlocks.map((block) => block.text),
    [speechBlocks]
  );

  const { ttsAccentBg, ttsAccentBorder } = useMemo(() => {
    const base = theme.colors.primary;
    switch (preferences.background) {
      case "black": {
        const tinted = mixHex(base, "#FFFFFF", 0.14);
        return {
          ttsAccentBg: hexToRgba(tinted, 0.34),
          ttsAccentBorder: hexToRgba(tinted, 0.82),
        };
      }
      case "grey": {
        const tinted = mixHex(base, "#FFFFFF", 0.1);
        return {
          ttsAccentBg: hexToRgba(tinted, 0.3),
          ttsAccentBorder: hexToRgba(tinted, 0.72),
        };
      }
      case "sepia":
        return {
          ttsAccentBg: hexToRgba(base, 0.26),
          ttsAccentBorder: hexToRgba(base, 0.62),
        };
      case "white":
      default:
        return {
          ttsAccentBg: hexToRgba(base, 0.22),
          ttsAccentBorder: hexToRgba(base, 0.62),
        };
    }
  }, [preferences.background, theme.colors.primary]);
  const ttsBottomPadding = audioTrack ? 72 : 0;
  const isSpeakingThisArticle =
    audioTrack?.id === bookmarkId && audioSpeaking;

  // Keep Reader theme synced with the floating player card & Voice Picker; clear on exit.
  useEffect(() => {
    const mapped =
      preferences.background === "black"
        ? "amoled"
        : preferences.background === "grey"
          ? "dark"
          : preferences.background === "sepia"
            ? "sepia"
            : "light";
    setActiveReaderTheme(mapped);
  }, [preferences.background, setActiveReaderTheme]);
  useEffect(() => {
    return () => {
      setActiveReaderTheme(null);
    };
  }, [setActiveReaderTheme]);

  // Keep Reader fullscreen state synced with the floating mini-player host.
  useEffect(() => {
    setReaderFullscreen(fullscreen);
  }, [fullscreen, setReaderFullscreen]);
  useEffect(() => {
    return () => {
      setReaderFullscreen(false);
    };
  }, [setReaderFullscreen]);

  const startListening = useCallback(() => {
    if (!bookmark) {
      return;
    }
    const coverUri =
      !bookmarkIsPrivate && bookmark.previewImagePath
        ? resolvePreviewImageUri(bookmark.previewImagePath)
        : null;
    setTtsFollowPaused(false);
    playAudio({
      id: bookmark.id,
      title: bookmark.title,
      domain: bookmark.domain ?? "",
      coverUri,
      paragraphs: speechParagraphs,
      blocks: speechBlocks,
      isPrivate: bookmarkIsPrivate,
      initialProgress: readingProgress,
    });
  }, [
    bookmark,
    bookmarkIsPrivate,
    playAudio,
    readingProgress,
    speechBlocks,
    speechParagraphs,
  ]);

  // Load annotations
  useEffect(() => {
    let active = true;
    setAnnotationsStatus("loading");
    void loadAnnotations(bookmarkId)
      .then((next) => {
        if (active) {
          setAnnotations(next);
          setAnnotationsStatus("ready");
          if (webViewReadyRef.current) {
            webViewRef.current?.injectJavaScript(
              buildReaderApplyHighlightsScript(next)
            );
          }
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setAnnotationsStatus("error");
        }
        console.warn("Could not load reader annotations.", error);
      });
    return () => {
      active = false;
    };
  }, [bookmarkId, annotationsReloadToken]);

  const isCrashReloadRef = useRef(false);

  // Reset state on bookmark change (must NOT run on progress-only retries).
  useEffect(() => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    latestProgress.current = null;
    lastSavedProgress.current = -1;
    savedProgressRef.current = null;
    isCrashReloadRef.current = false;
    webViewReadyRef.current = false;
    webViewOpacity.value = 0;
    setWebViewCrashed(false);
    setAnnotations([]);
    setAnnotationsStatus("loading");
    setAnnotationVisible(false);
    setAnnotationKey(null);
    setActiveAnnotationId(null);
    setEditingHighlightId(null);
    setAnnotateMode(false);
    clearPendingSelection(false);
    setViewerImage(null);
    setSearchVisible(false);
    setSearchQuery("");
    setSearchCursor(0);
    setSearchMatchCount(0);
    setProgressHydrated(false);
    setReadingProgress(0);
    setPageIndex(0);
    setTotalPages(1);
    setCompleted(false);
    setChromeVisible(true);
    chromeVisibleRef.current = true;
    fullscreenRef.current = false;
    setFullscreen(false);
  }, [bookmarkId, clearPendingSelection, webViewOpacity]);

  // Hydrate reading progress (safe to retry independently without resetting annotations).
  useEffect(() => {
    let active = true;
    void loadReadingProgress(bookmarkId)
      .then((progress) => {
        if (!active) {
          return;
        }
        savedProgressRef.current = progress;
        setReadingProgress(progress.progress);
        setCompleted(progress.completed);
        setProgressHydrated(true);
      })
      .catch((error: unknown) => {
        console.warn("Could not load reading progress.", error);
        if (active) {
          setProgressHydrated(true);
          Alert.alert(
            "Reading position unavailable",
            "Your saved position could not be loaded. Reading can continue, but the position was not restored.",
            [
              { text: "Continue", style: "cancel" },
              {
                text: "Retry",
                onPress: () => setProgressReloadToken((token) => token + 1),
              },
            ]
          );
        }
      });
    return () => {
      active = false;
    };
  }, [bookmarkId, progressReloadToken]);

  // Save reading progress on exit
  useEffect(() => {
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
      }
      if (latestProgress.current) {
        void saveReadingProgress(bookmarkId, {
          ...latestProgress.current,
          updatedAt: Date.now(),
        }).catch((error: unknown) => {
          console.warn("Could not save reading progress on exit.", error);
        });
      }
    };
  }, [bookmarkId]);

  const persistProgress = useCallback(
    (
      progress: number,
      offset: number,
      index: number,
      mode: "scroll" | "pages",
      isCompleted = completed,
      force = false
    ) => {
      if (
        !force &&
        Math.abs(progress - lastSavedProgress.current) < 0.004 &&
        !isCompleted
      ) {
        return;
      }
      lastSavedProgress.current = progress;
      latestProgress.current = {
        progress,
        offset,
        pageIndex: index,
        mode,
        completed: isCompleted,
      };
      void saveReadingProgress(bookmarkId, {
        progress,
        offset,
        pageIndex: index,
        mode,
        completed: isCompleted,
        updatedAt: Date.now(),
      }).catch((error: unknown) => {
        console.warn("Could not save reading progress.", error);
      });
    },
    [bookmarkId, completed]
  );

  // Build initial HTML ONLY when the article content / hydration / viewport is ready.
  // Never depend on `preferences` so TT updates mutate CSS vars without reloading.
  const canBuildHtml =
    transitionReady &&
    status === "ready" &&
    progressHydrated &&
    annotationsStatus !== "loading" &&
    measuredViewport.width > 0 &&
    measuredViewport.height > 0 &&
    bookmark !== null;

  const htmlSeedRef = useRef<{
    signature: string;
    html: string;
  } | null>(null);

  const contentSignature = `${bookmarkId}|${extractionRun}|${webViewReloadToken}|${bookmark?.title ?? ""}|${webViewBlocks.length}`;

  const readerHtml = useMemo(() => {
    if (!canBuildHtml || !bookmark) {
      return null;
    }
    if (
      htmlSeedRef.current &&
      htmlSeedRef.current.signature === contentSignature
    ) {
      return htmlSeedRef.current.html;
    }
    const saved =
      isCrashReloadRef.current && latestProgress.current
        ? latestProgress.current
        : savedProgressRef.current;
    isCrashReloadRef.current = false;
    const html = buildReaderDocumentHtml({
      title: bookmark.title,
      domain: bookmark.domain ?? "",
      wordCount,
      blocks: webViewBlocks,
      style: {
        background: preferences.background,
        font: preferences.font,
        fontSize: preferences.fontSize,
        lineHeightMultiplier,
        paragraphSpacing: preferences.paragraphSpacing,
        width: preferences.width,
        align: preferences.align,
        paginate: preferences.paginate,
        viewportWidth: measuredViewport.width,
        viewportHeight: measuredViewport.height,
        safeBottom: insets.bottom,
        ttsAccentBg,
        ttsAccentBorder,
        ttsBottomPadding,
      },
      highlights: annotationsRef.current,
      initialProgress: saved?.progress ?? 0,
      initialOffset: saved?.offset ?? 0,
      initialPageIndex: saved?.pageIndex ?? 0,
      initialMode: saved?.mode ?? (preferences.paginate ? "pages" : "scroll"),
      searchQuery: "",
      reduceMotion,
    });
    htmlSeedRef.current = { signature: contentSignature, html };
    webViewReadyRef.current = false;
    webViewOpacity.value = 0;
    return html;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canBuildHtml, contentSignature]);

  // Safety fade fallback so WebView can never remain invisible
  useEffect(() => {
    if (!readerHtml) {
      return;
    }
    if (webViewFadeTimerRef.current) {
      clearTimeout(webViewFadeTimerRef.current);
    }
    webViewFadeTimerRef.current = setTimeout(() => {
      webViewFadeTimerRef.current = null;
      if (!webViewReadyRef.current) {
        webViewReadyRef.current = true;
        webViewOpacity.value = reduceMotion
          ? 1
          : withTiming(1, {
              duration: 85,
              easing: Easing.out(Easing.cubic),
            });
      }
    }, 700);
    return () => {
      if (webViewFadeTimerRef.current) {
        clearTimeout(webViewFadeTimerRef.current);
        webViewFadeTimerRef.current = null;
      }
    };
  }, [readerHtml, reduceMotion, webViewOpacity]);

  // Strictly memoize WebView source, style, and containerStyle so selection/page
  // state updates never pass new prop references that disrupt Android Chromium handles.
  const webViewSource = useMemo(
    () => (readerHtml ? { html: readerHtml, baseUrl: "file:///" } : null),
    [readerHtml]
  );
  const webViewStyle = useMemo(
    () => ({ flex: 1, backgroundColor: palette.background }),
    [palette.background]
  );
  const webViewContainerStyle = useMemo(
    () => ({ backgroundColor: palette.background }),
    [palette.background]
  );

  // Live TT & viewport CSS updates without reloading or flashing the WebView
  useEffect(() => {
    if (
      !webViewReadyRef.current ||
      !readerHtml ||
      measuredViewport.width <= 0 ||
      pendingSelectionRef.current
    ) {
      return;
    }
    const script = buildReaderUpdatePrefsScript({
      background: preferences.background,
      font: preferences.font,
      fontSize: preferences.fontSize,
      lineHeightMultiplier,
      paragraphSpacing: preferences.paragraphSpacing,
      width: preferences.width,
      align: preferences.align,
      paginate: preferences.paginate,
      viewportWidth: measuredViewport.width,
      viewportHeight: measuredViewport.height,
      safeBottom: insets.bottom,
      ttsAccentBg,
      ttsAccentBorder,
      ttsBottomPadding,
    });
    webViewRef.current?.injectJavaScript(script);
  }, [
    insets.bottom,
    lineHeightMultiplier,
    measuredViewport.height,
    measuredViewport.width,
    preferences.align,
    preferences.background,
    preferences.font,
    preferences.fontSize,
    preferences.paginate,
    preferences.paragraphSpacing,
    preferences.width,
    readerHtml,
    ttsAccentBg,
    ttsAccentBorder,
    ttsBottomPadding,
  ]);

  // Sync live spoken-sentence highlighting into WebView (isolated from user highlights).
  useEffect(() => {
    if (!webViewReadyRef.current || !readerHtml || pendingSelectionRef.current) {
      return;
    }
    if (audioTrack?.id === bookmarkId && audioSpeaking && audioActiveChunk) {
      webViewRef.current?.injectJavaScript(
        buildReaderSetTtsHighlightScript({
          blockKey: audioActiveChunk.sourceBlockKey,
          snippet: audioActiveChunk.sourceSnippet || audioActiveChunk.text,
          accentBg: ttsAccentBg,
          accentBorder: ttsAccentBorder,
          autoScroll: !ttsFollowPaused,
        })
      );
      return;
    }
    // Reset follow flag only when TTS stops; never clear while actively following/paused-waiting.
    if (audioTrack?.id !== bookmarkId || !audioSpeaking) {
      setTtsFollowPaused(false);
      setTtsFollowPending(false);
    }
    webViewRef.current?.injectJavaScript(buildReaderClearTtsHighlightScript());
  }, [
    audioActiveChunk,
    audioSpeaking,
    audioTrack?.id,
    bookmarkId,
    readerHtml,
    ttsAccentBg,
    ttsAccentBorder,
    ttsFollowPaused,
  ]);

  // Sync annotateMode into WebView
  useEffect(() => {
    if (!webViewReadyRef.current || !readerHtml || pendingSelectionRef.current) {
      return;
    }
    webViewRef.current?.injectJavaScript(
      buildReaderAnnotateModeScript(annotateMode)
    );
  }, [annotateMode, readerHtml]);

  // Sync in-article search into WebView
  useEffect(() => {
    if (!webViewReadyRef.current || !readerHtml || pendingSelectionRef.current) {
      return;
    }
    setSearchCursor(0);
    webViewRef.current?.injectJavaScript(
      buildReaderSearchScript(searchVisible ? searchQuery : "", 0)
    );
  }, [readerHtml, searchQuery, searchVisible]);

  const navigateSearch = (direction: -1 | 1) => {
    if (searchMatchCount <= 0) {
      return;
    }
    const next =
      (searchCursor + direction + searchMatchCount) % searchMatchCount;
    setSearchCursor(next);
    webViewRef.current?.injectJavaScript(
      buildReaderSearchScript(searchQuery, next)
    );
  };

  const revealWebView = useCallback(() => {
    if (webViewFadeTimerRef.current) {
      clearTimeout(webViewFadeTimerRef.current);
      webViewFadeTimerRef.current = null;
    }
    if (!webViewReadyRef.current) {
      webViewReadyRef.current = true;
      webViewOpacity.value = reduceMotion
        ? 1
        : withTiming(1, {
            duration: 85,
            easing: Easing.out(Easing.cubic),
          });
    }
  }, [reduceMotion, webViewOpacity]);

  const showAnnotationsUnavailable = useCallback(() => {
    setAnnotationVisible(false);
    Alert.alert(
      "Highlights unavailable",
      "Your saved highlights could not be loaded. Editing is blocked so the existing data is not overwritten.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Retry",
          onPress: () => setAnnotationsReloadToken((token) => token + 1),
        },
      ]
    );
  }, []);

  const openAnnotationFor = useCallback(
    (key: string, existing?: ReaderAnnotation | null) => {
      if (
        annotationsStatus !== "ready" ||
        annotationWritePending ||
        annotationWriteRef.current
      ) {
        showAnnotationsUnavailable();
        return;
      }
      setEditingHighlightId(null);
      setAnnotationKey(key);
      setActiveAnnotationId(existing?.id ?? null);
      setAnnotationVisible(true);
      setAnnotateMode(false);
      haptics.light();
    },
    [annotationWritePending, annotationsStatus, showAnnotationsUnavailable]
  );

  const handleWebViewMessage = useCallback(
    (event: WebViewMessageEvent) => {
      let msg: ReaderWebViewMessage;
      try {
        msg = JSON.parse(event.nativeEvent.data) as ReaderWebViewMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== "string") {
        return;
      }

      switch (msg.type) {
        case "ready": {
          setTotalPages(Math.max(1, msg.totalPages || 1));
          setPageIndex(Math.max(0, msg.currentPage || 0));
          setReadingProgress(Math.max(0, Math.min(1, msg.progress || 0)));
          latestProgress.current = {
            progress: msg.progress || 0,
            offset: msg.scrollTop || 0,
            pageIndex: msg.currentPage || 0,
            mode: msg.mode,
            completed,
          };
          revealWebView();
          // Sync latest preferences in case user tweaked TT during initial mount
          webViewRef.current?.injectJavaScript(
            buildReaderUpdatePrefsScript({
              background: preferences.background,
              font: preferences.font,
              fontSize: preferences.fontSize,
              lineHeightMultiplier,
              paragraphSpacing: preferences.paragraphSpacing,
              width: preferences.width,
              align: preferences.align,
              paginate: preferences.paginate,
              viewportWidth: measuredViewport.width,
              viewportHeight: measuredViewport.height,
              safeBottom: insets.bottom,
              ttsAccentBg,
              ttsAccentBorder,
              ttsBottomPadding,
            })
          );
          if (audioTrack?.id === bookmarkId && audioSpeaking && audioActiveChunk) {
            webViewRef.current?.injectJavaScript(
              buildReaderSetTtsHighlightScript({
                blockKey: audioActiveChunk.sourceBlockKey,
                snippet: audioActiveChunk.sourceSnippet || audioActiveChunk.text,
                accentBg: ttsAccentBg,
                accentBorder: ttsAccentBorder,
                autoScroll: true,
              })
            );
          }
          if (annotationsRef.current.length > 0) {
            webViewRef.current?.injectJavaScript(
              buildReaderApplyHighlightsScript(annotationsRef.current)
            );
          }
          if (annotateMode) {
            webViewRef.current?.injectJavaScript(
              buildReaderAnnotateModeScript(true)
            );
          }
          break;
        }
        case "layout": {
          if (msg.mode === "pages") {
            const nextTotal = Math.max(1, msg.totalPages || 1);
            const nextPage = Math.max(
              0,
              Math.min(nextTotal - 1, msg.currentPage || 0)
            );
            setTotalPages(nextTotal);
            setPageIndex(nextPage);
            const p = (nextPage + 1) / nextTotal;
            setReadingProgress(p);
            latestProgress.current = {
              progress: p,
              offset: 0,
              pageIndex: nextPage,
              mode: "pages",
              completed,
            };
          }
          break;
        }
        case "pageChange": {
          const nextTotal = Math.max(1, msg.totalPages || 1);
          const nextPage = Math.max(
            0,
            Math.min(nextTotal - 1, msg.currentPage || 0)
          );
          const nextProgress = (nextPage + 1) / nextTotal;
          setTotalPages(nextTotal);
          setPageIndex(nextPage);
          setReadingProgress(nextProgress);
          persistProgress(nextProgress, 0, nextPage, "pages");
          break;
        }
        case "scroll": {
          const nextProgress = Math.max(0, Math.min(1, msg.progress || 0));
          setReadingProgress(nextProgress);
          latestProgress.current = {
            progress: nextProgress,
            offset: msg.scrollTop || 0,
            pageIndex: 0,
            mode: "scroll",
            completed,
          };
          if (saveTimer.current) {
            clearTimeout(saveTimer.current);
          }
          saveTimer.current = setTimeout(() => {
            persistProgress(nextProgress, msg.scrollTop || 0, 0, "scroll");
          }, 500);
          break;
        }
        case "selectionChange": {
          if (msg.hasSelection && msg.trimmedText) {
            const nextSel: PendingWebViewSelection = {
              text: msg.text ?? msg.trimmedText,
              trimmedText: msg.trimmedText,
              blockKey: msg.blockKey ?? "",
              legacyKey: msg.legacyKey ?? "",
              startOffset: msg.startOffset,
              endOffset: msg.endOffset,
              globalStartOffset: msg.globalStartOffset,
              globalEndOffset: msg.globalEndOffset,
            };
            pendingSelectionRef.current = nextSel;
            setPendingSelection(nextSel);
            setEditingHighlightId(null);
            setPendingColor(lastHighlightColor);
            setSelectionCopied(false);
          } else {
            clearPendingSelection(false);
          }
          break;
        }
        case "selectionClear": {
          clearPendingSelection(false);
          setEditingHighlightId(null);
          break;
        }
        case "bodyTap": {
          if (editingHighlightId) {
            setEditingHighlightId(null);
          }
          break;
        }
        case "toggleFullscreen": {
          if (editingHighlightId) {
            setEditingHighlightId(null);
          }
          toggleFullscreen();
          break;
        }
        case "toggleChrome": {
          if (editingHighlightId) {
            setEditingHighlightId(null);
            break;
          }
          toggleFullscreen();
          break;
        }
        case "link": {
          if (msg.url) {
            void openExternalUrl(msg.url);
          }
          break;
        }
        case "highlightTap": {
          const match = annotationsRef.current.find(
            (item) => item.id === msg.id
          );
          if (match) {
            clearPendingSelection(false);
            setSelectionCopied(false);
            setEditingHighlightId(match.id);
            haptics.light();
          }
          break;
        }
        case "imageTap": {
          if (msg.src) {
            setViewerImage({ src: msg.src, alt: msg.alt || "Article image" });
          }
          break;
        }
        case "blockTap": {
          if (annotateMode && msg.blockKey) {
            const existing = annotationsRef.current.find(
              (item) =>
                item.blockKey === msg.blockKey ||
                (msg.legacyKey && item.blockKey === msg.legacyKey)
            );
            openAnnotationFor(existing?.blockKey ?? msg.blockKey, existing ?? null);
          }
          break;
        }
        case "searchResults": {
          setSearchMatchCount(Math.max(0, msg.count || 0));
          setSearchCursor(Math.max(0, msg.activeIndex || 0));
          break;
        }
        case "ttsFollowState": {
          if (msg.paused) {
            setTtsFollowPending(false);
          }
          setTtsFollowPaused(Boolean(msg.paused));
          break;
        }
        case "ttsFollowArrived": {
          setTtsFollowPending(false);
          if (msg.arrived) {
            setTtsFollowPaused(false);
            if (typeof msg.totalPages === "number" && msg.totalPages > 0) {
              setTotalPages(msg.totalPages);
            }
            if (typeof msg.currentPage === "number" && msg.currentPage >= 0) {
              setPageIndex(msg.currentPage);
            }
          }
          break;
        }
      }
    },
    [
      annotateMode,
      audioActiveChunk,
      audioSpeaking,
      audioTrack?.id,
      bookmarkId,
      clearPendingSelection,
      completed,
      editingHighlightId,
      lastHighlightColor,
      lineHeightMultiplier,
      measuredViewport.height,
      measuredViewport.width,
      openAnnotationFor,
      persistProgress,
      preferences.align,
      preferences.background,
      preferences.font,
      preferences.fontSize,
      preferences.paginate,
      preferences.paragraphSpacing,
      preferences.width,
      revealWebView,
      toggleFullscreen,
      ttsAccentBg,
      ttsAccentBorder,
      ttsBottomPadding,
    ]
  );

  const handleShouldStartLoad = useCallback((request: { url: string }) => {
    const url = request.url || "";
    if (
      url === "about:blank" ||
      url.startsWith("data:") ||
      url === "file:///" ||
      url.startsWith("file:///android_asset/")
    ) {
      return true;
    }
    if (url.startsWith("http://") || url.startsWith("https://")) {
      void openExternalUrl(url);
      return false;
    }
    return false;
  }, []);

  const handleCommitHighlight = async () => {
    const active = pendingSelectionRef.current;
    if (!active) {
      return;
    }
    if (
      annotationsStatus !== "ready" ||
      annotationWritePending ||
      annotationWriteRef.current
    ) {
      clearPendingSelection(true);
      showAnnotationsUnavailable();
      return;
    }

    const color = pendingColor;
    const newAnnotation: ReaderAnnotation = {
      id: `${Date.now()}-${(active.blockKey || "hl").slice(0, 16)}-${active.globalStartOffset ?? 0}`,
      blockKey: active.blockKey || "body",
      color,
      note: "",
      createdAt: Date.now(),
      selectedText: active.trimmedText,
      quote: active.trimmedText,
      ...(typeof active.startOffset === "number" &&
      typeof active.endOffset === "number" &&
      active.endOffset > active.startOffset
        ? { startOffset: active.startOffset, endOffset: active.endOffset }
        : {}),
      ...(typeof active.globalStartOffset === "number" &&
      typeof active.globalEndOffset === "number" &&
      active.globalEndOffset > active.globalStartOffset
        ? {
            globalStartOffset: active.globalStartOffset,
            globalEndOffset: active.globalEndOffset,
          }
        : {}),
    };

    annotationWriteRef.current = true;
    setAnnotationWritePending(true);

    const next = [...annotationsRef.current, newAnnotation];

    try {
      await saveAnnotations(bookmarkId, next);
      setAnnotations(next);
      setLastHighlightColor(color);
      webViewRef.current?.injectJavaScript(
        buildReaderCommitHighlightScript(newAnnotation)
      );
      clearPendingSelection(false);
      haptics.success();
      appSnackbar.show("Highlighted");
    } catch (error) {
      console.warn("[annotation-save-webview]", error);
      clearPendingSelection(true);
      Alert.alert(
        "Highlight not saved",
        "The highlight could not be saved. Your previous highlights are unchanged."
      );
    } finally {
      annotationWriteRef.current = false;
      setAnnotationWritePending(false);
    }
  };

  const handleRecolorEditingHighlight = async (color: HighlightColor) => {
    const target = editingAnnotation;
    if (!target) {
      return;
    }
    if (
      annotationsStatus !== "ready" ||
      annotationWritePending ||
      annotationWriteRef.current
    ) {
      showAnnotationsUnavailable();
      return;
    }

    haptics.selection();
    setLastHighlightColor(color);
    const previousAnnotations = annotationsRef.current;
    const next = previousAnnotations.map((item) =>
      item.id === target.id ? { ...item, color } : item
    );
    setAnnotations(next);
    webViewRef.current?.injectJavaScript(
      buildReaderRecolorHighlightScript(target.id, color)
    );

    annotationWriteRef.current = true;
    setAnnotationWritePending(true);
    try {
      await saveAnnotations(bookmarkId, next);
    } catch (error) {
      console.warn("[annotation-recolor]", error);
      setAnnotations(previousAnnotations);
      webViewRef.current?.injectJavaScript(
        buildReaderApplyHighlightsScript(previousAnnotations)
      );
      Alert.alert("Highlight not updated", "Could not save the new color.");
    } finally {
      annotationWriteRef.current = false;
      setAnnotationWritePending(false);
    }
  };

  const handleRemoveEditingHighlight = async () => {
    const target = editingAnnotation;
    if (!target) {
      return;
    }
    if (
      annotationsStatus !== "ready" ||
      annotationWritePending ||
      annotationWriteRef.current
    ) {
      showAnnotationsUnavailable();
      return;
    }
    annotationWriteRef.current = true;
    setAnnotationWritePending(true);
    const next = annotationsRef.current.filter((item) => item.id !== target.id);
    try {
      await saveAnnotations(bookmarkId, next);
      setAnnotations(next);
      setEditingHighlightId(null);
      webViewRef.current?.injectJavaScript(
        buildReaderRemoveHighlightScript(target.id)
      );
      haptics.light();
    } catch (error) {
      console.warn("[annotation-remove-webview]", error);
      Alert.alert(
        "Highlight not removed",
        "The highlight could not be removed. Your saved highlights are unchanged."
      );
    } finally {
      annotationWriteRef.current = false;
      setAnnotationWritePending(false);
    }
  };

  const handleCopyText = async (textToCopy: string) => {
    if (!textToCopy.trim()) {
      return;
    }
    try {
      await Clipboard.setStringAsync(textToCopy);
      haptics.success();
      setSelectionCopied(true);
      if (selectionCopyTimerRef.current) {
        clearTimeout(selectionCopyTimerRef.current);
      }
      selectionCopyTimerRef.current = setTimeout(() => {
        selectionCopyTimerRef.current = null;
        setSelectionCopied(false);
      }, 1100);
      if (Platform.OS === "android" && Number(Platform.Version) < 33) {
        appSnackbar.show("Selection copied");
      }
    } catch (err) {
      console.warn("[reader-copy-selection]", err);
      haptics.error();
    }
  };

  const saveAnnotation = async (color: HighlightColor, note: string) => {
    if (!annotationKey) {
      return;
    }
    if (
      annotationsStatus !== "ready" ||
      annotationWritePending ||
      annotationWriteRef.current
    ) {
      showAnnotationsUnavailable();
      return;
    }
    annotationWriteRef.current = true;
    setAnnotationWritePending(true);
    const existing = activeAnnotationId
      ? annotations.find((annotation) => annotation.id === activeAnnotationId)
      : annotations.find(
          (annotation) =>
            annotation.blockKey === annotationKey &&
            annotation.startOffset === undefined &&
            annotation.globalStartOffset === undefined
        );
    const next = existing
      ? annotations.filter((annotation) => annotation.id !== existing.id)
      : [...annotations];
    next.push({
      id: existing?.id ?? `${Date.now()}-${annotationKey.slice(0, 20)}`,
      blockKey: annotationKey,
      color,
      note,
      createdAt: existing?.createdAt ?? Date.now(),
      ...(existing?.startOffset !== undefined && existing?.endOffset !== undefined
        ? {
            startOffset: existing.startOffset,
            endOffset: existing.endOffset,
            selectedText: existing.selectedText,
          }
        : {}),
      ...(existing?.globalStartOffset !== undefined &&
      existing?.globalEndOffset !== undefined
        ? {
            globalStartOffset: existing.globalStartOffset,
            globalEndOffset: existing.globalEndOffset,
            quote: existing.quote ?? existing.selectedText,
          }
        : {}),
    });
    try {
      await saveAnnotations(bookmarkId, next);
      setAnnotations(next);
      setLastHighlightColor(color);
      webViewRef.current?.injectJavaScript(
        buildReaderApplyHighlightsScript(next)
      );
      setAnnotationVisible(false);
      setAnnotationKey(null);
      setActiveAnnotationId(null);
    } catch (error) {
      console.warn("[annotation-save]", error);
      setAnnotationVisible(false);
      Alert.alert(
        "Highlight not saved",
        "The highlight could not be saved. Your previous highlights are unchanged."
      );
    } finally {
      annotationWriteRef.current = false;
      setAnnotationWritePending(false);
    }
  };

  const removeAnnotation = async () => {
    if (!annotationKey) {
      return;
    }
    if (
      annotationsStatus !== "ready" ||
      annotationWritePending ||
      annotationWriteRef.current
    ) {
      showAnnotationsUnavailable();
      return;
    }
    annotationWriteRef.current = true;
    setAnnotationWritePending(true);
    const next = activeAnnotationId
      ? annotations.filter((annotation) => annotation.id !== activeAnnotationId)
      : annotations.filter((annotation) => annotation.blockKey !== annotationKey);
    try {
      await saveAnnotations(bookmarkId, next);
      setAnnotations(next);
      webViewRef.current?.injectJavaScript(
        buildReaderApplyHighlightsScript(next)
      );
      setAnnotationVisible(false);
      setAnnotationKey(null);
      setActiveAnnotationId(null);
    } catch (error) {
      console.warn("[annotation-remove]", error);
      setAnnotationVisible(false);
      Alert.alert(
        "Highlight not removed",
        "The highlight could not be removed. Your saved highlights are unchanged."
      );
    } finally {
      annotationWriteRef.current = false;
      setAnnotationWritePending(false);
    }
  };

  const toggleCompleted = () => {
    const next = !completed;
    const progress = next ? 1 : Math.max(0.01, readingProgress);
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    setCompleted(next);
    setReadingProgress(progress);
    persistProgress(
      progress,
      preferences.paginate ? 0 : (latestProgress.current?.offset ?? 0),
      pageIndex,
      preferences.paginate ? "pages" : "scroll",
      next,
      true
    );
  };

  const jumpToTop = () => {
    setReadingProgress(0);
    setPageIndex(0);
    webViewRef.current?.injectJavaScript(buildReaderJumpToTopScript());
    persistProgress(0, 0, 0, preferences.paginate ? "pages" : "scroll", completed);
  };

  const beginAnnotate = () => {
    if (
      annotationsStatus !== "ready" ||
      annotationWritePending ||
      annotationWriteRef.current
    ) {
      showAnnotationsUnavailable();
      return;
    }
    clearPendingSelection(true);
    setEditingHighlightId(null);
    setAnnotateMode(true);
  };

  // Private vault guard
  useEffect(() => {
    let active = true;
    setCanOpenInBrowser(false);
    void getBookmarkPrivacy(bookmarkId)
      .then((privacy) => {
        if (active) {
          setCanOpenInBrowser(privacy === "public");
        }
      })
      .catch(() => {
        if (active) {
          setCanOpenInBrowser(false);
        }
      });
    if (isUnlocked) {
      void isVaultBookmark(bookmarkId).then((isPrivate) => {
        if (active) {
          setBookmarkIsPrivate(isPrivate);
          if (isPrivate) {
            setCanOpenInBrowser(false);
          }
        }
      });
    }
    return () => {
      active = false;
    };
  }, [bookmarkId, isUnlocked]);

  useEffect(() => {
    if (previousUnlocked.current && !isUnlocked) {
      setActionsVisible(false);
      setMoveVisible(false);
      setSettingsVisible(false);
      setSearchVisible(false);
      setViewerImage(null);
      setAnnotationVisible(false);
      setAnnotationKey(null);
      setActiveAnnotationId(null);
      setEditingHighlightId(null);
      setAnnotateMode(false);
      clearPendingSelection(false);
      clearAudio();
      if (bookmarkIsPrivate) {
        navigateBack(router);
      } else {
        void reload();
      }
    }
    previousUnlocked.current = isUnlocked;
  }, [
    bookmarkIsPrivate,
    clearAudio,
    clearPendingSelection,
    isUnlocked,
    reload,
    router,
  ]);

  const openMove = async () => {
    setActionsVisible(false);
    try {
      setFolders(await getAllFolders());
      setMoveVisible(true);
    } catch {
      Alert.alert("Move to folder", "Could not load your folders.");
    }
  };

  const handleMove = async (folderId: string | null) => {
    if (!bookmark) {
      return;
    }
    try {
      await moveBookmark(bookmark.id, folderId);
      setMoveVisible(false);
    } catch (error) {
      console.warn("[reader-move]", error);
      setMoveVisible(false);
      Alert.alert("Move to folder", "Could not move this link.");
    }
  };

  const confirmDelete = () => {
    if (!bookmark) {
      return;
    }
    setActionsVisible(false);
    Alert.alert("Delete this link?", undefined, [
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          clearAudio();
          void deleteBookmarkWithAssets(bookmark.id)
            .then(() => navigateBack(router))
            .catch(() => Alert.alert("Delete", "Could not delete this link."));
        },
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const share = async () => {
    setActionsVisible(false);
    if (bookmark) {
      await Share.share({ message: bookmark.originalUrl });
    }
  };

  const showingDockedBar = Boolean(pendingSelection || editingAnnotation);
  const exitPillTheme =
    preferences.background === "black" || preferences.background === "grey"
      ? {
          bg: "rgba(28, 29, 27, 0.82)",
          border: "rgba(232, 229, 221, 0.14)",
          icon: "#E8E5DD",
        }
      : preferences.background === "sepia"
        ? {
            bg: "rgba(244, 236, 216, 0.86)",
            border: "rgba(59, 48, 35, 0.14)",
            icon: "#3B3023",
          }
        : {
            bg: "rgba(255, 255, 255, 0.86)",
            border: "rgba(27, 27, 27, 0.12)",
            icon: "#1B1B1B",
          };
  const editingCopyText = editingAnnotation
    ? (editingAnnotation.quote ??
      editingAnnotation.selectedText ??
      blockTextByKey.get(editingAnnotation.blockKey) ??
      "")
    : "";

  return (
    <Screen style={{ backgroundColor: palette.background }}>
      <StatusBar
        style={
          preferences.background === "black" ||
          preferences.background === "grey"
            ? "light"
            : "dark"
        }
      />

      {/* Native top chrome bar (collapses completely when hidden or in fullscreen) */}
      <View
        style={
          topBarShown
            ? styles.headerSlot
            : {
                position: "absolute",
                top: insets.top,
                left: 0,
                right: 0,
                height: 0,
                overflow: "hidden",
                zIndex: 20,
              }
        }
        pointerEvents={topBarShown ? "auto" : "none"}
      >
        <Animated.View style={topBarAnimatedStyle}>
          <TopAppBar
            title=""
            foregroundColor={palette.text}
            onBack={() => navigateBack(router)}
            actions={
              bookmark && (status === "ready" || status === "error") ? (
                <View style={styles.headerActions}>
                  <IconButton
                    icon="fullscreen"
                    label="Enter full-screen reading"
                    onPress={toggleFullscreen}
                    color={palette.text}
                  />
                  <IconButton
                    icon="format-size"
                    label="Reading settings"
                    onPress={() => setSettingsVisible(true)}
                    color={palette.text}
                  />
                  <View ref={menuTriggerRef} collapsable={false}>
                    <IconButton
                      icon="dots-vertical"
                      label="Reading options"
                      color={palette.text}
                      onPress={() => {
                        setActionsAnchor({ x: width - 12, y: 80 });
                        setActionsVisible(true);
                        menuTriggerRef.current?.measureInWindow(
                          (x, y, triggerWidth, triggerHeight) => {
                            setActionsAnchor({
                              x: x + triggerWidth,
                              y: y + triggerHeight,
                            });
                          }
                        );
                      }}
                    />
                  </View>
                </View>
              ) : undefined
            }
          />
        </Animated.View>
      </View>

      {fullscreen ? (
        <Animated.View
          entering={
            reduceMotion
              ? undefined
              : FadeIn.duration(135).easing(Easing.out(Easing.cubic))
          }
          exiting={
            reduceMotion
              ? undefined
              : FadeOut.duration(135).easing(Easing.out(Easing.cubic))
          }
          style={[
            styles.floatingTop,
            {
              top: insets.top + 8,
              right: 16,
            },
          ]}
        >
          <ExpressivePressable
            accessibilityRole="button"
            accessibilityLabel="Exit full-screen reading"
            hitSlop={4}
            onPress={toggleFullscreen}
            rippleVariant="circular"
            rippleColor={exitPillTheme.icon}
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              borderWidth: 1,
              borderColor: exitPillTheme.border,
              backgroundColor: exitPillTheme.bg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <MaterialCommunityIcons
              name="fullscreen-exit"
              size={20}
              color={exitPillTheme.icon}
            />
          </ExpressivePressable>
        </Animated.View>
      ) : null}

      {status === "ready" && !preferences.paginate && topBarShown ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Reading progress"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: Math.round(displayProgress * 100),
          }}
          pointerEvents="none"
          style={[styles.progressTrack, { backgroundColor: palette.muted }]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${displayProgress * 100}%`,
                backgroundColor: palette.text,
              },
            ]}
          />
        </View>
      ) : null}

      {annotateMode ? (
        <Animated.View
          entering={reduceMotion ? undefined : FadeInDown.duration(180)}
          exiting={reduceMotion ? undefined : FadeOutUp.duration(120)}
          style={[
            styles.annotateBanner,
            {
              backgroundColor: palette.background,
              borderColor: palette.muted,
            },
          ]}
        >
          <Text style={[styles.annotateBannerText, { color: palette.muted }]}>
            Tap a paragraph to highlight
          </Text>
          <IconButton
            icon="close"
            label="Cancel highlighting"
            size={18}
            onPress={() => setAnnotateMode(false)}
            color={palette.muted}
          />
        </Animated.View>
      ) : null}

      <ReaderSearchBar
        visible={searchVisible}
        query={searchQuery}
        currentMatch={searchCursor}
        matchCount={searchMatchCount}
        onQueryChange={setSearchQuery}
        onPrevious={() => navigateSearch(-1)}
        onNext={() => navigateSearch(1)}
        onClose={() => {
          setSearchVisible(false);
          setSearchQuery("");
        }}
      />

      {captureBlocked && capture.status === "failed" ? (
        <ErrorState
          message="Could not protect this private article from screenshots or screen recording."
          onRetry={capture.retry}
        />
      ) : captureBlocked ? (
        <LoadingState
          message="Securing article…"
          messageColor={palette.muted}
        />
      ) : status === "loading" ? (
        <LoadingState
          message="Preparing article…"
          messageColor={palette.muted}
        />
      ) : status === "extracting_webview" ? (
        <>
          <LoadingState
            message="Loading full article…"
            messageColor={palette.muted}
          />
          {bookmark ? (
            <WebViewArticleExtractor
              url={bookmark.originalUrl}
              requestKey={extractionRun}
              onSuccess={(payload) => {
                void completeWebViewExtraction(payload, 100).then((saved) => {
                  if (!saved) {
                    failWebViewExtraction("insufficient_parsed_blocks");
                  }
                });
              }}
              onFailure={failWebViewExtraction}
            />
          ) : null}
        </>
      ) : status === "not_found" ? (
        <ErrorState
          message="This saved link no longer exists."
          titleColor={palette.text}
          messageColor={palette.muted}
        />
      ) : status === "error" ? (
        <ErrorState
          title="Reader view unavailable"
          message={
            errorMessage ??
            "This article could not be prepared automatically."
          }
          titleColor={palette.text}
          messageColor={palette.muted}
          actions={
            <View style={{ alignItems: "center", gap: 10, width: "100%" }}>
              {bookmark && canOpenInBrowser ? (
                <Button
                  label="Open in browser"
                  variant="filled"
                  onPress={() => {
                    void openBookmarkInBrowser(bookmark, router);
                  }}
                />
              ) : null}
              <Button
                label="Try again"
                variant="tonal"
                onPress={() => {
                  void reload(true);
                }}
              />
            </View>
          }
        />
      ) : webViewCrashed ? (
        <ErrorState
          title="Reader restarted"
          message="The reading surface encountered an unexpected interruption."
          titleColor={palette.text}
          messageColor={palette.muted}
          actions={
            <Button
              label="Reload article"
              variant="filled"
              onPress={() => {
                isCrashReloadRef.current = true;
                htmlSeedRef.current = null;
                setWebViewCrashed(false);
                setWebViewReloadToken((n) => n + 1);
              }}
            />
          }
        />
      ) : (
        <>
          <View
            collapsable={false}
            style={[
              styles.pageViewport,
              { backgroundColor: palette.background },
            ]}
            onLayout={(event) => {
              const nextW = Math.floor(event.nativeEvent.layout.width);
              const nextH = Math.floor(event.nativeEvent.layout.height);
              if (nextW <= 0 || nextH <= 0) {
                return;
              }
              setMeasuredViewport((current) => {
                if (
                  Math.abs(current.width - nextW) <= 1 &&
                  Math.abs(current.height - nextH) <= 1
                ) {
                  return current;
                }
                return { width: nextW, height: nextH };
              });
            }}
          >
            {webViewSource ? (
              <Animated.View
                style={[
                  styles.pageList,
                  { backgroundColor: palette.background },
                  webViewFadeStyle,
                ]}
              >
                <WebView
                  key={contentSignature}
                  ref={webViewRef}
                  source={webViewSource}
                  originWhitelist={WEBVIEW_ORIGIN_WHITELIST}
                  javaScriptEnabled
                  domStorageEnabled={false}
                  allowFileAccess
                  allowFileAccessFromFileURLs={false}
                  allowUniversalAccessFromFileURLs={false}
                  mixedContentMode="never"
                  allowsInlineMediaPlayback
                  mediaPlaybackRequiresUserAction={false}
                  scalesPageToFit={false}
                  setBuiltInZoomControls={false}
                  setDisplayZoomControls={false}
                  overScrollMode="never"
                  showsHorizontalScrollIndicator={false}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                  androidLayerType="hardware"
                  style={webViewStyle}
                  containerStyle={webViewContainerStyle}
                  onMessage={handleWebViewMessage}
                  onShouldStartLoadWithRequest={handleShouldStartLoad}
                  onRenderProcessGone={() => {
                    webViewReadyRef.current = false;
                    setWebViewCrashed(true);
                  }}
                />
              </Animated.View>
            ) : null}
          </View>

          {/* Bottom footer: ALWAYS overlay when showing highlight toolbar so WebView never resizes mid-drag! */}
          <View
            style={[
              styles.bookFooter,
              showingDockedBar
                ? {
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 30,
                  }
                : null,
              {
                paddingBottom: insets.bottom,
                backgroundColor: showingDockedBar
                  ? "transparent"
                  : palette.background,
              },
            ]}
          >
            {pendingSelection ? (
              <ReaderHighlightToolbar
                mode="selection"
                background={preferences.background}
                activeColor={pendingColor}
                copied={selectionCopied}
                reduceMotion={reduceMotion}
                onSelectColor={(color) => {
                  setPendingColor(color);
                  setLastHighlightColor(color);
                  haptics.selection();
                }}
                onHighlight={() => {
                  void handleCommitHighlight();
                }}
                onCopy={() => {
                  void handleCopyText(pendingSelectionRef.current?.text ?? "");
                }}
                onDismiss={() => clearPendingSelection(true)}
              />
            ) : editingAnnotation ? (
              <ReaderHighlightToolbar
                mode="edit"
                background={preferences.background}
                activeColor={editingAnnotation.color}
                copied={selectionCopied}
                reduceMotion={reduceMotion}
                onSelectColor={(color) => {
                  void handleRecolorEditingHighlight(color);
                }}
                onCopy={() => {
                  void handleCopyText(editingCopyText);
                }}
                onEditNote={() => {
                  openAnnotationFor(
                    editingAnnotation.blockKey,
                    editingAnnotation
                  );
                }}
                onRemove={() => {
                  void handleRemoveEditingHighlight();
                }}
                onDismiss={() => setEditingHighlightId(null)}
              />
            ) : preferences.paginate && !audioTrack ? (
              <View
                pointerEvents="none"
                style={[styles.bookFooterInner, contentWidthStyle]}
              >
                <View
                  accessible
                  accessibilityRole="progressbar"
                  accessibilityLabel="Reading progress"
                  accessibilityValue={{
                    min: 0,
                    max: 100,
                    now: Math.round(displayProgress * 100),
                  }}
                  style={styles.footerProgressTrack}
                >
                  <View
                    style={[
                      styles.footerProgressTrackBg,
                      { backgroundColor: palette.muted },
                    ]}
                  />
                  <Animated.View
                    style={[
                      styles.footerProgressFill,
                      { backgroundColor: palette.text },
                      footerFillAnimatedStyle,
                    ]}
                  />
                </View>
                <Text
                  style={[
                    styles.pageIndicator,
                    { color: palette.muted, fontFamily },
                  ]}
                >
                  {Math.min(pageIndex + 1, totalPages)} of {totalPages} ·{" "}
                  {Math.round(displayProgress * 100)}%
                </Text>
              </View>
            ) : null}
          </View>
        </>
      )}

      {/* Compact tonal Follow-along pill when user scrolls away while listening */}
      {isSpeakingThisArticle &&
      ttsFollowPaused &&
      !showingDockedBar &&
      !audioExpanded ? (
        <Animated.View
          entering={
            reduceMotion
              ? undefined
              : FadeInDown.duration(160).easing(Easing.out(Easing.cubic))
          }
          exiting={
            reduceMotion
              ? undefined
              : FadeOut.duration(120).easing(Easing.out(Easing.cubic))
          }
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: insets.bottom + (fullscreen ? 8 : 12) + 56 + 10,
            alignItems: "center",
            zIndex: 35,
          }}
        >
          <ExpressivePressable
            accessibilityRole="button"
            accessibilityLabel="Follow along with spoken sentence"
            onPress={() => {
              // Keep Follow along visible until WebView confirms arrival via ttsFollowArrived.
              setTtsFollowPending(true);
              webViewRef.current?.injectJavaScript(
                buildReaderFollowTtsScript(
                  audioActiveChunk
                    ? {
                        blockKey: audioActiveChunk.sourceBlockKey,
                        snippet:
                          audioActiveChunk.sourceSnippet ||
                          audioActiveChunk.text,
                      }
                    : undefined
                )
              );
            }}
            onContainerColor={theme.colors.onPrimaryContainer}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: theme.colors.primaryContainer,
              borderWidth: 1,
              borderColor: hexToRgba(theme.colors.primary, 0.2),
              opacity: ttsFollowPending ? 0.8 : 1,
              elevation: 6,
            }}
          >
            <MaterialCommunityIcons
              name={ttsFollowPending ? "loading" : "crosshairs-gps"}
              size={15}
              color={theme.colors.onPrimaryContainer}
            />
            <Text
              style={{
                fontFamily: "GoogleSansFlex-Regular",
                fontSize: 12.5,
                lineHeight: 16,
                fontWeight: "600",
                color: theme.colors.onPrimaryContainer,
              }}
            >
              {ttsFollowPending ? "Jumping…" : "Follow along"}
            </Text>
          </ExpressivePressable>
        </Animated.View>
      ) : null}

      <ReaderActionMenu
        visible={actionsVisible}
        anchor={actionsAnchor}
        completed={completed}
        onClose={() => setActionsVisible(false)}
        onDelete={confirmDelete}
        onOpenBrowser={
          canOpenInBrowser && bookmark
            ? () => {
                void openBookmarkInBrowser(bookmark, router);
              }
            : undefined
        }
        onShare={() => {
          void share();
        }}
        onMove={() => {
          void openMove();
        }}
        onSearch={() => setSearchVisible(true)}
        onAnnotate={beginAnnotate}
        onListen={startListening}
        onToggleCompleted={toggleCompleted}
        onJumpToTop={jumpToTop}
      />

      <ReaderSettingsSheet
        visible={settingsVisible}
        preferences={preferences}
        onClose={() => setSettingsVisible(false)}
        onFontChange={setFont}
        onFontSizeChange={setFontSize}
        onLineHeightChange={setLineHeight}
        onParagraphSpacingChange={setParagraphSpacing}
        onWidthChange={setWidth}
        onAlignChange={setAlign}
        onBackgroundChange={setBackground}
        onPaginateChange={setPaginate}
      />

      <ReaderAnnotationSheet
        visible={annotationVisible}
        initialColor={activeAnnotation?.color ?? lastHighlightColor}
        initialNote={activeAnnotation?.note ?? ""}
        selectedText={activeAnnotation?.selectedText ?? activeAnnotation?.quote}
        canDelete={Boolean(activeAnnotation)}
        onDelete={removeAnnotation}
        onClose={() => {
          setAnnotationVisible(false);
          setAnnotationKey(null);
          setActiveAnnotationId(null);
        }}
        onSave={saveAnnotation}
      />

      <ReaderImageViewer
        visible={viewerImage !== null}
        source={viewerImage?.src ?? null}
        alt={viewerImage?.alt ?? "Article image"}
        onClose={() => setViewerImage(null)}
      />

      <AppDialog
        visible={moveVisible}
        onRequestClose={() => setMoveVisible(false)}
        title="Move to folder"
        description="Choose where this link should live."
        actions={
          <Button
            label="Cancel"
            variant="text"
            onPress={() => setMoveVisible(false)}
          />
        }
      >
        <FolderPickerContent
          folders={folders}
          selectedFolderId={bookmark?.folderId ?? null}
          onSelect={(folderId) => {
            void handleMove(folderId);
          }}
        />
      </AppDialog>
    </Screen>
  );
}
