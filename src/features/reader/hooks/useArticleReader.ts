import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import type { Bookmark } from "@/features/bookmarks/types";
import { getReadableBookmarkById } from "@/features/bookmarks/data/bookmarkRepository";
import {
  loadArticle,
  type ArticleBlock,
} from "@/features/reader/services/articleService";

type ReaderState = {
  bookmark: Bookmark | null;
  blocks: ArticleBlock[];
  wordCount: number;
  status: "loading" | "ready" | "not_found" | "error";
  errorMessage: string | null;
  fallbackToOriginal: boolean;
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
 * Loads the readable bookmark and cached article text. A generation guard
 * prevents stale requests from overwriting newer reader state.
 */
export function useArticleReader(bookmarkId: string) {
  const [state, setState] = useState<ReaderState>({
    bookmark: null,
    blocks: [],
    wordCount: 0,
    status: "loading",
    errorMessage: null,
    fallbackToOriginal: false,
  });
  const generation = useRef(0);

  const load = useCallback(async () => {
    const run = generation.current + 1;
    generation.current = run;
    setState({
      bookmark: null,
      blocks: [],
      wordCount: 0,
      status: "loading",
      errorMessage: null,
      fallbackToOriginal: false,
    });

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
        });
        return;
      }

      const article = await loadArticle(bookmarkId);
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
      });
    } catch (error) {
      if (run !== generation.current) {
        return;
      }
      console.warn("Could not load the article.", error);
      setState((previous) => ({
        ...previous,
        bookmark: loadedBookmark ?? previous.bookmark,
        status: "error",
        errorMessage:
          "This article could not be prepared. Open the original or try refreshing the link.",
        fallbackToOriginal:
          error instanceof Error &&
          /No readable article text|not an article page/i.test(error.message),
      }));
    }
  }, [bookmarkId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return { ...state, reload: load };
}
