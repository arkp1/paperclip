import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildFolderPreviewMap,
  formatFolderPocketMeta,
  isFolderBookmarkUnread,
  isValidPreviewImagePath,
  parseReadingProgressValue,
  resolveFolderPreviewPaths,
} from "../src/features/folders/utils/folderPreviewMap.ts";

test("isValidPreviewImagePath trims valid values and rejects empty/sentinel strings", () => {
  assert.equal(isValidPreviewImagePath("  https://example.com/a.jpg  "), "https://example.com/a.jpg");
  assert.equal(isValidPreviewImagePath("paperclip/previews/public/a.jpg"), "paperclip/previews/public/a.jpg");
  assert.equal(isValidPreviewImagePath(""), null);
  assert.equal(isValidPreviewImagePath("   "), null);
  assert.equal(isValidPreviewImagePath("null"), null);
  assert.equal(isValidPreviewImagePath("undefined"), null);
  assert.equal(isValidPreviewImagePath(null), null);
  assert.equal(isValidPreviewImagePath(undefined), null);
});

test("parseReadingProgressValue and isFolderBookmarkUnread match Home unread threshold", () => {
  assert.equal(parseReadingProgressValue(null), null);
  assert.equal(parseReadingProgressValue("not-json"), null);
  assert.equal(parseReadingProgressValue(JSON.stringify({ progress: 0.42 })), 0.42);
  assert.equal(parseReadingProgressValue(JSON.stringify({ progress: 1.5 })), 1);
  assert.equal(parseReadingProgressValue(JSON.stringify({ progress: -0.2 })), 0);

  assert.equal(isFolderBookmarkUnread(null), true);
  assert.equal(isFolderBookmarkUnread(0), true);
  assert.equal(isFolderBookmarkUnread(0.03), true);
  assert.equal(isFolderBookmarkUnread(0.04), false);
  assert.equal(isFolderBookmarkUnread(1), false);
});

test("buildFolderPreviewMap handles 0/1/2/3+ images, deduplication, and unread counts", () => {
  const map = buildFolderPreviewMap([
    // f0: text-only (0 valid images), 2 unread, 1 read
    { folderId: "f0", previewImagePath: null, readingProgress: null },
    { folderId: "f0", previewImagePath: "   ", readingProgress: 0.02 },
    { folderId: "f0", previewImagePath: "undefined", readingProgress: 0.6 },
    // f1: 1 image
    { folderId: "f1", previewImagePath: "img/one.jpg", readingProgress: 0.5 },
    // f2: 2 images + duplicate
    { folderId: "f2", previewImagePath: "img/a.jpg", readingProgress: 0 },
    { folderId: "f2", previewImagePath: "img/a.jpg", readingProgress: 0 },
    { folderId: "f2", previewImagePath: "img/b.jpg", readingProgress: 0.9 },
    // f3: 4+ distinct images -> capped at 3, supports readingProgressRaw JSON
    { folderId: "f3", previewImagePath: "img/1.jpg", readingProgressRaw: '{"progress":0.01}' },
    { folderId: "f3", previewImagePath: "img/2.jpg", readingProgressRaw: '{"progress":0.5}' },
    { folderId: "f3", previewImagePath: "img/1.jpg", readingProgressRaw: '{"progress":0}' },
    { folderId: "f3", previewImagePath: "img/3.jpg", readingProgressRaw: null },
    { folderId: "f3", previewImagePath: "img/4.jpg", readingProgressRaw: '{"progress":0.8}' },
    // Uncategorized skipped
    { folderId: null, previewImagePath: "img/skip.jpg", readingProgress: 0 },
    // imageUrl fallback field supported
    { folderId: "f4", imageUrl: "https://cdn.example.com/hero.webp", readingProgress: null },
  ]);

  assert.deepEqual(map.get("f0"), { previewUrls: [], totalCount: 3, unreadCount: 2 });
  assert.deepEqual(map.get("f1"), { previewUrls: ["img/one.jpg"], totalCount: 1, unreadCount: 0 });
  assert.deepEqual(map.get("f2"), { previewUrls: ["img/a.jpg", "img/b.jpg"], totalCount: 3, unreadCount: 2 });
  assert.deepEqual(map.get("f3"), {
    previewUrls: ["img/1.jpg", "img/2.jpg", "img/3.jpg"],
    totalCount: 5,
    unreadCount: 3,
  });
  assert.deepEqual(map.get("f4"), {
    previewUrls: ["https://cdn.example.com/hero.webp"],
    totalCount: 1,
    unreadCount: 1,
  });
  assert.equal(map.has("null"), false);
});

