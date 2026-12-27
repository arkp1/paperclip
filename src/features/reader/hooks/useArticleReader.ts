import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import type { Bookmark } from "@/features/bookmarks/types";
import { getReadableBookmarkById } from "@/features/bookmarks/data/bookmarkRepository";
import {
  loadArticle,
  NeedsWebViewError,
  saveWebViewExtractedArticle,
  type ArticleBlock,
} from "@/features/reader/services/articleService";
import type { WebViewExtractionPayload } from "@/features/reader/utils/webViewExtractionScript";

type ReaderState = {
  bookmark: Bookmark | null;
  blocks: ArticleBlock[];
  wordCount: number;
  status: "loading" | "extracting_webview" | "ready" | "not_found" | "error";
  errorMessage: string | null;
  fallbackToOriginal: boolean;
  extractionRun: number;
};

/**
 * Some publishers repeat the headline as the first H1 in the article body.
 * The reader already renders the saved title, so drop a leading heading that
 * matches it without altering the cached article.
 */
function withoutRepeatedTitle(
  blocks: ArticleBlock[],
  title: string
): ArticleBlock[] {
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/[“”"'’]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const target = normalize(title);
  let index = 0;
  while (index < blocks.length) {
    const block = blocks[index];
    if (block.type !== "heading" || normalize(block.text) !== target) {
      break;
    }
    index += 1;
  }
  return index === 0 ? blocks : blocks.slice(index);
}

/**
 * Loads the readable bookmark and cached article text. When Tier 1 fast fetch
 * is blocked or returns insufficient text (< 120 words), transitions to Tier 2
 * offscreen WebView + Readability extraction before falling back to an error
 * state with an interactive Web View escape hatch.
 */
export function useArticleReader(bookmarkId: string, ready = true) {
  const [state, setState] = useState<ReaderState>({
    bookmark: null,
    blocks: [],
    wordCount: 0,
    status: "loading",
    errorMessage: null,
    fallbackToOriginal: false,
    extractionRun: 0,
  });
  const generation = useRef(0);

  const load = useCallback(
    async (force = false) => {
      const run = generation.current + 1;
      generation.current = run;
      setState((previous) => ({
        bookmark: previous.bookmark,
        blocks: [],
        wordCount: 0,
        status: "loading",
        errorMessage: null,
        fallbackToOriginal: false,
        extractionRun: run,
      }));

      let loadedBookmark: Bookmark | null = null;

      try {
        loadedBookmark = await getReadableBookmarkById(bookmarkId);
        if (run !== generation.current) {
          return;
        }

        if (!loadedBookmark) {
          setState({
            bookmark: null,
            blocks: [],
            wordCount: 0,
            status: "not_found",
            errorMessage: null,
            fallbackToOriginal: false,
            extractionRun: run,
          });
          return;
        }

        const article = await loadArticle(bookmarkId, force);
        if (run !== generation.current) {
          return;
        }

        setState({
          bookmark: loadedBookmark,
          blocks: withoutRepeatedTitle(article.blocks, loadedBookmark.title),
          wordCount: article.wordCount,
          status: "ready",
          errorMessage: null,
          fallbackToOriginal: false,
          extractionRun: run,
        });
      } catch (error) {
        if (run !== generation.current) {
          return;
        }

        const isNonArticle =
          error instanceof Error &&
          /cannot be read in the app|not an article page/i.test(error.message);

        if (loadedBookmark && !isNonArticle) {
          if (error instanceof NeedsWebViewError) {
            console.warn(
              "[reader]",
              loadedBookmark.originalUrl,
              "Tier 1 insufficient -> Tier 2 WebView:",
              error.message
            );
          } else {
            console.warn(
              "[reader]",
              loadedBookmark.originalUrl,
              "Tier 1 failed -> Tier 2 WebView:",
              error
            );
          }
          setState({
            bookmark: loadedBookmark,
            blocks: [],
            wordCount: 0,
            status: "extracting_webview",
            errorMessage: null,
            fallbackToOriginal: false,
            extractionRun: run,
          });
          return;
        }

        console.warn("Could not load the article.", error);
        setState((previous) => ({
          ...previous,
          bookmark: loadedBookmark ?? previous.bookmark,
          status: "error",
          errorMessage:
            "This article could not be prepared automatically. Open it in your browser or try again.",
          fallbackToOriginal: false,
        }));
      }
    },
    [bookmarkId]
  );

  const completeWebViewExtraction = useCallback(
    async (
      payload: WebViewExtractionPayload,
      minWords = 60
    ): Promise<boolean> => {
      const run = generation.current;
      try {
        const saved = await saveWebViewExtractedArticle(
          bookmarkId,
          payload,
          minWords
        );
        if (run !== generation.current) {
          return false;
        }
        if (!saved) {
          return false;
        }
        const latestBookmark = await getReadableBookmarkById(bookmarkId);
        if (run !== generation.current) {
          return false;
        }
        const displayTitle =
          latestBookmark?.title ?? payload.title ?? "";
        setState((previous) => ({
          bookmark: latestBookmark ?? previous.bookmark,
          blocks: withoutRepeatedTitle(saved.blocks, displayTitle),
          wordCount: saved.wordCount,
          status: "ready",
          errorMessage: null,
          fallbackToOriginal: false,
          extractionRun: run,
        }));
        return true;
      } catch (error) {
        console.warn("[reader:webview]", "save failed", error);
        return false;
      }
    },
    [bookmarkId]
  );

  const failWebViewExtraction = useCallback((reason: string) => {
    console.warn("[reader:webview]", "extraction failed:", reason);
    setState((previous) => {
      if (previous.status !== "extracting_webview") {
        return previous;
      }
      return {
        ...previous,
        status: "error",
        errorMessage:
          "This article could not be prepared automatically. Open it in your browser or try again.",
        fallbackToOriginal: false,
      };
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!ready) {
        return;
      }
      void load(false);
    }, [load, ready])
  );

  return {
    ...state,
    reload: load,
    completeWebViewExtraction,
    failWebViewExtraction,
  };
}
