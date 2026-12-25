const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;
const YEAR_MS = 365 * DAY_MS;

/** Threshold below which positive epoch timestamps are treated as seconds. */
const SECONDS_THRESHOLD = 1e11;

function normalizeTimestampMs(timestamp: number): number {
  if (timestamp > 0 && timestamp < SECONDS_THRESHOLD) {
    return timestamp * 1000;
  }
  return timestamp;
}

/**
 * Formats a bookmark `createdAt` timestamp (milliseconds or Unix seconds)
 * into a compact relative label for cards.
 */
export function formatRelativeTime(
  createdAt: number,
  now: number = Date.now()
): string {
  if (!Number.isFinite(createdAt) || !Number.isFinite(now)) {
    return "";
  }

  const createdMs = normalizeTimestampMs(createdAt);
  const nowMs = normalizeTimestampMs(now);
  const diffMs = nowMs - createdMs;

  if (diffMs < MINUTE_MS) {
    return "Just now";
  }
  if (diffMs < HOUR_MS) {
    return `${Math.floor(diffMs / MINUTE_MS)}m ago`;
  }
  if (diffMs < DAY_MS) {
    return `${Math.floor(diffMs / HOUR_MS)}h ago`;
  }
  if (diffMs < WEEK_MS) {
    return `${Math.floor(diffMs / DAY_MS)}d ago`;
  }
  if (diffMs < MONTH_MS) {
    return `${Math.floor(diffMs / WEEK_MS)}w ago`;
  }

  const date = new Date(createdMs);
  const month = SHORT_MONTHS[date.getMonth()] ?? "Jan";

  if (diffMs < YEAR_MS) {
    return `${month} ${date.getDate()}`;
  }

  return `${month} ${date.getFullYear()}`;
}
