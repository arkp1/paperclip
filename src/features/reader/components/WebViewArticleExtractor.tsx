import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type Ref,
} from "react";
import { StyleSheet, View } from "react-native";
import {
  WebView as RawWebView,
  type WebViewMessageEvent,
  type WebViewProps,
} from "react-native-webview";

type WebViewHandle = { injectJavaScript: (script: string) => void };
type RenderProcessGoneProps = {
  onRenderProcessGone?: (event: { nativeEvent?: { didCrash?: boolean } }) => void;
};
const WebView = RawWebView as unknown as ComponentType<
  WebViewProps & RenderProcessGoneProps & { ref?: Ref<WebViewHandle> }
>;

const HARD_TIMEOUT_MS = 12_000;

import {
  buildExtractionScript,
  CLEAN_CHROME_MOBILE_USER_AGENT,
  type WebViewExtractionPayload,
} from "@/features/reader/utils/webViewExtractionScript";
import { isSafeRemoteHttpUrl } from "@/shared/utils/safeRemoteUrl";

type WebViewArticleExtractorProps = {
  url: string;
  requestKey: string | number;
  onSuccess: (payload: WebViewExtractionPayload) => void;
  onFailure: (reason: string) => void;
};

/**
 * Tier 2 offscreen Chromium WebView extractor.
 * Mounted inside a 1x1 opacity:0.01 overflow:hidden software-layered host
 * (never display:'none') with full onRenderProcessGone protection so a WebView
 * renderer crash can never kill the host app.
 */
export function WebViewArticleExtractor({
  url,
  requestKey,
  onSuccess,
  onFailure,
}: WebViewArticleExtractorProps) {
  const webViewRef = useRef<WebViewHandle>(null);
  const settledRef = useRef(false);
  const injectedRef = useRef(false);
  const injectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [unmountedOnCrash, setUnmountedOnCrash] = useState(false);
  const onSuccessRef = useRef(onSuccess);
  const onFailureRef = useRef(onFailure);
  onSuccessRef.current = onSuccess;
  onFailureRef.current = onFailure;

  const injectedScript = useMemo(
    () =>
      buildExtractionScript({
        pollForHydration: true,
        maxWaitMs: 3500,
        pollIntervalMs: 350,
        minWords: 120,
      }),
    []
  );

  const clearTimers = () => {
    if (hardTimerRef.current) {
      clearTimeout(hardTimerRef.current);
      hardTimerRef.current = null;
    }
    if (injectTimerRef.current) {
      clearTimeout(injectTimerRef.current);
      injectTimerRef.current = null;
    }
  };

  useEffect(() => {
    settledRef.current = false;
    injectedRef.current = false;
    setUnmountedOnCrash(false);

    hardTimerRef.current = setTimeout(() => {
      if (!settledRef.current) {
        settledRef.current = true;
        clearTimers();
        console.warn("[reader:webview]", url, "timed out after 12s");
        onFailureRef.current("timeout");
      }
    }, HARD_TIMEOUT_MS);

    return () => {
      clearTimers();
    };
  }, [requestKey, url]);

  const handleLoadEnd = (navUrl: string) => {
    if (settledRef.current || injectedRef.current) {
      return;
    }
    if (!navUrl || navUrl === "about:blank") {
      return;
    }
    if (injectTimerRef.current) {
      clearTimeout(injectTimerRef.current);
    }
    injectTimerRef.current = setTimeout(() => {
      if (settledRef.current || injectedRef.current) {
        return;
      }
      injectedRef.current = true;
      webViewRef.current?.injectJavaScript(injectedScript);
    }, 150);
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    if (settledRef.current) {
      return;
    }
    settledRef.current = true;
    clearTimers();
    try {
      const payload = JSON.parse(
        event.nativeEvent.data
      ) as WebViewExtractionPayload;
      if (payload.ok && payload.content) {
        onSuccessRef.current(payload);
      } else {
        onFailureRef.current(payload.reason ?? "insufficient_text");
      }
    } catch (error) {
      console.warn("[reader:webview]", url, "invalid message", error);
      onFailureRef.current("invalid_payload");
    }
  };

  const handleRenderProcessGone = (event: {
    nativeEvent?: { didCrash?: boolean };
  }) => {
    if (settledRef.current) {
      return;
    }
    settledRef.current = true;
    clearTimers();
    setUnmountedOnCrash(true);
    console.warn(
      "[reader:webview]",
      url,
      "render process gone, didCrash:",
      event.nativeEvent?.didCrash
    );
    onFailureRef.current("render_process_gone");
  };

  if (unmountedOnCrash) {
    return null;
  }

  return (
    <View style={styles.offscreenClip} pointerEvents="none" collapsable={false}>
      <View style={styles.offscreenViewport} pointerEvents="none">
        <WebView
          key={String(requestKey)}
          ref={webViewRef}
          source={{ uri: url }}
          userAgent={CLEAN_CHROME_MOBILE_USER_AGENT}
          androidLayerType="software"
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          cacheEnabled
          mixedContentMode="compatibility"
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={(req) => {
            if (!req.url || req.url === "about:blank") {
              return true;
            }
            return isSafeRemoteHttpUrl(req.url);
          }}
          onLoadEnd={(event) => handleLoadEnd(event.nativeEvent.url)}
          onMessage={handleMessage}
          onRenderProcessGone={handleRenderProcessGone}
          onError={(event) => {
            if (settledRef.current) {
              return;
            }
            settledRef.current = true;
            clearTimers();
            console.warn("[reader:webview]", url, event.nativeEvent.description);
            onFailureRef.current(
              event.nativeEvent.description || "webview_error"
            );
          }}
          onHttpError={(event) => {
            const status = event.nativeEvent.statusCode;
            console.warn("[reader:webview]", url, `HTTP ${status}`);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  offscreenClip: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 1,
    height: 1,
    opacity: 0.01,
    overflow: "hidden",
  },
  offscreenViewport: {
    width: 390,
    height: 800,
  },
});
