import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createScreenCaptureScope } from "../src/core/security/screenCaptureScope.ts";

test("screenCaptureScope prevents capture only while a private screen token is held", () => {
  const events = [];
  const flushes = [];
  const scope = createScreenCaptureScope({
    prevent: () => {
      events.push("prevent");
    },
    allow: () => {
      events.push("allow");
    },
    scheduleAllow: (flush) => {
      flushes.push(flush);
    },
  });

  // Public screen: nothing blocked.
  assert.equal(scope.isProtected(), false);
  assert.deepEqual(events, []);

  // Enter PrivateFoldersScreen.
  scope.acquire("private-folders");
  assert.equal(scope.isProtected(), true);
  assert.equal(scope.activeCount(), 1);
  assert.deepEqual(events, ["prevent"]);

  // Push private FolderDetailsScreen while PrivateFoldersScreen blurs.
  scope.release("private-folders");
  scope.acquire("private-folder-detail");
  assert.equal(flushes.length, 1);
  // Flushing the deferred release while a new private token is active is a no-op.
  flushes.shift()();
  assert.equal(scope.isProtected(), true);
  assert.deepEqual(events, ["prevent"]);

  // Push private ReaderScreen while FolderDetailsScreen blurs.
  scope.release("private-folder-detail");
  scope.acquire("private-reader");
  flushes.shift()();
  assert.equal(scope.isProtected(), true);
  assert.deepEqual(events, ["prevent"]);

  // Leave private content back to public screen: capture is immediately allowed.
  scope.release("private-reader");
  assert.equal(scope.activeCount(), 0);
  flushes.shift()();
  assert.equal(scope.isProtected(), false);
  assert.deepEqual(events, ["prevent", "allow"]);
});

test("privateSpaceSession no longer blocks screenshots globally across public screens", () => {
  const session = readFileSync(
    "src/core/security/privateSpaceSession.ts",
    "utf8"
  );
  assert.doesNotMatch(session, /preventScreenCaptureAsync/);
  assert.doesNotMatch(session, /allowScreenCaptureAsync/);
});

test("PrivateFoldersScreen does not wrap LoadingState in a greyish stateCard", () => {
  const source = readFileSync(
    "src/features/folders/screens/PrivateFoldersScreen.tsx",
    "utf8"
  );
  assert.doesNotMatch(
    source,
    /stateCard[\s\S]{0,160}<LoadingState/
  );
  assert.match(source, /usePrivateScreenCapture\(true\)/);
});
