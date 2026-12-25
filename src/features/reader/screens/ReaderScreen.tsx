import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  BackHandler,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  UIManager,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import PagerView from "react-native-pager-view";
import { Image } from "expo-image";
import { isLoaded } from "expo-font";
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { GestureDetector, useTapGesture } from "react-native-gesture-handler";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { moveBookmark } from "@/features/bookmarks/data/bookmarkRepository";
import { deleteBookmarkWithAssets } from "@/features/bookmarks/services/previewService";
import { usePrivateSpaceSession } from "@/core/security/privateSpaceSession";
import { isVaultBookmark, getBookmarkPrivacy } from "@/core/database/privateVaultRepository";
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
import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import {
  annotationTints,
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
import {
  estimateHeaderHeight,
  paginate,
  stableBlockKey,
  type ReaderPage,
} from "@/features/reader/utils/paginate";
import {
  adjustWordRange,
  buildSelectionPayload,
  computeHighlightToolbarTop,
  resolveBlockHighlightRanges,
  resolveWordIndexFromPoint,
  tokenizeWords,
  type TextLayoutLineMetric,
  type WordToken,
} from "@/features/reader/utils/selection";
import { AppDialog } from "@/shared/ui/AppDialog";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { IconButton } from "@/shared/ui/IconButton";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { LoadingState } from "@/shared/ui/LoadingState";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { haptics } from "@/shared/utils/haptics";
import { Screen } from "@/shared/ui/Screen";
import { appAlert as Alert } from "@/shared/ui/appAlert";
import { appSnackbar } from "@/shared/ui/appSnackbar";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import * as WebBrowser from "expo-web-browser";
import { openExternalUrl } from "@/shared/utils/openExternalUrl";
import {
  READER_FOOTER_HEIGHT,
  READER_HEADER_HEIGHT,
  READER_PAGE_IMAGE_HEIGHT,
  READER_PAGE_PADDING_BOTTOM,
  READER_PAGE_PADDING_LEFT,
  READER_PAGE_PADDING_RIGHT,
  READER_PAGE_PADDING_TOP,
  styles,
} from "@/styles/features/reader/ReaderScreen.styles";
import { motion, spacing } from "@/theme";

type ReaderScreenProps = {
  bookmarkId: string;
};

type TextSelectionState = {
  blockKey: string;
  blockText: string;
  fullBlockText: string;
  sourceOffset: number;
  tokens: WordToken[];
  startWord: number;
  endWord: number;
  color: HighlightColor;
  anchorTop: number;
  anchorBottom: number;
  pageIndex: number;
};

/**
 * Distraction-free article view with paginated reading, listening controls,
 * offline cached content, and per-user reading preferences.
 */
export function ReaderScreen({ bookmarkId }: ReaderScreenProps) {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenRef = useRef(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const chromeVisibleRef = useRef(true);
  const [textSelection, setTextSelection] = useState<TextSelectionState | null>(
    null
  );
  const textSelectionRef = useRef<TextSelectionState | null>(null);
  textSelectionRef.current = textSelection;
  const [lastHighlightColor, setLastHighlightColor] =
    useState<HighlightColor>("yellow");
  const [selectionCopied, setSelectionCopied] = useState(false);
  const selectionCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const blockLayoutsRef = useRef(
    new Map<string, { y: number; height: number }>()
  );
  const textLinesRef = useRef(new Map<string, TextLayoutLineMetric[]>());
  const clearTextSelection = useCallback(() => {
    if (selectionCopyTimerRef.current) {
      clearTimeout(selectionCopyTimerRef.current);
      selectionCopyTimerRef.current = null;
    }
    setSelectionCopied(false);
    setTextSelection(null);
  }, []);
  const { preferences, setFont, setFontSize, setLineHeight, setParagraphSpacing, setWidth, setAlign, setBackground, setPaginate } =
    useReaderPreferences({
      onBeforeErrorAlert: () => setSettingsVisible(false),
    });
  const [measuredViewport, setMeasuredViewport] = useState({
    width: 0,
    height: 0,
  });
  const [measuredHeader, setMeasuredHeader] = useState<{
    key: string;
    height: number;
  } | null>(null);
  const fallbackPageHeight = Math.max(
    240,
    height -
      insets.top -
      READER_HEADER_HEIGHT -
      READER_FOOTER_HEIGHT -
      insets.bottom
  );
  const pageHeight =
    preferences.paginate && measuredViewport.height > 0
      ? measuredViewport.height
      : fallbackPageHeight;

  const topBarShown = preferences.paginate
    ? !fullscreen && chromeVisible
    : !fullscreen;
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

  const footerFillAnimatedStyle = useAnimatedStyle(() => ({
    width: `${Math.max(0, Math.min(100, footerProgressValue.value * 100))}%`,
  }));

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

  useEffect(() => {
    if (
      Platform.OS === "android" &&
      UIManager.setLayoutAnimationEnabledExperimental
    ) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    const nextFullscreen = !fullscreenRef.current;
    fullscreenRef.current = nextFullscreen;
    if (preferences.paginate) {
      chromeVisibleRef.current = !nextFullscreen;
      setChromeVisible(!nextFullscreen);
      setFullscreen(nextFullscreen);
      return;
    }

    const currentOffset = scrollOffsetRef.current;
    const targetOffset =
      currentOffset > 0
        ? Math.max(0, currentOffset + (nextFullscreen ? -64 : 64))
        : 0;
    scrollOffsetRef.current = targetOffset;
    if (latestProgress.current) {
      latestProgress.current = {
        ...latestProgress.current,
        offset: targetOffset,
      };
    }
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: targetOffset, animated: false });
    });

    if (!reduceMotion) {
      LayoutAnimation.configureNext({
        duration: motion.immersive,
        create: {
          type: LayoutAnimation.Types.easeInEaseOut,
          property: LayoutAnimation.Properties.opacity,
        },
        update: { type: LayoutAnimation.Types.easeInEaseOut },
        delete: {
          type: LayoutAnimation.Types.easeInEaseOut,
          property: LayoutAnimation.Properties.opacity,
        },
      });
    }
    setFullscreen(nextFullscreen);
  }, [preferences.paginate, reduceMotion]);

  const animateReaderLayout = useCallback(
    (apply: () => void) => {
      if (latestProgress.current) {
        savedProgressRef.current = {
          ...latestProgress.current,
          updatedAt: Date.now(),
        };
      }
      if (!reduceMotion) {
        LayoutAnimation.configureNext({
          duration: 220,
          update: { type: LayoutAnimation.Types.easeInEaseOut },
        });
      }
      apply();
    },
    [reduceMotion]
  );

  useEffect(() => {
    if (!fullscreen && !textSelection) {
      return;
    }
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (textSelection) {
          clearTextSelection();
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
  }, [clearTextSelection, fullscreen, textSelection, toggleFullscreen]);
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
  } = useArticleReader(bookmarkId);
  const { play: playAudio, clear: clearAudio } = useReaderAudio();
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
  const charWidthFactor =
    preferences.font === "mono" ? 0.6 : preferences.font === "serif" ? 0.52 : 0.54;
  const { isUnlocked } = usePrivateSpaceSession();
  const previousUnlocked = useRef(isUnlocked);
  const [bookmarkIsPrivate, setBookmarkIsPrivate] = useState(false);
  const menuTriggerRef = useRef<ComponentRef<typeof View>>(null);
  const [actionsVisible, setActionsVisible] = useState(false);
  const [actionsAnchor, setActionsAnchor] = useState<MenuAnchor | null>(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [moveVisible, setMoveVisible] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCursor, setSearchCursor] = useState(0);
  const [annotateMode, setAnnotateMode] = useState(false);
  const [annotations, setAnnotations] = useState<ReaderAnnotation[]>([]);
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
  const [readingProgress, setReadingProgress] = useState(0);
  const lastUiProgress = useRef(0);
  const lastUiProgressAt = useRef(0);
  const [completed, setCompleted] = useState(false);
  const [progressHydrated, setProgressHydrated] = useState(false);
  const [progressReloadToken, setProgressReloadToken] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollOffsetRef = useRef(0);
  const pagesRef = useRef<PagerView>(null);
  const pageIndexRef = useRef(0);
  const pageCountRef = useRef(0);
  const pendingPageRef = useRef<{ page: number; until: number } | null>(null);
  const isDraggingRef = useRef(false);
  const lastDragEndedAtRef = useRef(0);
  const interactiveTouchAtRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageTurnRafRef = useRef<number | null>(null);
  const handlePageTapRef = useRef<(x: number) => void>(() => {});
  const persistProgressRef = useRef<
    (
      progress: number,
      offset: number,
      index: number,
      mode: "scroll" | "pages",
      isCompleted?: boolean,
      force?: boolean
    ) => void
  >(() => {});
  const savedProgressRef = useRef<Awaited<
    ReturnType<typeof loadReadingProgress>
  > | null>(null);
  const restoredRef = useRef(false);
  const lastSavedProgress = useRef(-1);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blockPositions = useRef(new Map<string, number>());
  const latestProgress = useRef<{
    progress: number;
    offset: number;
    pageIndex: number;
    mode: "scroll" | "pages";
    completed: boolean;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
      }
      if (selectionCopyTimerRef.current) {
        clearTimeout(selectionCopyTimerRef.current);
      }
      if (pageTurnRafRef.current !== null) {
        cancelAnimationFrame(pageTurnRafRef.current);
      }
    };
  }, []);

  const contentWidth =
    preferences.width === "narrow"
      ? Math.min(560, width - 80)
      : preferences.width === "wide"
        ? width - 16
        : Math.min(680, width - 48);
  const effectiveViewportWidth =
    measuredViewport.width > 0 ? measuredViewport.width : width;
  const effectivePageWidth = Math.max(
    220,
    Math.min(contentWidth, effectiveViewportWidth)
  );
  const innerTextWidth = Math.max(
    120,
    effectivePageWidth - READER_PAGE_PADDING_LEFT - READER_PAGE_PADDING_RIGHT
  );
  const contentWidthStyle = {
    width: "100%" as const,
    maxWidth: Math.max(220, contentWidth),
    alignSelf: "center" as const,
  };
  const bodyLineHeight = Math.round(preferences.fontSize * lineHeightMultiplier);
  const bodyStyle = {
    fontFamily,
    fontWeight: "normal" as const,
    fontSize: preferences.fontSize,
    lineHeight: bodyLineHeight,
    textAlign: preferences.align,
    color: palette.text,
  };
  const sharedContentStyle = [
    styles.content,
    {
      gap: preferences.paragraphSpacing,
      ...contentWidthStyle,
    },
  ];
  const paginatedContentStyle = [
    styles.paginatedContent,
    {
      gap: preferences.paragraphSpacing,
      height: pageHeight,
      ...contentWidthStyle,
    },
  ];

  const headerMeasureKey = `${bookmarkId}|${fontFamily}|${preferences.fontSize}|${Math.round(innerTextWidth)}|${bookmark?.title ?? ""}`;
  const estimatedHeader = useMemo(
    () =>
      bookmark?.title
        ? estimateHeaderHeight(
            bookmark.title,
            innerTextWidth,
            preferences.fontSize,
            charWidthFactor,
            preferences.font === "mono"
          )
        : 0,
    [
      bookmark?.title,
      charWidthFactor,
      innerTextWidth,
      preferences.font,
      preferences.fontSize,
    ]
  );
  const effectiveHeaderHeight =
    measuredHeader && measuredHeader.key === headerMeasureKey
      ? measuredHeader.height
      : estimatedHeader;

  const keyedBlocks = useMemo(() => {
    const occurrences = new Map<string, number>();
    return blocks.map((block) => {
      const identity =
        block.type === "image"
          ? `image:${block.src}:${block.alt}`
          : `${block.type}:${block.text}`;
      const occurrence = occurrences.get(identity) ?? 0;
      occurrences.set(identity, occurrence + 1);
      return {
        ...block,
        sourceKey: stableBlockKey(identity, occurrence),
      };
    });
  }, [blocks]);
  const pages = useMemo(
    () =>
      preferences.paginate
        ? paginate(
            keyedBlocks,
            preferences.fontSize,
            innerTextWidth,
            pageHeight,
            lineHeightMultiplier,
            preferences.paragraphSpacing,
            charWidthFactor,
            {
              headerHeight: effectiveHeaderHeight,
              paddingTop: READER_PAGE_PADDING_TOP,
              paddingBottom: READER_PAGE_PADDING_BOTTOM,
              imageHeight: READER_PAGE_IMAGE_HEIGHT,
              imageCaptionGap: spacing[2],
              captionLineHeight: 16,
              captionFontSize: 11,
              quoteInsetWidth: spacing[4] + 2,
              headingMarginTop: 18,
              headingFontDelta: 4,
              isMonospace: preferences.font === "mono",
              safetyBuffer: 10,
            }
          )
        : [],
    [
      keyedBlocks,
      innerTextWidth,
      pageHeight,
      preferences.fontSize,
      lineHeightMultiplier,
      preferences.font,
      preferences.paragraphSpacing,
      charWidthFactor,
      effectiveHeaderHeight,
      preferences.paginate,
    ]
  );
  const fullBlockTextByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const block of keyedBlocks) {
      if (block.type !== "image" && block.sourceKey) {
        map.set(block.sourceKey, block.text);
      }
    }
    return map;
  }, [keyedBlocks]);
  const prevLayoutRef = useRef({
    paginate: preferences.paginate,
    pageCount: pages.length,
  });
  const hasPaginatedContent = pages.some((item) => item.blocks.length > 0);
  const displayProgress = completed
    ? 1
    : preferences.paginate && pages.length > 0
      ? Math.max(0, Math.min(1, (pageIndex + 1) / pages.length))
      : readingProgress;

  useEffect(() => {
    pageIndexRef.current = pageIndex;
  }, [pageIndex]);

  useEffect(() => {
    pageCountRef.current = pages.length;
  }, [pages.length]);

  useEffect(() => {
    footerProgressValue.value = reduceMotion
      ? displayProgress
      : withTiming(displayProgress, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
        });
  }, [displayProgress, footerProgressValue, reduceMotion]);
  const annotationsByBlock = useMemo(() => {
    const map = new Map<string, ReaderAnnotation[]>();
    for (const annotation of annotations) {
      const list = map.get(annotation.blockKey);
      if (list) {
        list.push(annotation);
      } else {
        map.set(annotation.blockKey, [annotation]);
      }
    }
    return map;
  }, [annotations]);
  const activeAnnotation = useMemo(() => {
    if (activeAnnotationId) {
      return annotations.find((item) => item.id === activeAnnotationId) ?? null;
    }
    if (annotationKey) {
      return annotationsByBlock.get(annotationKey)?.[0] ?? null;
    }
    return null;
  }, [activeAnnotationId, annotationKey, annotations, annotationsByBlock]);
  const darkReader =
    preferences.background === "grey" || preferences.background === "black";
  const tints = annotationTints(darkReader);
  const searchMatches = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return [] as { index: number; key: string }[];
    }
    return keyedBlocks.reduce<{ index: number; key: string }[]>(
      (matches, block, index) => {
        if (block.type !== "image" && block.text.toLowerCase().includes(query)) {
          matches.push({
            index,
            key: block.sourceKey ?? blockAnnotationKey(block),
          });
        }
        return matches;
      },
      []
    );
  }, [keyedBlocks, searchQuery]);

  useEffect(() => {
    let active = true;
    setAnnotationsStatus("loading");
    void loadAnnotations(bookmarkId)
      .then((next) => {
        if (active) {
          setAnnotations(next);
          setAnnotationsStatus("ready");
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

  useEffect(() => {
    setSearchCursor(0);
  }, [searchQuery]);
  useEffect(() => {
    const prevLayout = prevLayoutRef.current;
    if (latestProgress.current) {
      const preservedProgress =
        prevLayout.paginate && prevLayout.pageCount > 0
          ? pageIndexRef.current === 0
            ? 0
            : (pageIndexRef.current + 0.5) / prevLayout.pageCount
          : latestProgress.current.progress;
      savedProgressRef.current = {
        ...latestProgress.current,
        progress: preservedProgress,
        updatedAt: Date.now(),
      };
    }
    prevLayoutRef.current = {
      paginate: preferences.paginate,
      pageCount: pages.length,
    };
    clearTextSelection();
    restoredRef.current = false;
  }, [
    clearTextSelection,
    fontFamily,
    preferences.fontSize,
    preferences.lineHeight,
    preferences.paragraphSpacing,
    preferences.width,
    preferences.align,
    preferences.paginate,
    width,
    height,
  ]);

  useEffect(() => {
    prevLayoutRef.current = {
      paginate: preferences.paginate,
      pageCount: pages.length,
    };
  }, [pages.length, preferences.paginate]);
  const speechParagraphs = useMemo(
    () =>
      blocks
        .filter(
          (block): block is Extract<ArticleBlock, { text: string }> =>
            block.type !== "image"
        )
        .map((block) => block.text),
    [blocks]
  );

  const startListening = useCallback(() => {
    if (!bookmark) {
      return;
    }
    playAudio({
      id: bookmark.id,
      title: bookmark.title,
      paragraphs: speechParagraphs,
    });
  }, [bookmark, playAudio, speechParagraphs]);

  useEffect(() => {
    let active = true;
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    latestProgress.current = null;
    lastSavedProgress.current = -1;
    savedProgressRef.current = null;
    blockPositions.current.clear();
    blockLayoutsRef.current.clear();
    textLinesRef.current.clear();
    restoredRef.current = false;
    setAnnotations([]);
    setAnnotationsStatus("loading");
    setAnnotationVisible(false);
    setAnnotationKey(null);
    setActiveAnnotationId(null);
    setAnnotateMode(false);
    clearTextSelection();
    setViewerImage(null);
    setSearchVisible(false);
    setProgressHydrated(false);
    setReadingProgress(0);
    setPageIndex(0);
    pageIndexRef.current = 0;
    pendingPageRef.current = null;
    isDraggingRef.current = false;
    if (tapTimerRef.current) {
      clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
    }
    if (pageTurnRafRef.current !== null) {
      cancelAnimationFrame(pageTurnRafRef.current);
      pageTurnRafRef.current = null;
    }
    setCompleted(false);
    setChromeVisible(true);
    chromeVisibleRef.current = true;
    setMeasuredHeader(null);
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

  useEffect(() => {
    if (
      !progressHydrated ||
      restoredRef.current ||
      status !== "ready"
    ) {
      return;
    }
    const saved = savedProgressRef.current;
    if (!saved) {
      return;
    }

    if (preferences.paginate && pages.length > 0) {
      const targetRatio = saved.progress <= 0 ? 0 : Math.min(1, saved.progress);
      const index =
        targetRatio === 0
          ? 0
          : Math.max(
              0,
              Math.min(
                pages.length - 1,
                Math.floor(targetRatio * pages.length - 0.0001)
              )
            );
      setPageIndex(index);
      pageIndexRef.current = index;
      pendingPageRef.current = { page: index, until: Date.now() + 600 };
      const nextProgress = (index + 1) / pages.length;
      setReadingProgress(nextProgress);
      latestProgress.current = {
        progress: nextProgress,
        offset: 0,
        pageIndex: index,
        mode: "pages",
        completed: saved.completed,
      };
      restoredRef.current = true;
      requestAnimationFrame(() => {
        pagesRef.current?.setPageWithoutAnimation(index);
      });
      return;
    }

    if (!preferences.paginate && contentHeight > 0 && viewportHeight > 0) {
      const maxOffset = Math.max(0, contentHeight - viewportHeight);
      const y =
        saved.mode === "scroll"
          ? Math.min(maxOffset, saved.offset)
          : saved.progress * maxOffset;
      scrollRef.current?.scrollTo({ y, animated: false });
      scrollOffsetRef.current = y;
      setReadingProgress(saved.progress);
      restoredRef.current = true;
    }
  }, [
    contentHeight,
    fontFamily,
    pages,
    preferences.align,
    preferences.fontSize,
    preferences.lineHeight,
    preferences.paginate,
    preferences.paragraphSpacing,
    preferences.width,
    progressHydrated,
    status,
    viewportHeight,
    width,
    height,
  ]);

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

  const persistProgress = (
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
  };

  persistProgressRef.current = persistProgress;

  const handleScroll = (event: {
    nativeEvent: { contentOffset: { y: number } };
  }) => {
    const maxOffset = Math.max(1, contentHeight - viewportHeight);
    const progress = Math.max(
      0,
      Math.min(1, event.nativeEvent.contentOffset.y / maxOffset)
    );
    const now = Date.now();
    if (
      Math.abs(progress - lastUiProgress.current) >= 0.01 ||
      now - lastUiProgressAt.current >= 100
    ) {
      lastUiProgress.current = progress;
      lastUiProgressAt.current = now;
      setReadingProgress(progress);
    }
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
    }
    const offset = event.nativeEvent.contentOffset.y;
    scrollOffsetRef.current = offset;
    if (textSelectionRef.current !== null) {
      const active = textSelectionRef.current;
      const layout = blockLayoutsRef.current.get(active.blockKey);
      if (layout) {
        const nextTop = layout.y - offset;
        const nextBottom = nextTop + layout.height;
        setTextSelection((current) =>
          current && current.blockKey === active.blockKey
            ? { ...current, anchorTop: nextTop, anchorBottom: nextBottom }
            : current
        );
      }
    }
    latestProgress.current = {
      progress,
      offset,
      pageIndex: 0,
      mode: "scroll",
      completed,
    };
    saveTimer.current = setTimeout(() => {
      persistProgress(progress, offset, 0, "scroll");
    }, 500);
  };

  const handlePageScrollStateChanged = useCallback(
    (event: { nativeEvent: { pageScrollState: string } }) => {
      const state = event.nativeEvent.pageScrollState;
      if (state === "dragging") {
        isDraggingRef.current = true;
        pendingPageRef.current = null;
        if (tapTimerRef.current) {
          clearTimeout(tapTimerRef.current);
          tapTimerRef.current = null;
        }
        if (pageTurnRafRef.current !== null) {
          cancelAnimationFrame(pageTurnRafRef.current);
          pageTurnRafRef.current = null;
        }
        if (textSelectionRef.current !== null) {
          clearTextSelection();
        }
      } else if (state === "idle") {
        if (isDraggingRef.current) {
          lastDragEndedAtRef.current = Date.now();
        }
        isDraggingRef.current = false;
      }
    },
    [clearTextSelection]
  );

  const handlePageChange = useCallback(
    (index: number) => {
      const pending = pendingPageRef.current;
      if (pending) {
        if (Date.now() < pending.until && index !== pending.page) {
          // Ignore stale settled events emitted for the previous page while
          // an imperative turn is completing.
          return;
        }
        if (index === pending.page || Date.now() >= pending.until) {
          pendingPageRef.current = null;
        }
      }
      setPageIndex(index);
      pageIndexRef.current = index;
      const count = pageCountRef.current;
      const progress = count > 0 ? (index + 1) / count : 0;
      setReadingProgress(progress);
      persistProgressRef.current(progress, 0, index, "pages");
    },
    []
  );

  const turnToPage = useCallback((nextIndex: number) => {
    const count = pageCountRef.current;
    if (count === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(count - 1, nextIndex));
    const current = pageIndexRef.current;
    if (clamped === current) {
      return;
    }
    pageIndexRef.current = clamped;
    pendingPageRef.current = { page: clamped, until: Date.now() + 600 };
    if (textSelectionRef.current !== null) {
      clearTextSelection();
    }
    setPageIndex(clamped);
    const progress = (clamped + 1) / count;
    setReadingProgress(progress);
    persistProgressRef.current(progress, 0, clamped, "pages");
    if (pageTurnRafRef.current !== null) {
      cancelAnimationFrame(pageTurnRafRef.current);
    }
    // Instant jump avoids ComposePagerView's animateScrollToPage mid-flight
    // cancel/snap-back race when pageIndex re-renders; swipe gestures remain
    // smoothly animated.
    pageTurnRafRef.current = requestAnimationFrame(() => {
      pageTurnRafRef.current = null;
      pagesRef.current?.setPageWithoutAnimation(clamped);
    });
  }, [clearTextSelection]);

  const handlePageTap = useCallback(
    (x: number) => {
      const tappedAt = Date.now();
      if (isDraggingRef.current || tappedAt - lastDragEndedAtRef.current < 160) {
        return;
      }
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
      }
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        if (
          isDraggingRef.current ||
          Math.abs(interactiveTouchAtRef.current - tappedAt) < 180
        ) {
          return;
        }
        // When a text selection / highlight toolbar is active, a tap outside
        // dismisses it instead of turning a page or toggling chrome.
        if (textSelectionRef.current !== null) {
          clearTextSelection();
          return;
        }
        const zoneWidth =
          effectiveViewportWidth > 0 ? effectiveViewportWidth : width;
        const baseIndex =
          pendingPageRef.current && Date.now() < pendingPageRef.current.until
            ? pendingPageRef.current.page
            : pageIndexRef.current;
        if (x < zoneWidth * 0.25) {
          turnToPage(baseIndex - 1);
        } else if (x > zoneWidth * 0.75) {
          turnToPage(baseIndex + 1);
        } else {
          toggleChrome();
        }
      }, 40);
    },
    [clearTextSelection, effectiveViewportWidth, toggleChrome, turnToPage, width]
  );

  handlePageTapRef.current = handlePageTap;

  const tapEnabled =
    preferences.paginate &&
    hasPaginatedContent &&
    status === "ready" &&
    !annotateMode &&
    !viewerImage &&
    !settingsVisible &&
    !actionsVisible &&
    !searchVisible &&
    !annotationVisible &&
    !moveVisible;

  const pageTapConfig = useMemo(
    () => ({
      enabled: tapEnabled,
      disableReanimated: true,
      maxDuration: 260,
      maxDistance: 12,
      shouldCancelWhenOutside: true,
      cancelsTouchesInView: false,
      cancelsJSResponder: false,
      runOnJS: true,
      onActivate: (event: { x: number }) => {
        handlePageTapRef.current(event.x);
      },
    }),
    [tapEnabled]
  );

  const pageTapGesture = useTapGesture(pageTapConfig);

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
    if (preferences.paginate) {
      pagesRef.current?.setPage(0);
      persistProgress(0, 0, 0, "pages", completed);
    } else {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      persistProgress(0, 0, 0, "scroll", completed);
    }
  };

  const jumpToBlock = (
    blockIndex: number,
    blockKey: string,
    query = ""
  ) => {
    if (preferences.paginate && pages.length > 0) {
      const normalizedQuery = query.trim().toLowerCase();
      const pageByKey = pages.findIndex((candidate) =>
        candidate.blocks.some(
          (block) =>
            block.type !== "image" &&
            (block.sourceKey ?? blockAnnotationKey(block)) === blockKey
        )
      );
      const pageByMatch =
        normalizedQuery.length > 0
          ? pages.findIndex((candidate) =>
              candidate.blocks.some(
                (block) =>
                  block.type !== "image" &&
                  (block.sourceKey ?? blockAnnotationKey(block)) ===
                    blockKey &&
                  block.text.toLowerCase().includes(normalizedQuery)
              )
            )
          : -1;
      const page = pageByMatch >= 0 ? pageByMatch : pageByKey;
      if (page >= 0) {
        setPageIndex(page);
        pagesRef.current?.setPage(page);
        persistProgress((page + 1) / pages.length, 0, page, "pages", completed);
      }
      return;
    }

    const measured = blockPositions.current.get(blockKey);
    const ratio = blocks.length > 0 ? blockIndex / blocks.length : 0;
    const y =
      measured !== undefined
        ? Math.max(0, measured - 72)
        : ratio * Math.max(1, contentHeight - viewportHeight);
    scrollRef.current?.scrollTo({ y, animated: true });
    setReadingProgress(ratio);
  };

  const navigateSearch = (direction: -1 | 1) => {
    if (searchMatches.length === 0) {
      return;
    }
    const next =
      (searchCursor + direction + searchMatches.length) %
      searchMatches.length;
    setSearchCursor(next);
    const match = searchMatches[next];
    if (match) {
      jumpToBlock(match.index, match.key, searchQuery);
    }
  };

  useEffect(() => {
    if (!searchVisible || !searchQuery.trim() || searchMatches.length === 0) {
      return;
    }
    setSearchCursor(0);
    const match = searchMatches[0];
    if (match) {
      jumpToBlock(match.index, match.key, searchQuery);
    }
    // Jump as the query changes; arrow navigation is handled separately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, searchVisible]);

  const showAnnotationsUnavailable = () => {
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
    setAnnotateMode(true);
  };

  const openAnnotationFor = (key: string, existing?: ReaderAnnotation | null) => {
    if (
      annotationsStatus !== "ready" ||
      annotationWritePending ||
      annotationWriteRef.current
    ) {
      showAnnotationsUnavailable();
      return;
    }
    setAnnotationKey(key);
    setActiveAnnotationId(existing?.id ?? null);
    setAnnotationVisible(true);
    setAnnotateMode(false);
    haptics.light();
  };

  const startWordSelection = (
    blockKey: string,
    blockText: string,
    event: GestureResponderEvent,
    paginated: boolean,
    sourceOffset = 0,
    fullBlockText = blockText
  ) => {
    const tokens = tokenizeWords(blockText);
    if (tokens.length === 0) {
      return;
    }
    const { locationX = 0, locationY = 0 } = event.nativeEvent;
    const lines = textLinesRef.current.get(blockKey);
    const { wordIndex, lineTop, lineBottom } = resolveWordIndexFromPoint(
      blockText,
      tokens,
      locationX,
      locationY,
      lines,
      {
        width: innerTextWidth,
        fontSize: preferences.fontSize,
        lineHeight: bodyLineHeight,
        charWidthFactor,
      }
    );
    const layout = blockLayoutsRef.current.get(blockKey);
    const blockTopInViewport = paginated
      ? (layout?.y ?? 0)
      : (layout?.y ?? 0) - scrollOffsetRef.current;

    if (selectionCopyTimerRef.current) {
      clearTimeout(selectionCopyTimerRef.current);
      selectionCopyTimerRef.current = null;
    }
    setSelectionCopied(false);
    setTextSelection({
      blockKey,
      blockText,
      fullBlockText,
      sourceOffset,
      tokens,
      startWord: wordIndex,
      endWord: wordIndex,
      color: lastHighlightColor,
      anchorTop: blockTopInViewport + lineTop,
      anchorBottom: blockTopInViewport + lineBottom,
      pageIndex: pageIndexRef.current,
    });
    haptics.light();
  };

  const handleWordTap = (blockKey: string, wordIndex: number) => {
    interactiveTouchAtRef.current = Date.now();
    setTextSelection((current) => {
      if (!current || current.blockKey !== blockKey) {
        return current;
      }
      const nextRange = adjustWordRange(
        { startWord: current.startWord, endWord: current.endWord },
        wordIndex,
        current.tokens.length
      );
      if (
        nextRange.startWord === current.startWord &&
        nextRange.endWord === current.endWord
      ) {
        return current;
      }
      haptics.selection();
      return {
        ...current,
        ...nextRange,
      };
    });
  };

  const handleCopySelection = async () => {
    const active = textSelectionRef.current;
    if (!active) {
      return;
    }
    interactiveTouchAtRef.current = Date.now();
    const { selectedText } = buildSelectionPayload(
      active.blockText,
      active.tokens,
      active.startWord,
      active.endWord
    );
    try {
      await Clipboard.setStringAsync(selectedText);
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

  const savePartialHighlight = async () => {
    const active = textSelectionRef.current;
    if (!active) {
      return;
    }
    interactiveTouchAtRef.current = Date.now();
    if (
      annotationsStatus !== "ready" ||
      annotationWritePending ||
      annotationWriteRef.current
    ) {
      clearTextSelection();
      showAnnotationsUnavailable();
      return;
    }
    const localPayload = buildSelectionPayload(
      active.blockText,
      active.tokens,
      active.startWord,
      active.endWord
    );
    const startOffset = active.sourceOffset + localPayload.startOffset;
    const endOffset = active.sourceOffset + localPayload.endOffset;
    const { selectedText } = localPayload;
    const isFullParagraph =
      active.sourceOffset === 0 &&
      active.blockText.length === active.fullBlockText.length &&
      active.startWord === 0 &&
      active.endWord === active.tokens.length - 1;

    annotationWriteRef.current = true;
    setAnnotationWritePending(true);

    const next = annotations.filter((annotation) => {
      if (annotation.blockKey !== active.blockKey) {
        return true;
      }
      if (isFullParagraph) {
        // Full-paragraph selection replaces any legacy full-block highlight
        // or exact duplicate range.
        return !(
          annotation.startOffset === undefined ||
          (annotation.startOffset === startOffset &&
            annotation.endOffset === endOffset)
        );
      }
      return !(
        annotation.startOffset === startOffset &&
        annotation.endOffset === endOffset
      );
    });

    next.push({
      id: `${Date.now()}-${active.blockKey.slice(0, 16)}-${startOffset}`,
      blockKey: active.blockKey,
      color: active.color,
      note: "",
      createdAt: Date.now(),
      ...(isFullParagraph ? {} : { startOffset, endOffset, selectedText }),
    });

    try {
      await saveAnnotations(bookmarkId, next);
      setAnnotations(next);
      clearTextSelection();
      haptics.success();
      appSnackbar.show(isFullParagraph ? "Paragraph highlighted" : "Highlighted");
    } catch (error) {
      console.warn("[annotation-save-partial]", error);
      clearTextSelection();
      Alert.alert(
        "Highlight not saved",
        "The highlight could not be saved. Your previous highlights are unchanged."
      );
    } finally {
      annotationWriteRef.current = false;
      setAnnotationWritePending(false);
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
            annotation.startOffset === undefined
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
    });
    try {
      await saveAnnotations(bookmarkId, next);
      setAnnotations(next);
      setLastHighlightColor(color);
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

  useEffect(() => {
    let active = true;
    if (isUnlocked) {
      void isVaultBookmark(bookmarkId).then((isPrivate) => {
        if (active) {
          setBookmarkIsPrivate(isPrivate);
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
      setAnnotateMode(false);
      clearTextSelection();
      clearAudio();
      if (bookmarkIsPrivate) {
        navigateBack(router);
      } else {
        void reload();
      }
    }
    previousUnlocked.current = isUnlocked;
  }, [bookmarkIsPrivate, clearAudio, isUnlocked, reload, router]);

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

  const headingStyle = {
    ...bodyStyle,
    fontWeight: "700" as const,
    fontSize: preferences.fontSize + 4,
    lineHeight: Math.round(
      (preferences.fontSize + 4) * lineHeightMultiplier
    ),
    marginTop: 18,
  };

  const renderContent = (
    pageBlocks: ArticleBlock[],
    showTitle: boolean,
    paginated = false
  ) => (
    <>
      {showTitle ? (
        <View
          style={styles.articleHeader}
          onLayout={
            paginated
              ? (event) => {
                  const nextHeight = Math.ceil(event.nativeEvent.layout.height);
                  if (nextHeight <= 0) {
                    return;
                  }
                  setMeasuredHeader((current) => {
                    if (
                      current &&
                      current.key === headerMeasureKey &&
                      Math.abs(current.height - nextHeight) <= 2
                    ) {
                      return current;
                    }
                    return { key: headerMeasureKey, height: nextHeight };
                  });
                }
              : undefined
          }
        >
          <Text
            key={`title-${fontFamily}-${preferences.fontSize}`}
            style={[
              styles.title,
              {
                fontFamily,
                color: palette.text,
                fontSize: preferences.fontSize + 12,
                lineHeight: Math.round((preferences.fontSize + 12) * 1.2),
                includeFontPadding: !paginated,
              },
            ]}
          >
            {bookmark?.title}
          </Text>
          <Text
            style={[
              styles.meta,
              {
                color: palette.muted,
                fontFamily,
                includeFontPadding: !paginated,
              },
            ]}
          >
            {bookmark?.domain}
            {wordCount > 0
              ? ` · ${Math.max(1, Math.round(wordCount / 220))} min read`
              : ""}
          </Text>
        </View>
      ) : null}

      {pageBlocks.map((block, blockIndex) => {
        if (block.type === "image") {
          return (
            <ArticleImageBlock
              key={`image-${blockIndex}`}
              block={block}
              paginated={paginated}
              captionColor={palette.muted}
              fontFamily={fontFamily}
              onOpen={(image) => {
                interactiveTouchAtRef.current = Date.now();
                setViewerImage(image);
              }}
            />
          );
        }

        const contentKey = contentAnnotationKey(block);
        const blockKey = block.sourceKey ?? contentKey;
        const primaryMatches = annotationsByBlock.get(blockKey) ?? [];
        const legacyMatches =
          contentKey !== blockKey
            ? (annotationsByBlock.get(contentKey) ?? [])
            : [];
        const blockAnnotations =
          legacyMatches.length > 0
            ? [...primaryMatches, ...legacyMatches]
            : primaryMatches;
        const annotationTarget =
          primaryMatches.length > 0
            ? blockKey
            : legacyMatches.length > 0
              ? contentKey
              : blockKey;
        const fragmentOffset = block.sourceOffset ?? 0;
        const fragmentEnd = fragmentOffset + block.text.length;
        const fullBlockText = fullBlockTextByKey.get(blockKey) ?? block.text;
        const isSelectingBlock =
          textSelection?.blockKey === annotationTarget &&
          textSelection.sourceOffset === fragmentOffset &&
          textSelection.blockText === block.text;
        const selectionTint = isSelectingBlock
          ? tints[textSelection.color]
          : null;
        const notesToShow = blockAnnotations.filter((item) => Boolean(item.note));
        const fragmentAnnotations =
          fragmentOffset === 0 && block.text.length === fullBlockText.length
            ? blockAnnotations
            : blockAnnotations.flatMap((annotation) => {
                if (
                  annotation.startOffset === undefined ||
                  annotation.endOffset === undefined
                ) {
                  return [annotation];
                }
                const overlapStart = Math.max(
                  annotation.startOffset,
                  fragmentOffset
                );
                const overlapEnd = Math.min(annotation.endOffset, fragmentEnd);
                if (overlapEnd <= overlapStart) {
                  return [];
                }
                return [
                  {
                    ...annotation,
                    startOffset: overlapStart - fragmentOffset,
                    endOffset: overlapEnd - fragmentOffset,
                    selectedText: undefined,
                  },
                ];
              });
        const highlightSegments = !isSelectingBlock
          ? resolveBlockHighlightRanges(block.text, fragmentAnnotations)
          : [];

        return (
          <View
            key={`${block.type}-${blockIndex}-${fontFamily}-${preferences.fontSize}`}
            onLayout={(event) => {
              const { y, height: blockHeight } = event.nativeEvent.layout;
              blockPositions.current.set(blockKey, y);
              blockLayoutsRef.current.set(annotationTarget, {
                y,
                height: blockHeight,
              });
            }}
          >
            <Text
              selectable={false}
              suppressHighlighting
              textBreakStrategy="simple"
              accessibilityRole={block.type === "heading" ? "header" : undefined}
              onTextLayout={(event) => {
                textLinesRef.current.set(
                  annotationTarget,
                  event.nativeEvent.lines
                );
              }}
              onPress={
                annotateMode
                  ? () => {
                      interactiveTouchAtRef.current = Date.now();
                      openAnnotationFor(annotationTarget, blockAnnotations[0] ?? null);
                    }
                  : undefined
              }
              onLongPress={
                !annotateMode
                  ? (event) => {
                      interactiveTouchAtRef.current = Date.now();
                      startWordSelection(
                        annotationTarget,
                        block.text,
                        event,
                        paginated,
                        fragmentOffset,
                        fullBlockText
                      );
                    }
                  : undefined
              }
              style={[
                block.type === "heading"
                  ? headingStyle
                  : block.type === "quote"
                    ? [
                        styles.quote,
                        bodyStyle,
                        { borderLeftColor: palette.muted },
                      ]
                    : bodyStyle,
                paginated ? { includeFontPadding: false } : null,
              ]}
            >
              {isSelectingBlock && textSelection && selectionTint
                ? renderSelectableWords(
                    textSelection.blockText,
                    textSelection.tokens,
                    textSelection.startWord,
                    textSelection.endWord,
                    selectionTint,
                    darkReader ? "#FFFFFF" : "#1A1815",
                    (wordIndex) => handleWordTap(annotationTarget, wordIndex)
                  )
                : renderParagraphSegments(
                    block.text,
                    highlightSegments,
                    tints,
                    darkReader ? "#F6F3EC" : "#1B1916",
                    searchQuery,
                    annotateMode
                      ? null
                      : (url) => {
                          interactiveTouchAtRef.current = Date.now();
                          void openExternalUrl(url);
                        },
                    palette.text,
                    (annotation) => {
                      interactiveTouchAtRef.current = Date.now();
                      if (textSelectionRef.current !== null) {
                        clearTextSelection();
                      }
                      openAnnotationFor(annotation.blockKey, annotation);
                    }
                  )}
            </Text>
            {notesToShow.map((annotation) => (
              <Text
                key={`note-${annotation.id}`}
                style={[
                  styles.annotationNote,
                  {
                    color: palette.muted,
                    borderLeftColor:
                      tints[annotation.color]?.border ?? palette.muted,
                  },
                ]}
              >
                {annotation.note}
              </Text>
            ))}
          </View>
        );
      })}
    </>
  );

  const renderedPaginatedPages = useMemo(
    () =>
      preferences.paginate
        ? pages.map((item, index) => (
            <View
              key={item.key}
              style={[styles.page, { height: pageHeight }]}
            >
              <View style={paginatedContentStyle}>
                {renderContent(item.blocks, index === 0, true)}
              </View>
            </View>
          ))
        : null,
    // Rebuild page elements only when layout/content/appearance changes, never
    // on pageIndex updates, so ComposePagerView does not re-clone pages mid-turn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      pages,
      pageHeight,
      preferences.paginate,
      preferences.paragraphSpacing,
      preferences.width,
      preferences.fontSize,
      preferences.lineHeight,
      preferences.align,
      preferences.background,
      fontFamily,
      bookmark?.title,
      bookmark?.domain,
      wordCount,
      searchQuery,
      annotateMode,
      textSelection,
      annotationsByBlock,
      headerMeasureKey,
      contentWidth,
    ]
  );

  const toolbarTop = textSelection
    ? computeHighlightToolbarTop(
        textSelection.anchorTop,
        textSelection.anchorBottom,
        preferences.paginate ? pageHeight : Math.max(240, viewportHeight)
      )
    : 0;
  const selectionToolbarNode =
    textSelection && !annotateMode ? (
      <ReaderHighlightToolbar
        background={preferences.background}
        top={toolbarTop}
        activeColor={textSelection.color}
        isFullParagraph={
          textSelection.startWord === 0 &&
          textSelection.endWord === textSelection.tokens.length - 1
        }
        wordCount={Math.max(
          1,
          textSelection.endWord - textSelection.startWord + 1
        )}
        copied={selectionCopied}
        reduceMotion={reduceMotion}
        onSelectColor={(color) => {
          interactiveTouchAtRef.current = Date.now();
          setLastHighlightColor(color);
          setTextSelection((current) =>
            current ? { ...current, color } : current
          );
          haptics.selection();
        }}
        onHighlight={() => {
          void savePartialHighlight();
        }}
        onCopy={() => {
          void handleCopySelection();
        }}
        onSelectParagraph={() => {
          interactiveTouchAtRef.current = Date.now();
          haptics.selection();
          setTextSelection((current) =>
            current
              ? {
                  ...current,
                  startWord: 0,
                  endWord: Math.max(0, current.tokens.length - 1),
                }
              : current
          );
        }}
        onDismiss={() => {
          interactiveTouchAtRef.current = Date.now();
          clearTextSelection();
        }}
      />
    ) : null;

  return (
    <Screen style={{ backgroundColor: palette.background }}>
      <StatusBar
        style={
          preferences.background === "black" || preferences.background === "grey"
            ? "light"
            : "dark"
        }
      />
      {preferences.paginate ? (
        <View style={styles.headerSlot}>
          <Animated.View
            style={topBarAnimatedStyle}
            pointerEvents={topBarShown ? "auto" : "none"}
          >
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
      ) : !fullscreen ? (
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
      ) : null}

      {fullscreen ? (
        <View
          style={[
            styles.floatingTop,
            {
              top: insets.top + spacing[2],
              right: spacing[4],
              borderRadius: 24,
              backgroundColor: palette.text,
              elevation: 6,
              shadowColor: "#000000",
              shadowOpacity: 0.18,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 3 },
            },
          ]}
        >
          <IconButton
            icon="fullscreen-exit"
            label="Exit full-screen reading"
            onPress={toggleFullscreen}
            color={palette.background}
            inkColor={palette.background}
          />
        </View>
      ) : null}

      {status === "ready" && !preferences.paginate ? (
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
        matchCount={searchMatches.length}
        onQueryChange={setSearchQuery}
        onPrevious={() => navigateSearch(-1)}
        onNext={() => navigateSearch(1)}
        onClose={() => {
          setSearchVisible(false);
          setSearchQuery("");
        }}
      />

      {status === "loading" ? (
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
              {bookmark ? (
                <Button
                  label="Open in browser"
                  variant="filled"
                  onPress={() => {
                    void WebBrowser.openBrowserAsync(bookmark.originalUrl).catch(
                      () => openExternalUrl(bookmark.originalUrl)
                    );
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
      ) : (
        <>
          {preferences.paginate && hasPaginatedContent ? (
            <>
              <GestureDetector gesture={pageTapGesture}>
                <View
                  collapsable={false}
                  style={styles.pageViewport}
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
                  <PagerView
                    key="reader-pages"
                    ref={pagesRef}
                    style={styles.pageList}
                    initialPage={0}
                    offscreenPageLimit={1}
                    overScrollMode="never"
                    overdrag={false}
                    onPageScrollStateChanged={handlePageScrollStateChanged}
                    onPageSelected={(event) => {
                      handlePageChange(event.nativeEvent.position);
                    }}
                  >
                    {renderedPaginatedPages}
                  </PagerView>
                  {selectionToolbarNode}
                </View>
              </GestureDetector>

              <View
                pointerEvents="none"
                style={[
                  styles.bookFooter,
                  { paddingBottom: insets.bottom },
                ]}
              >
                <View style={[styles.bookFooterInner, contentWidthStyle]}>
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
                    {Math.min(pageIndex + 1, pages.length)} of {pages.length} ·{" "}
                    {Math.round(displayProgress * 100)}%
                  </Text>
                </View>
              </View>
            </>
          ) : (
            <View style={styles.pageViewport}>
              <ScrollView
                key="reader-scroll"
                ref={scrollRef}
                contentContainerStyle={sharedContentStyle}
                showsVerticalScrollIndicator={false}
                scrollEventThrottle={32}
                onScroll={handleScroll}
                onContentSizeChange={(_, nextHeight) => {
                  setContentHeight(nextHeight);
                }}
                onLayout={(event) => {
                  setViewportHeight(event.nativeEvent.layout.height);
                }}
              >
                {renderContent(keyedBlocks, true)}
              </ScrollView>
              {selectionToolbarNode}
            </View>
          )}
        </>
      )}

      <ReaderActionMenu
        visible={actionsVisible}
        anchor={actionsAnchor}
        completed={completed}
        onClose={() => setActionsVisible(false)}
        onDelete={confirmDelete}
        onOpenBrowser={() => {
          if (bookmark) {
            void openExternalUrl(bookmark.originalUrl);
          }
        }}
        onShare={() => {
          void share();
        }}
        onMove={() => {
          void openMove();
        }}
        onSearch={() => setSearchVisible(true)}
        onAnnotate={() => {
          beginAnnotate();
        }}
        onListen={startListening}
        onToggleCompleted={toggleCompleted}
        onJumpToTop={jumpToTop}
      />

      <ReaderSettingsSheet
        visible={settingsVisible}
        preferences={preferences}
        onClose={() => setSettingsVisible(false)}
        onFontChange={(font) => animateReaderLayout(() => setFont(font))}
        onFontSizeChange={(size) => animateReaderLayout(() => setFontSize(size))}
        onLineHeightChange={(heightValue) =>
          animateReaderLayout(() => setLineHeight(heightValue))
        }
        onParagraphSpacingChange={(value) =>
          animateReaderLayout(() => setParagraphSpacing(value))
        }
        onWidthChange={(value) => animateReaderLayout(() => setWidth(value))}
        onAlignChange={(value) => animateReaderLayout(() => setAlign(value))}
        onBackgroundChange={setBackground}
        onPaginateChange={(value) =>
          animateReaderLayout(() => setPaginate(value))
        }
      />

      <ReaderAnnotationSheet
        visible={annotationVisible}
        initialColor={activeAnnotation?.color ?? lastHighlightColor}
        initialNote={activeAnnotation?.note ?? ""}
        selectedText={activeAnnotation?.selectedText}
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

/**
 * Renders interactive word-by-word selection spans so the user can tap any
 * word to expand or trim the exact start/end phrase inside a paragraph.
 */
function renderSelectableWords(
  text: string,
  tokens: WordToken[],
  startWord: number,
  endWord: number,
  tint: { background: string; border: string },
  selectedTextColor: string,
  onWordPress: (wordIndex: number) => void
) {
  const nodes: ReactNode[] = [];
  let cursor = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.start > cursor) {
      const gap = text.slice(cursor, token.start);
      const insideSelection = i > startWord && i <= endWord;
      nodes.push(
        insideSelection ? (
          <Text
            key={`gap-${i}`}
            style={{
              backgroundColor: tint.background,
              color: selectedTextColor,
              textDecorationLine: "underline",
              textDecorationColor: tint.border,
            }}
          >
            {gap}
          </Text>
        ) : (
          gap
        )
      );
    }

    const isSelected = i >= startWord && i <= endWord;
    nodes.push(
      <Text
        key={`word-${i}`}
        suppressHighlighting
        onPress={() => onWordPress(i)}
        style={
          isSelected
            ? {
                backgroundColor: tint.background,
                color: selectedTextColor,
                textDecorationLine: "underline",
                textDecorationColor: tint.border,
              }
            : undefined
        }
      >
        {token.text}
      </Text>
    );
    cursor = token.end;
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

/**
 * Renders paragraph text with inline partial-range (or legacy full-paragraph)
 * highlights, preserving links and search matches cleanly.
 */
function renderParagraphSegments(
  text: string,
  segments: { start: number; end: number; annotation: ReaderAnnotation }[],
  tints: Record<HighlightColor, { background: string; border: string }>,
  highlightTextColor: string,
  query: string,
  onLink: ((url: string) => void) | null,
  linkColor: string,
  onHighlightPress: (annotation: ReaderAnnotation) => void
) {
  if (segments.length === 0) {
    return renderInlineText(text, query, onLink, linkColor);
  }

  const nodes: ReactNode[] = [];
  let cursor = 0;

  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (segment.start > cursor) {
      nodes.push(
        <Text key={`plain-${i}`}>
          {renderInlineText(
            text.slice(cursor, segment.start),
            query,
            onLink,
            linkColor
          )}
        </Text>
      );
    }

    const tint = tints[segment.annotation.color];
    nodes.push(
      <Text
        key={`hl-${segment.annotation.id}-${i}`}
        suppressHighlighting
        onPress={() => onHighlightPress(segment.annotation)}
        style={{
          backgroundColor: tint.background,
          color: highlightTextColor,
          textDecorationLine: "underline",
          textDecorationColor: tint.border,
        }}
      >
        {renderInlineText(
          text.slice(segment.start, segment.end),
          query,
          null,
          highlightTextColor
        )}
      </Text>
    );
    cursor = segment.end;
  }

  if (cursor < text.length) {
    nodes.push(
      <Text key="plain-tail">
        {renderInlineText(text.slice(cursor), query, onLink, linkColor)}
      </Text>
    );
  }

  return nodes;
}

/**
 * Splits article text into search highlights and tappable external links.
 */
function renderInlineText(
  text: string,
  query: string,
  onLink: ((url: string) => void) | null,
  linkColor: string
) {
  const nodes: ReactNode[] = [];
  const urlPattern = /https?:\/\/[^\s)]+/gi;
  let cursor = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  const pushText = (value: string) => {
    if (!value) {
      return;
    }
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      nodes.push(value);
      return;
    }
    const lower = value.toLowerCase();
    let index = 0;
    let found = lower.indexOf(normalizedQuery, index);
    if (found < 0) {
      nodes.push(value);
      return;
    }
    while (found >= 0) {
      if (found > index) {
        nodes.push(value.slice(index, found));
      }
      const end = found + normalizedQuery.length;
      nodes.push(
        <Text key={`hit-${key++}`} style={styles.searchHit}>
          {value.slice(found, end)}
        </Text>
      );
      index = end;
      found = lower.indexOf(normalizedQuery, index);
    }
    if (index < value.length) {
      nodes.push(value.slice(index));
    }
  };

  while ((match = urlPattern.exec(text))) {
    pushText(text.slice(cursor, match.index));
    const url = match[0].replace(/[.,;:!?]+$/, "");
    nodes.push(
      <Text
        key={`link-${key++}`}
        suppressHighlighting
        style={[styles.link, { color: linkColor }]}
        onPress={
          onLink
            ? () => {
                onLink(url);
              }
            : undefined
        }
      >
        {url}
      </Text>
    );
    cursor = match.index + url.length;
    if (url.length < match[0].length) {
      pushText(match[0].slice(url.length));
      cursor = match.index + match[0].length;
    }
  }
  pushText(text.slice(cursor));
  return nodes;
}

/**
 * Renders an article image and hides tiny inline icons or social badges that
 * would otherwise be enlarged to a full-width image.
 */
function ArticleImageBlock({
  block,
  paginated,
  captionColor,
  fontFamily,
  onOpen,
}: {
  block: Extract<ArticleBlock, { type: "image" }>;
  paginated: boolean;
  captionColor: string;
  fontFamily: string;
  onOpen: (image: { src: string; alt: string }) => void;
}) {
  const [hidden, setHidden] = useState(false);
  const localSource = block.localSrc
    ? resolvePreviewImageUri(block.localSrc)
    : null;
  const [source, setSource] = useState(localSource ?? block.src);

  useEffect(() => {
    setSource(localSource ?? block.src);
  }, [block.src, localSource]);

  if (hidden) {
    return null;
  }

  return (
    <Pressable
      onPress={() => onOpen({ src: source, alt: block.alt })}
      accessibilityRole="imagebutton"
      accessibilityLabel={block.alt || "View article image"}
    >
      <View style={styles.imageBlock}>
        <Image
          source={{ uri: source }}
          style={[styles.image, paginated && styles.pageImage]}
          contentFit="cover"
          cachePolicy="memory"
          transition={150}
          accessibilityLabel={block.alt}
          onLoad={(event) => {
            if (event.source.width < 140 || event.source.height < 100) {
              setHidden(true);
            }
          }}
          onError={() => {
            if (source !== block.src) {
              setSource(block.src);
            } else {
              setHidden(true);
            }
          }}
        />
        {block.alt && block.alt !== "Article image" ? (
          <Text
            style={[styles.caption, { color: captionColor, fontFamily }]}
          >
            {block.alt}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * Reader page rendering helpers begin here.
 */
