export type MainTabPath = "/" | "/folders" | "/settings";

/**
 * Maps a pathname to the main pager tab index, or `null` when a child route
 * (search, folder details, collections, reader, backup, etc.) is active.
 */
export function indexForMainTabPath(pathname: string): number | null {
  if (pathname === "/") {
    return 0;
  }
  if (pathname === "/folders") {
    return 1;
  }
  if (pathname === "/settings") {
    return 2;
  }
  return null;
}

export type MainTabRouteSyncParams = {
  targetIndex: number;
  targetPath: MainTabPath;
  currentPathname: string;
  isMainShellFocused: boolean;
  /** Optional currently selected pager tab index to prevent stale delayed syncs. */
  activeIndex?: number;
  /** Optional token captured when the transition started. */
  startedToken?: number;
  currentToken?: number;
};

/**
 * Guard preventing tab-pager transitions or late callbacks from calling
 * `router.navigate(...)` while a child screen is active or transitioning in,
 * or re-navigating to the already-active tab route.
 */
export function shouldSyncMainTabRoute({
  targetIndex,
  targetPath,
  currentPathname,
  isMainShellFocused,
  activeIndex,
  startedToken,
  currentToken,
}: MainTabRouteSyncParams): boolean {
  if (!isMainShellFocused) {
    return false;
  }
  if (activeIndex !== undefined && activeIndex !== targetIndex) {
    return false;
  }
  if (
    startedToken !== undefined &&
    currentToken !== undefined &&
    startedToken !== currentToken
  ) {
    return false;
  }
  // Never navigate from the main tab shell if a pushed child route is active.
  if (indexForMainTabPath(currentPathname) === null) {
    return false;
  }
  // Never re-navigate to an already-active tab route.
  if (
    currentPathname === targetPath ||
    indexForMainTabPath(currentPathname) === targetIndex
  ) {
    return false;
  }
  return true;
}
