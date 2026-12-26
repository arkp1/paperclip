import assert from "node:assert/strict";
import { test } from "node:test";

import {
  estimateReadMinutes,
  filterBookmarkList,
  isQuickBookmarkItem,
  isUnreadBookmarkItem,
} from "../src/features/bookmarks/utils/bookmarkFilters.ts";

test("estimateReadMinutes handles missing, zero, and valid word counts", () => {
  assert.equal(estimateReadMinutes(null), null);
  assert.equal(estimateReadMinutes(undefined), null);
  assert.equal(estimateReadMinutes(0), null);
  assert.equal(estimateReadMinutes(-50), null);
  assert.equal(estimateReadMinutes(50), 1);
  assert.equal(estimateReadMinutes(1100), 5);
  assert.equal(estimateReadMinutes(1320), 6);
});

test("filterBookmarkList matches Home semantics for All, Unread, and Quick", () => {
  const items = [
    { id: "unread-quick", readingProgress: null, wordCount: 880 },
    { id: "unread-long", readingProgress: 0.02, wordCount: 2200 },
    { id: "in-progress-quick", readingProgress: 0.45, wordCount: 440 },
    { id: "finished-no-wc", readingProgress: 0.98, wordCount: null },
  ];

  assert.deepEqual(
    filterBookmarkList(items, "all").map((item) => item.id),
    ["unread-quick", "unread-long", "in-progress-quick", "finished-no-wc"]
  );
  assert.deepEqual(
    filterBookmarkList(items, "unread").map((item) => item.id),
    ["unread-quick", "unread-long"]
  );
  assert.deepEqual(
    filterBookmarkList(items, "quick").map((item) => item.id),
    ["unread-quick", "in-progress-quick"]
  );
  assert.equal(isUnreadBookmarkItem(items[0]), true);
  assert.equal(isUnreadBookmarkItem(items[2]), false);
  assert.equal(isQuickBookmarkItem(items[2]), true);
  assert.equal(isQuickBookmarkItem(items[1]), false);
});
