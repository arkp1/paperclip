import assert from "node:assert/strict";
import { test } from "node:test";

import { formatRelativeTime } from "../src/shared/utils/formatRelativeTime.ts";

const NOW = new Date(2026, 11, 23, 12, 0, 0).getTime(); // Dec 23, 2026 12:00 local
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

test("formats timestamps under a minute and future timestamps as Just now", () => {
  assert.equal(formatRelativeTime(NOW, NOW), "Just now");
  assert.equal(formatRelativeTime(NOW - 59_000, NOW), "Just now");
  assert.equal(formatRelativeTime(NOW + 10_000, NOW), "Just now");
});

test("formats minutes, hours, days, and weeks compactly", () => {
  assert.equal(formatRelativeTime(NOW - 12 * MIN, NOW), "12m ago");
  assert.equal(formatRelativeTime(NOW - 59 * MIN, NOW), "59m ago");
  assert.equal(formatRelativeTime(NOW - 4 * HOUR, NOW), "4h ago");
  assert.equal(formatRelativeTime(NOW - 23 * HOUR, NOW), "23h ago");
  assert.equal(formatRelativeTime(NOW - 2 * DAY, NOW), "2d ago");
  assert.equal(formatRelativeTime(NOW - 6 * DAY, NOW), "6d ago");
  assert.equal(formatRelativeTime(NOW - 7 * DAY, NOW), "1w ago");
  assert.equal(formatRelativeTime(NOW - 14 * DAY, NOW), "2w ago");
  assert.equal(formatRelativeTime(NOW - 29 * DAY, NOW), "4w ago");
});

test("formats older timestamps with short month + day or year", () => {
  const nov27 = new Date(2026, 10, 27, 12, 0, 0).getTime(); // 26 days? No, Nov 27 -> Dec 23 is 26d
  assert.equal(formatRelativeTime(nov27, NOW), "3w ago");

  const oct15 = new Date(2026, 9, 15, 12, 0, 0).getTime();
  assert.equal(formatRelativeTime(oct15, NOW), "Oct 15");

  const nov2025 = new Date(2025, 10, 27, 12, 0, 0).getTime();
  assert.equal(formatRelativeTime(nov2025, NOW), "Nov 2025");
});

test("normalizes Unix timestamps in seconds safely", () => {
  const twelveMinAgoSeconds = Math.floor((NOW - 12 * MIN) / 1000);
  assert.equal(formatRelativeTime(twelveMinAgoSeconds, NOW), "12m ago");
});

test("returns empty string for non-finite values", () => {
  assert.equal(formatRelativeTime(Number.NaN, NOW), "");
  assert.equal(formatRelativeTime(NOW, Number.POSITIVE_INFINITY), "");
});
