import { Keyboard, TextInput } from "react-native";

type BlurTarget = {
  blur?: () => unknown;
} | null | undefined;

/**
 * Synchronously clears native React Native TextInput focus, blurs any provided
 * input refs (including Compose TextFieldRef instances), and dismisses the
 * Android IME. Safe to call during modal open/close transitions.
 */
export function dismissKeyboard(...refs: BlurTarget[]): void {
  for (const ref of refs) {
    if (ref && typeof ref.blur === "function") {
      try {
        const result = ref.blur();
        if (result && typeof (result as Promise<unknown>).catch === "function") {
          (result as Promise<unknown>).catch(() => undefined);
        }
      } catch {
        // Ignore refs that have already detached during teardown.
      }
    }
  }

  try {
    const focused = TextInput.State.currentlyFocusedInput?.();
    if (focused) {
      TextInput.State.blurTextInput(focused);
    }
  } catch {
    // Ignore stale host instances during modal teardown.
  }

  Keyboard.dismiss();
}
