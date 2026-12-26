import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

test("AppDialog guards Reanimated exit worklets with shared values and token cancellation", () => {
  const source = readFileSync("src/shared/ui/AppDialog.tsx", "utf8");

  assert.match(source, /visibleShared\s*=\s*useSharedValue\(visible\)/);
  assert.match(source, /closeTokenShared\s*=\s*useSharedValue\(0\)/);
  assert.match(source, /cancelAnimation\(scrimOpacity\)/);
  assert.match(source, /cancelAnimation\(cardOpacity\)/);
  assert.match(source, /!visibleShared\.value\s*&&\s*closeTokenShared\.value === token/);
  assert.match(source, /wasAlreadyMounted/);
  assert.match(source, /onDismissRef\.current\?\.\(\)/);
  assert.doesNotMatch(
    source,
    /if\s*\(finished\s*&&\s*!visibleRef\.current\)\s*\{\s*runOnJS\(setMounted\)\(false\)/
  );
});

test("AppAlertHost queues follow-up alerts and handles async button handlers with loading state", () => {
  const source = readFileSync("src/shared/ui/appAlert.tsx", "utf8");

  assert.match(source, /onPress\?:\s*\(\)\s*=>\s*void\s*\|\s*Promise<void>/);
  assert.match(source, /queueRef\.current\.push\(next\)/);
  assert.match(source, /onDismiss=\{handleDismiss\}/);
  assert.match(source, /dismissFallbackRef/);
  assert.match(source, /isPromiseLike\(result\)/);
  assert.match(source, /loading=\{busyIndex ===/);
  assert.match(source, /console\.warn\("\[app-alert\]"/);
});

test("SettingsScreen reset private vault uses dedicated inline AppDialog with zero stacked Modal or appAlert chaining", () => {
  const source = readFileSync(
    "src/features/settings/screens/SettingsScreen.tsx",
    "utf8"
  );

  assert.doesNotMatch(source, /<Modal\b/);
  assert.doesNotMatch(source, /Alert\.alert\(/);
  assert.match(source, /resetDialogPhase/);
  assert.match(source, /<AppDialog/);
  assert.match(source, /await resetPrivateVault\(\)/);
  assert.match(source, /await resetLegacyPrivateDataInPublicDatabase\(\)/);
  assert.match(source, /lockPrivateSpace\(\)/);
  assert.match(source, /console\.warn\("\[vault-reset\]/);
});

test("closePrivateVault tracks in-flight close and resetPrivateVault logs errors", () => {
  const source = readFileSync("src/core/database/privateVault.ts", "utf8");

  assert.match(source, /let closingPromise:\s*Promise<void>\s*\|\s*null\s*=\s*null/);
  assert.match(source, /if\s*\(closingPromise\)\s*\{\s*await closingPromise;/);
  assert.match(source, /DELETE FROM article_contents/);
  assert.match(source, /console\.warn\("\[vault-reset\]/);
});

test("stacked Modal alert bugs stay fixed in BookmarkActionsDialog and ReaderScreen", () => {
  const bookmarkActions = readFileSync(
    "src/features/bookmarks/components/BookmarkActionsDialog.tsx",
    "utf8"
  );
  assert.doesNotMatch(bookmarkActions, /Alert\.alert\(/);

  const readerScreen = readFileSync(
    "src/features/reader/screens/ReaderScreen.tsx",
    "utf8"
  );
  assert.match(readerScreen, /onBeforeErrorAlert:\s*\(\)\s*=>\s*setSettingsVisible\(false\)/);

  const showUnavailable =
    readerScreen.match(
      /const showAnnotationsUnavailable = useCallback\(\(\) => \{[\s\S]*?\n  \}, \[[^\]]*\]\);/
    ) ??
    readerScreen.match(
      /const showAnnotationsUnavailable = \(\) => \{[\s\S]*?\n  \};/
    );
  assert.ok(showUnavailable);
  assert.match(showUnavailable[0], /setAnnotationVisible\(false\)/);

  const handleMove = readerScreen.match(
    /const handleMove = async [\s\S]*?\n  \};/
  );
  assert.ok(handleMove);
  assert.match(handleMove[0], /setMoveVisible\(false\);\s*\n\s*Alert\.alert\(/);
});

test("resetLegacyPrivateDataInPublicDatabase SQL wipes private rows and leaves public data untouched without FK cascade", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    PRAGMA foreign_keys = OFF;
    CREATE TABLE folders (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      is_private INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE bookmarks (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      folder_id TEXT,
      updated_at INTEGER NOT NULL,
      preview_image_path TEXT
    );
    CREATE TABLE article_contents (
      bookmark_id TEXT PRIMARY KEY NOT NULL,
      blocks TEXT NOT NULL,
      word_count INTEGER NOT NULL DEFAULT 0,
      fetched_at INTEGER NOT NULL,
      cache_version INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE vault_transfers (
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      target TEXT NOT NULL,
      target_folder_id TEXT,
      phase TEXT NOT NULL DEFAULT 'copying',
      source_updated_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (entity_type, entity_id)
    );
  `);

  // Seed public data.
  db.prepare("INSERT INTO folders VALUES ('pub-f', 'Public', 0)").run();
  db.prepare("INSERT INTO bookmarks VALUES ('pub-b', 'Public Link', 'pub-f', 1, NULL)").run();
  db.prepare("INSERT INTO article_contents VALUES ('pub-b', '[]', 10, 1, 1)").run();
  db.prepare("INSERT INTO app_settings VALUES ('reader_progress:pub-b', '{}', 1)").run();
  db.prepare("INSERT INTO app_settings VALUES ('reader_annotations:pub-b', '[]', 1)").run();

  // Seed legacy private folder + bookmark.
  db.prepare("INSERT INTO folders VALUES ('priv-f', 'Legacy Private', 1)").run();
  db.prepare("INSERT INTO bookmarks VALUES ('priv-b', 'Legacy Secret', 'priv-f', 1, 'p1.jpg')").run();
  db.prepare("INSERT INTO article_contents VALUES ('priv-b', '[]', 20, 1, 1)").run();
  db.prepare("INSERT INTO app_settings VALUES ('reader_progress:priv-b', '{}', 1)").run();
  db.prepare("INSERT INTO app_settings VALUES ('reader_annotations:priv-b', '[]', 1)").run();

  // Seed pending-private folder transfer + bookmark inside it.
  db.prepare("INSERT INTO folders VALUES ('xfer-f', 'Moving Private', 0)").run();
  db.prepare("INSERT INTO bookmarks VALUES ('xfer-b', 'Moving Secret', 'xfer-f', 1, 'p2.jpg')").run();
  db.prepare("INSERT INTO article_contents VALUES ('xfer-b', '[]', 30, 1, 1)").run();
  db.prepare("INSERT INTO app_settings VALUES ('reader_progress:xfer-b', '{}', 1)").run();
  db.prepare("INSERT INTO app_settings VALUES ('reader_annotations:xfer-b', '[]', 1)").run();
  db.prepare("INSERT INTO vault_transfers VALUES ('folder', 'xfer-f', 'private', 'xfer-f', 'copying', 1, 1, 1)").run();

  const privateBookmarks = db
    .prepare(
      `SELECT b.id
       FROM bookmarks b
       LEFT JOIN folders f ON f.id = b.folder_id
       WHERE f.is_private = 1
          OR EXISTS (
            SELECT 1 FROM vault_transfers t
            WHERE t.entity_type = 'bookmark'
              AND t.entity_id = b.id
              AND t.target = 'private'
          )
          OR EXISTS (
            SELECT 1 FROM vault_transfers ft
            WHERE ft.entity_type = 'folder'
              AND ft.entity_id = b.folder_id
              AND ft.target = 'private'
          )`
    )
    .all();

  db.exec("BEGIN");
  for (const bookmark of privateBookmarks) {
    db.prepare("DELETE FROM app_settings WHERE key IN (?, ?)").run(
      `reader_progress:${bookmark.id}`,
      `reader_annotations:${bookmark.id}`
    );
    db.prepare("DELETE FROM article_contents WHERE bookmark_id = ?").run(
      bookmark.id
    );
  }
  db.prepare(
    `DELETE FROM article_contents WHERE bookmark_id IN (
       SELECT id FROM bookmarks
       WHERE folder_id IN (SELECT id FROM folders WHERE is_private = 1)
          OR id IN (
            SELECT entity_id FROM vault_transfers
            WHERE entity_type = 'bookmark' AND target = 'private'
          )
          OR folder_id IN (
            SELECT entity_id FROM vault_transfers
            WHERE entity_type = 'folder' AND target = 'private'
          )
     )`
  ).run();
  db.prepare(
    "DELETE FROM bookmarks WHERE folder_id IN (SELECT id FROM folders WHERE is_private = 1)"
  ).run();
  db.prepare(
    `DELETE FROM bookmarks WHERE id IN (
       SELECT entity_id FROM vault_transfers
       WHERE entity_type = 'bookmark' AND target = 'private'
     )`
  ).run();
  db.prepare(
    `DELETE FROM bookmarks WHERE folder_id IN (
       SELECT entity_id FROM vault_transfers
       WHERE entity_type = 'folder' AND target = 'private'
     )`
  ).run();
  db.prepare("DELETE FROM folders WHERE is_private = 1").run();
  db.prepare(
    `DELETE FROM folders WHERE id IN (
       SELECT entity_id FROM vault_transfers
       WHERE entity_type = 'folder' AND target = 'private'
     )`
  ).run();
  db.prepare("DELETE FROM vault_transfers").run();
  db.exec("COMMIT");

  assert.deepEqual(
    db.prepare("SELECT id FROM folders").all().map((row) => row.id),
    ["pub-f"]
  );
  assert.deepEqual(
    db.prepare("SELECT id FROM bookmarks").all().map((row) => row.id),
    ["pub-b"]
  );
  assert.deepEqual(
    db.prepare("SELECT bookmark_id FROM article_contents").all().map((row) => row.bookmark_id),
    ["pub-b"]
  );
  assert.deepEqual(
    db.prepare("SELECT key FROM app_settings ORDER BY key").all().map((row) => row.key),
    ["reader_annotations:pub-b", "reader_progress:pub-b"]
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM vault_transfers").get().count,
    0
  );
});

test("in-vault reset SQL clears all private dependent rows cleanly in dependency order", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    PRAGMA foreign_keys = OFF;
    CREATE TABLE folders (id TEXT PRIMARY KEY NOT NULL);
    CREATE TABLE bookmarks (id TEXT PRIMARY KEY NOT NULL, folder_id TEXT);
    CREATE TABLE article_contents (bookmark_id TEXT PRIMARY KEY NOT NULL);
    CREATE TABLE app_settings (key TEXT PRIMARY KEY NOT NULL);
  `);

  db.prepare("INSERT INTO folders VALUES ('vf-1')").run();
  db.prepare("INSERT INTO bookmarks VALUES ('vb-1', 'vf-1')").run();
  db.prepare("INSERT INTO article_contents VALUES ('vb-1')").run();
  db.prepare("INSERT INTO app_settings VALUES ('reader_annotations:vb-1')").run();
  db.prepare("INSERT INTO app_settings VALUES ('reader_progress:vb-1')").run();

  db.exec("BEGIN");
  db.prepare("DELETE FROM article_contents").run();
  db.prepare(
    "DELETE FROM app_settings WHERE key LIKE 'reader_annotations:%' OR key LIKE 'reader_progress:%'"
  ).run();
  db.prepare("DELETE FROM bookmarks").run();
  db.prepare("DELETE FROM folders").run();
  db.prepare("DELETE FROM app_settings").run();
  db.exec("COMMIT");

  for (const table of ["folders", "bookmarks", "article_contents", "app_settings"]) {
    assert.equal(
      db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count,
      0
    );
  }
});

test("AppDialog freezes closing snapshot during exit animation so buttons never flash to Done", () => {
  const dialogSource = readFileSync("src/shared/ui/AppDialog.tsx", "utf8");
  assert.match(dialogSource, /snapshotRef\s*=\s*useRef<DialogSnapshot \| null>/);
  assert.match(dialogSource, /const display = visible \? liveSnapshot : \(snapshotRef\.current \?\? liveSnapshot\)/);
  assert.match(dialogSource, /snapshotRef\.current = null;/);
  assert.match(dialogSource, /\{display\.actions\}/);

  const alertSource = readFileSync("src/shared/ui/appAlert.tsx", "utf8");
  const dismissBody = alertSource.match(/const dismiss = useCallback\(\(\) => \{[\s\S]*?\}, \[/);
  assert.ok(dismissBody);
  assert.doesNotMatch(dismissBody[0], /setRequest\(null\)/);
  assert.doesNotMatch(dismissBody[0], /setBusyIndex\(null\)/);
  assert.match(alertSource, /if \(queueRef\.current\.length === 0\) \{\s*\n\s*setRequest\(null\);/);

  const settingsSource = readFileSync(
    "src/features/settings/screens/SettingsScreen.tsx",
    "utf8"
  );
  assert.match(settingsSource, /displayedResetPhase/);
  assert.match(settingsSource, /onDismiss=\{handleResetDialogDismiss\}/);
  assert.match(
    settingsSource,
    /displayedResetPhase === "confirm" \|\| displayedResetPhase === "error"/
  );
});

test("Button pill styles have no top-edge sheen overlay and BookmarkActionsDialog resets only after unmount", () => {
  const buttonSource = readFileSync("src/shared/ui/Button.tsx", "utf8");
  assert.doesNotMatch(buttonSource, /topHighlight/);
  assert.doesNotMatch(buttonSource, /borderTopWidth/);
  assert.doesNotMatch(buttonSource, /borderTopColor/);

  const actionsSource = readFileSync(
    "src/features/bookmarks/components/BookmarkActionsDialog.tsx",
    "utf8"
  );
  const closeAllBody = actionsSource.match(/const closeAll = \(\) => \{[\s\S]*?\};/);
  assert.ok(closeAllBody);
  assert.doesNotMatch(closeAllBody[0], /setMode\("actions"\)/);
  assert.doesNotMatch(closeAllBody[0], /setDeleteTarget\(null\)/);
  assert.match(actionsSource, /const finishClose = useCallback\(/);
  assert.match(actionsSource, /setDisplayedBookmark\(null\)/);

  const folderActionsSource = readFileSync(
    "src/features/folders/components/FolderActionsDialog.tsx",
    "utf8"
  );
  assert.match(folderActionsSource, /displayedFolder/);
});
