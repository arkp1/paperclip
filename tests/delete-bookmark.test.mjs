import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

test("transactional bookmark delete removes article_contents and reader settings even without FK cascade", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    PRAGMA foreign_keys = OFF;
    CREATE TABLE bookmarks (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      original_url TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE article_contents (
      bookmark_id TEXT PRIMARY KEY NOT NULL,
      blocks TEXT NOT NULL,
      word_count INTEGER NOT NULL DEFAULT 0,
      fetched_at INTEGER NOT NULL,
      cache_version INTEGER NOT NULL DEFAULT 3
    );
    CREATE TABLE app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const id = "bm-nyt-1";
  const otherId = "bm-bi-2";
  db.prepare(
    "INSERT INTO bookmarks (id, title, original_url, updated_at) VALUES (?, ?, ?, ?)"
  ).run(id, "NY Times Article", "https://www.nytimes.com/test", 100);
  db.prepare(
    "INSERT INTO bookmarks (id, title, original_url, updated_at) VALUES (?, ?, ?, ?)"
  ).run(otherId, "BI Article", "https://www.businessinsider.com/test", 100);
  db.prepare(
    "INSERT INTO article_contents (bookmark_id, blocks, word_count, fetched_at, cache_version) VALUES (?, ?, ?, ?, ?)"
  ).run(id, '[{"type":"paragraph","text":"Hello"}]', 1, 100, 3);
  db.prepare(
    "INSERT INTO article_contents (bookmark_id, blocks, word_count, fetched_at, cache_version) VALUES (?, ?, ?, ?, ?)"
  ).run(otherId, '[{"type":"paragraph","text":"Keep me"}]', 2, 100, 3);
  db.prepare(
    "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)"
  ).run(`reader_progress:${id}`, '{"progress":0.5}', 100);
  db.prepare(
    "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)"
  ).run(`reader_annotations:${id}`, "[]", 100);

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM article_contents WHERE bookmark_id = ?").run(id);
    db.prepare("DELETE FROM app_settings WHERE key IN (?, ?)").run(
      `reader_progress:${id}`,
      `reader_annotations:${id}`
    );
    db.prepare("DELETE FROM bookmarks WHERE id = ?").run(id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM bookmarks WHERE id = ?").get(id)
      .count,
    0
  );
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM article_contents WHERE bookmark_id = ?"
      )
      .get(id).count,
    0
  );
  assert.equal(
    db
      .prepare("SELECT COUNT(*) AS count FROM app_settings WHERE key LIKE ?")
      .get(`%:${id}`).count,
    0
  );
  // Unrelated bookmark and its cached article must remain untouched.
  assert.equal(
    db
      .prepare("SELECT COUNT(*) AS count FROM bookmarks WHERE id = ?")
      .get(otherId).count,
    1
  );
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM article_contents WHERE bookmark_id = ?"
      )
      .get(otherId).count,
    1
  );
});

test("BookmarkActionsDialog uses inline delete confirmation with no stacked Alert modal", () => {
  const source = readFileSync(
    "src/features/bookmarks/components/BookmarkActionsDialog.tsx",
    "utf8"
  );

  // Must support inline "delete" mode and capture target bookmark before deleting.
  assert.match(source, /type Mode = "actions" \| "edit" \| "move" \| "delete"/);
  assert.match(source, /setMode\("delete"\)/);
  assert.match(source, /setDeleteTarget\(/);
  assert.match(source, /mode === "delete"/);
  assert.match(source, /Delete this link\?/);
  assert.match(source, /variant="destructive"/);

  // confirmDelete must NOT open a second stacked appAlert/Modal while the sheet is open.
  const confirmMatch = source.match(/const confirmDelete = \(\) => \{[\s\S]*?\n  \};/);
  assert.ok(confirmMatch, "confirmDelete handler should exist");
  assert.doesNotMatch(confirmMatch[0], /Alert\.alert\(/);
});

test("all screens rendering BookmarkActionsDialog pass visible, onClose, and onChanged", () => {
  const screens = [
    "src/features/home/screens/HomeScreen.tsx",
    "src/features/folders/screens/FolderDetailsScreen.tsx",
    "src/features/search/screens/SearchScreen.tsx",
    "src/features/bookmarks/screens/BookmarkDetailsScreen.tsx",
    "src/features/bookmarks/screens/BookmarkCollectionScreen.tsx",
  ];

  for (const screenPath of screens) {
    const src = readFileSync(screenPath, "utf8");
    const usage = src.match(/<BookmarkActionsDialog[\s\S]*?\/>/);
    assert.ok(usage, `${screenPath} should render BookmarkActionsDialog`);
    assert.match(usage[0], /visible=/, `${screenPath} missing visible`);
    assert.match(usage[0], /onClose=/, `${screenPath} missing onClose`);
    assert.match(usage[0], /onChanged=/, `${screenPath} missing onChanged`);
  }
});

test("deleteBookmark explicitly clears article_contents before deleting bookmarks", () => {
  const repoSource = readFileSync(
    "src/features/bookmarks/data/bookmarkRepository.ts",
    "utf8"
  );
  const articleDeleteIdx = repoSource.indexOf(
    "DELETE FROM article_contents WHERE bookmark_id = ?"
  );
  const bookmarkDeleteIdx = repoSource.indexOf(
    "DELETE FROM bookmarks WHERE id = ?"
  );
  assert.ok(articleDeleteIdx > 0, "article_contents delete must exist");
  assert.ok(
    articleDeleteIdx < bookmarkDeleteIdx,
    "article_contents must be deleted before bookmarks inside the transaction"
  );
});