test("buildFolderPreviewMap and resolveFolderPreviewPaths strictly mask private/locked folders", () => {
  const privateIds = new Set(["secret-folder"]);
  const map = buildFolderPreviewMap(
    [
      { folderId: "secret-folder", previewImagePath: "img/leak.jpg", readingProgress: 0 },
      { folderId: "inline-private", previewImagePath: "img/leak2.jpg", isPrivate: true, readingProgress: 0 },
      { folderId: "public-folder", previewImagePath: "img/ok.jpg", readingProgress: 0 },
    ],
    privateIds
  );

  assert.deepEqual(map.get("secret-folder")?.previewUrls, []);
  assert.deepEqual(map.get("inline-private")?.previewUrls, []);
  assert.deepEqual(map.get("public-folder")?.previewUrls, ["img/ok.jpg"]);

  assert.deepEqual(
    resolveFolderPreviewPaths(
      { id: "secret-folder", isPrivate: true, previewThumbnails: ["img/leak.jpg"] },
      map
    ),
    []
  );
  assert.deepEqual(
    resolveFolderPreviewPaths({
      id: "public-folder",
      isPrivate: false,
      previewThumbnails: ["img/a.jpg", "img/a.jpg", "img/b.jpg", "img/c.jpg", "img/d.jpg"],
    }),
    ["img/a.jpg", "img/b.jpg", "img/c.jpg"]
  );
});

test("formatFolderPocketMeta formats empty, all-read, unread, and locked states", () => {
  assert.equal(formatFolderPocketMeta(null, null, true), "Locked");
  assert.equal(formatFolderPocketMeta(0, 0, false), "Empty");
  assert.equal(formatFolderPocketMeta(1, 0, false), "1 link");
  assert.equal(formatFolderPocketMeta(1, 1, false), "1 link · 1 unread");
  assert.equal(formatFolderPocketMeta(5, 0, false), "5 links");
  assert.equal(formatFolderPocketMeta(5, 2, false), "5 links · 2 unread");
  assert.equal(formatFolderPocketMeta(2, 9, false), "2 links · 2 unread");
});

test("guardrails: PeekingFolderCard is memoized, masks private folders, and Home/Folders wire it", () => {
  const cardSource = readFileSync(
    new URL("../src/features/folders/components/PeekingFolderCard.tsx", import.meta.url),
    "utf8"
  );
  assert.match(cardSource, /export const PeekingFolderCard = memo\(/);
  assert.match(cardSource, /if \(folder\.isPrivate\)\s*\{\s*return \[\];\s*\}/);
  assert.match(cardSource, /transition=\{0\}/);
  assert.match(cardSource, /onError=/);

  const foldersSource = readFileSync(
    new URL("../src/features/folders/screens/FoldersScreen.tsx", import.meta.url),
    "utf8"
  );
  assert.match(foldersSource, /<PeekingFolderCard[\s\S]*variant="grid"/);
  assert.match(foldersSource, /title="Vault"/);

  const homeSource = readFileSync(
    new URL("../src/features/home/screens/HomeScreen.tsx", import.meta.url),
    "utf8"
  );
  assert.match(homeSource, /<PeekingFolderCard[\s\S]*variant="compact"/);
});
