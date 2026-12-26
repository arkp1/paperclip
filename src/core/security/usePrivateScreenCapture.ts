import { useCallback, useId, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";
import * as ScreenCapture from "expo-screen-capture";

import {
  createScreenCaptureScope,
  type ScreenCaptureStatus,
} from "@/core/security/screenCaptureScope";

const PRIVATE_SCREEN_CAPTURE_KEY = "paperclip-private";

const privateScreenCaptureScope = createScreenCaptureScope({
  prevent: async () => {
    try {
      await ScreenCapture.preventScreenCaptureAsync(PRIVATE_SCREEN_CAPTURE_KEY);
    } catch (error: unknown) {
      console.warn("Could not enable screen capture protection.", error);
      throw error;
    }
  },
  allow: () =>
    ScreenCapture.allowScreenCaptureAsync(PRIVATE_SCREEN_CAPTURE_KEY).catch(
      (error: unknown) => {
        console.warn("Could not re-enable screen capture.", error);
      }
    ),
});

export type PrivateScreenCaptureState = {
  isReady: boolean;
  status: ScreenCaptureStatus;
  retry: () => void;
};

/**
 * Enables screenshot/screen-recording blocking strictly while the calling
 * screen is focused AND `enabled` is true.
 *
 * Returns `{ isReady, status, retry }` so private screens withhold sensitive
 * content until native capture prevention confirms success.
 */
export function usePrivateScreenCapture(
  enabled: boolean
): PrivateScreenCaptureState {
  const token = useId();
  const status = useSyncExternalStore(
    privateScreenCaptureScope.subscribe,
    privateScreenCaptureScope.getStatus,
    privateScreenCaptureScope.getStatus
  );

  useFocusEffect(
    useCallback(() => {
      if (!enabled) {
        privateScreenCaptureScope.release(token);
        return undefined;
      }
      privateScreenCaptureScope.acquire(token);
      return () => {
        privateScreenCaptureScope.release(token);
      };
    }, [enabled, token])
  );

  const retry = useCallback(() => {
    if (enabled) {
      privateScreenCaptureScope.retry(token);
    }
  }, [enabled, token]);

  return {
    isReady: !enabled || status === "protected",
    status: enabled ? status : "idle",
    retry,
  };
}
