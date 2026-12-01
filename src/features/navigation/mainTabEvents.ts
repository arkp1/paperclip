const listeners = new Set<() => void>();

/** Emitted after the main pager settles on a tab. */
export function emitMainTabSelected(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeMainTabSelected(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
