/**
 * Monotonic in-memory revision counter for the local library (bookmarks,
 * folders, reading progress, and annotations). Tab-activation hooks compare
 * their last-loaded revision against `getLibraryRevision()` so switching tabs
 * never runs redundant SQLite queries or mid-transition re-renders when nothing
 * changed.
 */
let libraryRevision = 1;
const listeners = new Set<() => void>();

export function getLibraryRevision(): number {
  return libraryRevision;
}

export function bumpLibraryRevision(): number {
  libraryRevision += 1;
  for (const listener of listeners) {
    listener();
  }
  return libraryRevision;
}

/**
 * Subscribes to every local library mutation (bookmarks, folders, vault
 * transfers, backup imports, annotations, and reading progress).
 */
export function subscribeLibraryRevision(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
