export type MainTabControl = "search" | "action";

/**
 * Single source of truth for controls that follow the main pager. Action is
 * the primary floating button: save on Home, create-folder on Folders.
 */
export const MAIN_TAB_VISIBILITY: {
  search: boolean;
  action: boolean;
}[] = [
  { search: true, action: true },
  { search: true, action: true },
  { search: false, action: false },
];

/**
 * Linear visibility derived directly from the pager's continuous position.
 * Worklet-safe so controls can read it on the UI thread.
 */
export function mainTabPresence(
  control: MainTabControl,
  progress: number
): number {
  "worklet";
  const max = MAIN_TAB_VISIBILITY.length - 1;
  const value = Math.max(0, Math.min(max, progress));
  const from = Math.floor(value);
  const to = Math.min(max, from + 1);
  const fraction = value - from;
  const start = MAIN_TAB_VISIBILITY[from]?.[control] ? 1 : 0;
  const end = MAIN_TAB_VISIBILITY[to]?.[control] ? 1 : 0;
  return start + (end - start) * fraction;
}
