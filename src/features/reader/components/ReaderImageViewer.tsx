import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "@/shared/ui/IconButton";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { dismissKeyboard } from "@/shared/utils/dismissKeyboard";
import { styles } from "@/styles/features/reader/ReaderImageViewer.styles";

type ReaderImageViewerProps = {
  visible: boolean;
  source: string | null;
  alt: string;
  onClose: () => void;
};

/**
 * Full-screen article image viewer with pinch-to-zoom.
 */
export function ReaderImageViewer({
  visible,
  source,
  alt,
  onClose,
}: ReaderImageViewerProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const [loading, setLoading] = useState(Boolean(source));
  const [failed, setFailed] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [displayedImage, setDisplayedImage] = useState<{
    source: string;
    alt: string;
  } | null>(source ? { source, alt } : null);
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const overlayOpacity = useSharedValue(visible ? 1 : 0);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finishClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (!visibleRef.current) {
      setMounted(false);
      setDisplayedImage(null);
    }
  }, []);

  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    cancelAnimation(overlayOpacity);
    if (visible) {
      setMounted(true);
      if (source) {
        setDisplayedImage({ source, alt });
        scale.value = 1;
        startScale.value = 1;
        setLoading(true);
        setFailed(false);
        setRetryToken((token) => token + 1);
      }
      overlayOpacity.value = withTiming(1, {
        duration: reduceMotion ? 80 : 150,
        easing: Easing.out(Easing.cubic),
      });
      return;
    }
    if (!mounted) {
      return;
    }
    const duration = reduceMotion ? 80 : 140;
    overlayOpacity.value = withTiming(
      0,
      { duration, easing: Easing.out(Easing.cubic) },
      (finished) => {
        if (finished && !visibleRef.current) {
          runOnJS(finishClose)();
        }
      }
    );
    closeTimerRef.current = setTimeout(finishClose, duration + 100);
  }, [alt, finishClose, mounted, overlayOpacity, reduceMotion, scale, source, startScale, visible]);

  useEffect(() => () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
  }, []);

  const pinch = Gesture.Pinch()
    .onBegin(() => {
      startScale.value = scale.value;
    })
    .onUpdate((event) => {
      scale.value = Math.max(1, Math.min(5, startScale.value * event.scale));
    })
    .onEnd(() => {
      if (scale.value <= 1.05) {
        scale.value = withTiming(1, { duration: reduceMotion ? 0 : 160 });
      }
    });

  useEffect(() => {
    dismissKeyboard();
  }, [visible]);

  const rootStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, overlayOpacity.value)),
  }));

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const activeSource = source ?? displayedImage?.source ?? null;
  const activeAlt = source ? alt : (displayedImage?.alt ?? alt);

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
      onRequestClose={onClose}
    >
      <Animated.View
        needsOffscreenAlphaCompositing
        renderToHardwareTextureAndroid
        pointerEvents={visible ? "auto" : "none"}
        style={[{ flex: 1 }, rootStyle]}
      >
      <GestureHandlerRootView style={styles.root}>
        <GestureDetector gesture={pinch}>
          <Animated.View
            style={[styles.imageWrap, { width, height }, imageStyle]}
          >
            {activeSource ? (
              <Image
                key={`${activeSource}-${retryToken}`}
                source={{ uri: activeSource }}
                style={[styles.image, failed ? styles.imageHidden : null]}
                contentFit="contain"
                cachePolicy="memory"
                accessibilityLabel={activeAlt}
                onLoadStart={() => {
                  setLoading(true);
                  setFailed(false);
                }}
                onLoad={() => {
                  setLoading(false);
                  setFailed(false);
                }}
                onError={() => {
                  setLoading(false);
                  setFailed(true);
                }}
              />
            ) : null}
            {loading && !failed ? (
              <View style={styles.overlay}>
                <ActivityIndicator color="#FFFFFF" />
              </View>
            ) : null}
            {failed ? (
              <View style={styles.overlay}>
                <AppText variant="bodyMedium" style={styles.errorText}>
                  This image could not be loaded.
                </AppText>
                <Button
                  label="Retry"
                  variant="tonal"
                  onPress={() => {
                    setLoading(true);
                    setFailed(false);
                    setRetryToken((token) => token + 1);
                  }}
                />
              </View>
            ) : null}
          </Animated.View>
        </GestureDetector>
        <View style={[styles.close, { top: insets.top + 8, right: 16 }]}>
          <IconButton
            icon="close"
            label="Close image"
            onPress={() => {
              scale.value = 1;
              onClose();
            }}
            color="#FFFFFF"
            inkColor="#FFFFFF"
          />
        </View>
      </GestureHandlerRootView>
      </Animated.View>
    </Modal>
  );
}
