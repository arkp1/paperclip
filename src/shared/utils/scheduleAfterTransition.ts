/**
 * Runs a callback after the current UI transition frame settles without
 * relying on the removed `InteractionManager` API in React Native 0.88+.
 * Uses one `requestAnimationFrame` followed by a short cancellable timer.
 */
export function scheduleAfterTransition(
  callback: () => void,
  delayMs = 180
): { cancel: () => void } {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const raf = requestAnimationFrame(() => {
    if (cancelled) {
      return;
    }
    if (delayMs <= 0) {
      callback();
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      if (!cancelled) {
        callback();
      }
    }, delayMs);
  });

  return {
    cancel() {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
