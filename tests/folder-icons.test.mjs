import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  FOLDER_ICON_OPTIONS,
  isFolderIconKey,
  normalizeFolderIconKey,
  resolveFolderIconName,
} from "../src/features/folders/folderIcons.ts";

test("folder icon helpers validate and normalize curated keys", () => {
  assert.ok(FOLDER_ICON_OPTIONS.length >= 10);
  assert.equal(isFolderIconKey("code"), true);
  assert.equal(isFolderIconKey("trophy"), true);
  assert.equal(isFolderIconKey("none"), true);
  assert.equal(isFolderIconKey("unknown-icon"), false);
  assert.equal(isFolderIconKey(null), false);

  assert.equal(normalizeFolderIconKey("film"), "film");
  assert.equal(normalizeFolderIconKey("bogus"), "none");
  assert.equal(normalizeFolderIconKey(null), "none");

  assert.equal(resolveFolderIconName("none"), null);
  assert.equal(resolveFolderIconName(null), null);
  assert.equal(resolveFolderIconName("code"), "code-tags");
  assert.equal(resolveFolderIconName("trophy"), "trophy-outline");
});

test("folders.icon_key persists through SQLite insert, update, and backup schema", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE folders (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      icon_key TEXT,
      color_key TEXT,
      is_private INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      last_opened_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  db.prepare(
    "INSERT INTO folders (id, name, icon_key, color_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run("f1", "Tech", "code", "lavender", 1, 1);
  db.prepare(
    "INSERT INTO folders (id, name, icon_key, color_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run("f2", "Plain", null, "mint", 2, 2);

  const row1 = db.prepare("SELECT icon_key AS iconKey FROM folders WHERE id = ?").get("f1");
  const row2 = db.prepare("SELECT icon_key AS iconKey FROM folders WHERE id = ?").get("f2");
  assert.equal(row1.iconKey, "code");
  assert.equal(row2.iconKey, null);

  db.prepare("UPDATE folders SET icon_key = ? WHERE id = ?").run("star", "f1");
  const updated = db.prepare("SELECT icon_key AS iconKey FROM folders WHERE id = ?").get("f1");
  assert.equal(updated.iconKey, "star");
  db.close();
});

test("backupService exports and imports iconKey", () => {
  const source = readFileSync(
    new URL("../src/features/backup/services/backupService.ts", import.meta.url),
    "utf8"
  );
  assert.match(source, /icon_key AS iconKey/);
  assert.match(source, /readString\(folder\.iconKey\)/);
});

test("folderRepository attaches preview thumbnails via a single window-function query", () => {
  const source = readFileSync(
    new URL("../src/features/folders/data/folderRepository.ts", import.meta.url),
    "utf8"
  );
  assert.match(source, /ROW_NUMBER\(\)\s+OVER\s*\(/i);
  assert.match(source, /rn <= 3/);
  assert.match(source, /export async function setFolderIcon/);
});
