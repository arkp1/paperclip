import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Platform, type LayoutChangeEvent } from "react-native";

/**
 * Tracks the software keyboard height and computes only the *residual* inset
 * not already consumed by Android's native window resize (preventing double
 * shifting across edge-to-edge Activities, adjustResize, and translucent Modals).
 */
export function useKeyboardInset() {
  const [rawKeyboardHeight, setRawKeyboardHeight] = useState(0);
  const [containerHeight, setContainerHeight] = useState(0);
  const maxHeightRef = useRef(0);
  const currentHeightRef = useRef(0);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const show = Keyboard.addListener(showEvent, (event) => {
      setRawKeyboardHeight(event.endCoordinates?.height ?? 0);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setRawKeyboardHeight(0);
    });

    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const onContainerLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = event.nativeEvent.layout.height;
    currentHeightRef.current = nextHeight;
    setContainerHeight(nextHeight);
    if (nextHeight > maxHeightRef.current) {
      maxHeightRef.current = nextHeight;
    }
  }, []);

  const layoutShrink =
    maxHeightRef.current > 0 && currentHeightRef.current > 0
      ? Math.max(0, maxHeightRef.current - currentHeightRef.current)
      : 0;
  const keyboardOpen = rawKeyboardHeight > 0;
  const keyboardInset = keyboardOpen
    ? Math.max(0, rawKeyboardHeight - layoutShrink)
    : 0;

  return {
    keyboardOpen,
    keyboardHeight: rawKeyboardHeight,
    keyboardInset,
    containerHeight,
    onContainerLayout,
  };
}
