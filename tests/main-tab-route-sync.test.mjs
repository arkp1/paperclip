import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  indexForMainTabPath,
  shouldSyncMainTabRoute,
} from "../src/features/navigation/mainTabRouteSync.ts";

test("indexForMainTabPath maps only the three main tab routes", () => {
  assert.equal(indexForMainTabPath("/"), 0);
  assert.equal(indexForMainTabPath("/folders"), 1);
  assert.equal(indexForMainTabPath("/settings"), 2);

  assert.equal(indexForMainTabPath("/search"), null);
  assert.equal(indexForMainTabPath("/bookmarks/all"), null);
  assert.equal(indexForMainTabPath("/bookmarks/favourites"), null);
  assert.equal(indexForMainTabPath("/bookmarks/uncategorized"), null);
  assert.equal(indexForMainTabPath("/folders/private"), null);
  assert.equal(indexForMainTabPath("/folders/abc123"), null);
  assert.equal(indexForMainTabPath("/read/xyz"), null);
  assert.equal(indexForMainTabPath("/backup"), null);
});

test("shouldSyncMainTabRoute blocks navigation while child route is active or unfocused", () => {
  // Child route active (even if focus flag lags).
  assert.equal(
    shouldSyncMainTabRoute({
      targetIndex: 1,
      targetPath: "/folders",
      currentPathname: "/search",
      isMainShellFocused: true,
    }),
    false
  );
  assert.equal(
    shouldSyncMainTabRoute({
      targetIndex: 0,
      targetPath: "/",
      currentPathname: "/folders/custom-123",
      isMainShellFocused: true,
    }),
    false
  );

  // Main shell unfocused (transitioning to a child route before pathname updates).
  assert.equal(
    shouldSyncMainTabRoute({
      targetIndex: 1,
      targetPath: "/folders",
      currentPathname: "/",
      isMainShellFocused: false,
    }),
    false
  );

  // Stale transition token invalidated by blur / newer tab change.
  assert.equal(
    shouldSyncMainTabRoute({
      targetIndex: 1,
      targetPath: "/folders",
      currentPathname: "/",
      isMainShellFocused: true,
      startedToken: 3,
      currentToken: 4,
    }),
    false
  );

  // Already on the target tab: never re-navigate.
  assert.equal(
    shouldSyncMainTabRoute({
      targetIndex: 1,
      targetPath: "/folders",
      currentPathname: "/folders",
      isMainShellFocused: true,
    }),
    false
  );

  // Focused on a different main tab with matching token: sync allowed.
  assert.equal(
    shouldSyncMainTabRoute({
      targetIndex: 1,
      targetPath: "/folders",
      currentPathname: "/",
      isMainShellFocused: true,
      startedToken: 5,
      currentToken: 5,
    }),
    true
  );
});

test("MainSwipePager never calls router.navigate inside a delayed withSpring callback", () => {
  const source = readFileSync(
    "src/features/navigation/MainSwipePager.tsx",
    "utf8"
  );

  assert.doesNotMatch(source, /withSpring\([^;]*syncRouteIfActive/);
  assert.doesNotMatch(source, /withSpring\([^;]*router\.navigate/);
  assert.match(source, /navigation\.addListener\("blur"/);
  assert.match(source, /shouldSyncMainTabRoute\(/);
  assert.match(source, /cancelAnimation\(progress\)/);
});
