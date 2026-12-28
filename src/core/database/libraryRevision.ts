/**
 * Monotonic in-memory revision counter for the local library (bookmarks,
 * folders, reading progress, and annotations). Tab-activation hooks compare
 * their last-loaded revision against `getLibraryRevision()` so switching tabs
 * never runs redundant SQLite queries or mid-transition re-renders when nothing
 * changed.
 */
let libraryRevision = 1;

export function getLibraryRevision(): number {
  return libraryRevision;
}

export function bumpLibraryRevision(): number {
  libraryRevision += 1;
  return libraryRevision;
}
