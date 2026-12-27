import { getDatabase } from "@/core/database/database";

export type AppSettingKey =
  | "theme_mode"
  | "theme_amoled"
  | "folder_tonal_cards"
  | "accent_color"
  | "bookmark_view"
  | "bookmark_sort"
  | "reader_font"
  | "reader_font_size"
  | "reader_line_height"
  | "reader_paragraph_spacing"
  | "reader_width"
  | "reader_align"
  | "reader_background"
  | "reader_paginate"
  | "reader_open_links"
  | "reader_browser_domains"
  | "share_retry_queue"
  | `reader_progress:${string}`
  | `reader_annotations:${string}`;

let cachedOpenLinksPreference: "reader" | "browser" | null = null;

/**
 * Returns the cached `reader_open_links` preference when already loaded, or
 * `null` if it hasn't been read from SQLite yet. Allows article taps to
 * navigate on frame 0 without awaiting SQLite when the default reader mode
 * is active.
 */
export function getCachedReaderOpenLinks(): "reader" | "browser" | null {
  return cachedOpenLinksPreference;
}

export async function getSetting(key: AppSettingKey): Promise<string | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = ?",
    key
  );
  const value = row?.value ?? null;
  if (key === "reader_open_links") {
    cachedOpenLinksPreference = value === "browser" ? "browser" : "reader";
  }
  return value;
}

export async function setSetting(key: AppSettingKey, value: string): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key,
    value,
    Date.now()
  );
  if (key === "reader_open_links") {
    cachedOpenLinksPreference = value === "browser" ? "browser" : "reader";
  }
}
