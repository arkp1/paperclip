export type ScreenCaptureStatus = "idle" | "pending" | "protected" | "failed";

export type ScreenCaptureAdapter = {
  prevent: () => Promise<void> | void;
  allow: () => Promise<void> | void;
  scheduleAllow?: (flush: () => void) => void;
};

/**
 * Pure reference-counted coordinator that keeps screen-capture blocking active
 * only while at least one focused private screen holds a token, and reports
 * confirmed native readiness/failure so callers can withhold private UI until
 * protection actually succeeds.
 */
export function createScreenCaptureScope(adapter: ScreenCaptureAdapter) {
  const activeTokens = new Set<string>();
  const listeners = new Set<() => void>();
  let status: ScreenCaptureStatus = "idle";
  let allowScheduled = false;
  let attemptId = 0;

  const scheduleAllow =
    adapter.scheduleAllow ??
    ((flush: () => void) => {
      queueMicrotask(flush);
    });

  function emit(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function setStatus(next: ScreenCaptureStatus): void {
    if (status === next) {
      return;
    }
    status = next;
    emit();
  }

  function runPrevent(): void {
    const currentAttempt = ++attemptId;
    setStatus("pending");
    void Promise.resolve()
      .then(() => adapter.prevent())
      .then(
        () => {
          if (currentAttempt !== attemptId || activeTokens.size === 0) {
            return;
          }
          setStatus("protected");
        },
        () => {
          if (currentAttempt !== attemptId || activeTokens.size === 0) {
            return;
          }
          setStatus("failed");
        }
      );
  }

  function acquire(token: string): void {
    activeTokens.add(token);
    // Retry immediately if idle or if a previous native attempt failed.
    if (status === "idle" || status === "failed") {
      runPrevent();
    }
  }

  function retry(token: string): void {
    if (!activeTokens.has(token)) {
      activeTokens.add(token);
    }
    if (status === "failed" || status === "idle") {
      runPrevent();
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
      if (activeTokens.size > 0) {
        return;
      }
      const hadProtection = status === "protected" || status === "pending";
      attemptId += 1;
      setStatus("idle");
      if (hadProtection) {
        void Promise.resolve(adapter.allow()).catch(() => undefined);
      }
    });
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    acquire,
    retry,
    release,
    subscribe,
    getStatus: () => status,
    isActive: () => activeTokens.size > 0,
    isProtected: () => status === "protected",
    activeCount: () => activeTokens.size,
  };
}
