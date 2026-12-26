export type ScreenCaptureAdapter = {
  prevent: () => Promise<void> | void;
  allow: () => Promise<void> | void;
  scheduleAllow?: (flush: () => void) => void;
};

/**
 * Pure reference-counted coordinator that keeps screen-capture blocking active
 * only while at least one focused private screen holds a token.
 */
export function createScreenCaptureScope(adapter: ScreenCaptureAdapter) {
  const activeTokens = new Set<string>();
  let isProtected = false;
  let allowScheduled = false;

  const scheduleAllow =
    adapter.scheduleAllow ??
    ((flush: () => void) => {
      queueMicrotask(flush);
    });

  function acquire(token: string): void {
    activeTokens.add(token);
    if (!isProtected) {
      isProtected = true;
      void Promise.resolve(adapter.prevent()).catch(() => {
        // Only clear the flag if no caller re-enabled protection meanwhile.
        if (activeTokens.size === 0) {
          isProtected = false;
        }
      });
    }
  }

  function release(token: string): void {
    if (!activeTokens.delete(token)) {
      return;
    }
    if (activeTokens.size > 0 || allowScheduled) {
      return;
    }
    allowScheduled = true;
    scheduleAllow(() => {
      allowScheduled = false;
      if (activeTokens.size > 0 || !isProtected) {
        return;
      }
      isProtected = false;
      void Promise.resolve(adapter.allow()).catch(() => undefined);
    });
  }

  return {
    acquire,
    release,
    isActive: () => activeTokens.size > 0,
    isProtected: () => isProtected,
    activeCount: () => activeTokens.size,
  };
}
