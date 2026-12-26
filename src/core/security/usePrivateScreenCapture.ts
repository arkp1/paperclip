import { useCallback, useId } from "react";
import { useFocusEffect } from "expo-router";
import * as ScreenCapture from "expo-screen-capture";

import { createScreenCaptureScope } from "@/core/security/screenCaptureScope";

const PRIVATE_SCREEN_CAPTURE_KEY = "paperclip-private";

const privateScreenCaptureScope = createScreenCaptureScope({
  prevent: () =>
    ScreenCapture.preventScreenCaptureAsync(PRIVATE_SCREEN_CAPTURE_KEY).catch(
      (error: unknown) => {
        console.warn("Could not enable screen capture protection.", error);
      }
    ),
  allow: () =>
    ScreenCapture.allowScreenCaptureAsync(PRIVATE_SCREEN_CAPTURE_KEY).catch(
      (error: unknown) => {
        console.warn("Could not re-enable screen capture.", error);
      }
    ),
});

/**
 * Enables screenshot/screen-recording blocking strictly while the calling
 * screen is focused AND `enabled` is true.
 *
 * Reference-counting with microtask release avoids gaps when transitioning
 * between two private screens (e.g. Private folders -> private article in
 * Reader) while immediately re-enabling capture upon returning to any public
 * screen.
 */
export function usePrivateScreenCapture(enabled: boolean): void {
  const token = useId();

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
}
