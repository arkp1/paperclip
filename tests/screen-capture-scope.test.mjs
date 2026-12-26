import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createScreenCaptureScope } from "../src/core/security/screenCaptureScope.ts";

test("screenCaptureScope confirms protection, retries after failure, and releases cleanly", async () => {
  const events = [];
  const flushes = [];
  let shouldFail = true;
  const scope = createScreenCaptureScope({
    prevent: async () => {
      events.push("prevent");
      if (shouldFail) {
        throw new Error("FLAG_SECURE failed");
      }
    },
    allow: async () => {
      events.push("allow");
    },
    scheduleAllow: (flush) => {
      flushes.push(flush);
    },
  });

  // Public screen: nothing blocked.
  assert.equal(scope.getStatus(), "idle");
  assert.equal(scope.isProtected(), false);
  assert.deepEqual(events, []);

  // Failed native prevent transitions to "failed" (never falsely "protected").
  scope.acquire("private-folders");
  assert.equal(scope.getStatus(), "pending");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(scope.getStatus(), "failed");
  assert.equal(scope.isProtected(), false);

  // A subsequent private screen acquiring a token retries native prevention.
  shouldFail = false;
  scope.acquire("private-folder-detail");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(scope.getStatus(), "protected");
  assert.equal(scope.isProtected(), true);
  assert.deepEqual(events, ["prevent", "prevent"]);

  // Release first screen while second remains active -> stays protected.
  scope.release("private-folders");
  assert.equal(scope.isProtected(), true);

  // Transition directly from folder detail -> private reader without gap.
  scope.release("private-folder-detail");
  scope.acquire("private-reader");
  flushes.shift()();
  assert.equal(scope.isProtected(), true);
  assert.deepEqual(events, ["prevent", "prevent"]);

  // Leaving all private screens re-enables capture immediately on flush.
  scope.release("private-reader");
  flushes.shift()();
  assert.equal(scope.getStatus(), "idle");
  assert.equal(scope.isProtected(), false);
  assert.deepEqual(events, ["prevent", "prevent", "allow"]);
});

test("privateSpaceSession no longer blocks screenshots globally across public screens", () => {
  const session = readFileSync(
    "src/core/security/privateSpaceSession.ts",
    "utf8"
  );
  assert.doesNotMatch(session, /preventScreenCaptureAsync/);
  assert.doesNotMatch(session, /allowScreenCaptureAsync/);
});

test("PrivateFoldersScreen gates content on capture.isReady and omits greyish loader card", () => {
  const source = readFileSync(
    "src/features/folders/screens/PrivateFoldersScreen.tsx",
    "utf8"
  );
  assert.doesNotMatch(source, /stateCard[\s\S]{0,160}<LoadingState/);
  assert.match(source, /const capture = usePrivateScreenCapture\(true\)/);
  assert.match(source, /capture\.isReady/);
});
