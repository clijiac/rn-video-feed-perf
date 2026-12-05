import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import FastImage from '@d11/react-native-fast-image';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import { buildVideoDetailHtml } from '../hybrid/buildVideoDetailHtml';
import { feedActions } from '../store/videoFeedStore';
import {
  markVideoFirstFrameReady,
  recordMediaLayerRender,
} from '../utils/perfTelemetry';

type WebViewPlayerLayerProps = {
  videoId: string;
  title: string;
  videoUrl: string;
  webmUrl?: string;
  thumbnailUrl: string;
  shouldMountVideo: boolean;
  isActive: boolean;
};

type WebViewPlayerMessage = {
  type: 'ready' | 'progress' | 'error';
  videoId?: string;
  currentTime?: number;
  code?: number;
  message?: string;
};

const WEBVIEW_ORIGIN_WHITELIST = ['*'];

/**
 * WebView-backed counterpart to `VideoPlayerLayer` for side-by-side comparison.
 * Keeps the exact same `±1` bounded mount window, renders a native cover image underneath
 * until the embedded Part C HTML reports `ready`, and drives play/pause via `injectJavaScript`
 * without reloading the document when pages settle or lose focus.
 */
function WebViewPlayerLayerImpl({
  videoId,
  title,
  videoUrl,
  webmUrl,
  thumbnailUrl,
  shouldMountVideo,
  isActive,
}: WebViewPlayerLayerProps) {
  const webViewRef = useRef<WebView<{}> | null>(null);
  if (shouldMountVideo) {
    recordMediaLayerRender();
  }

  const [bootActive] = useState(isActive);
  const [isWebReady, setIsWebReady] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [errorDetail, setErrorDetail] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!shouldMountVideo) {
      setIsWebReady(false);
      setHasError(false);
      setErrorDetail('');
    }
  }, [shouldMountVideo]);

  useEffect(() => {
    if (!shouldMountVideo) {
      return;
    }
    webViewRef.current?.injectJavaScript(
      `window.__setFeedPlayback && window.__setFeedPlayback(${
        isActive ? 'true' : 'false'
      }); true;`,
    );
  }, [isActive, shouldMountVideo]);

  const html = useMemo(() => {
    // ASSUMPTION: `reloadNonce` increments when tapping Retry so the HTML payload is regenerated
    // cleanly from the latest saved playback position.
    const initialSeekSeconds =
      reloadNonce >= 0 ? feedActions.getPlaybackProgress(videoId) : 0;
    return buildVideoDetailHtml({
      videoId,
      title,
      videoUrl,
      webmUrl,
      thumbnailUrl,
      initialActive: bootActive,
      initialSeekSeconds,
    });
  }, [
    bootActive,
    reloadNonce,
    thumbnailUrl,
    title,
    videoId,
    videoUrl,
    webmUrl,
  ]);

  // ASSUMPTION: Inline HTML (`source.html`) defaults to `about:blank` without a base URL, causing
  // Chromium/Android System WebView to block or mishandle certain remote HTTPS streams, CORS checks,
  // and `preconnect` hints. Providing `baseUrl: 'https://localhost/'` establishes a standard HTTPS
  // document origin while keeping playback inline and sandboxed cleanly.
  const source = useMemo(
    () => ({ html, baseUrl: 'https://localhost/' }),
    [html],
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const parsed = JSON.parse(
          event.nativeEvent.data,
        ) as WebViewPlayerMessage;
        if (parsed.type === 'ready') {
          setIsWebReady(true);
          setHasError(false);
          markVideoFirstFrameReady(videoId);
        } else if (
          parsed.type === 'progress' &&
          typeof parsed.currentTime === 'number' &&
          Number.isFinite(parsed.currentTime)
        ) {
          feedActions.savePlaybackProgress(videoId, parsed.currentTime);
        } else if (parsed.type === 'error') {
          const detail = `media(${parsed.code ?? 0}): ${
            parsed.message ?? 'unknown'
          }`;
          console.warn('[WebViewPlayerLayer]', videoId, detail);
          setErrorDetail(detail);
          setHasError(true);
        }
      } catch {
        // Ignore non-JSON messages emitted by third-party media controls.
      }
    },
    [videoId],
  );

  const handleLoadEnd = useCallback(() => {
    webViewRef.current?.injectJavaScript(
      `window.__setFeedPlayback && window.__setFeedPlayback(${
        isActive ? 'true' : 'false'
      }); true;`,
    );
  }, [isActive]);

  const handleWebError = useCallback(
    (event: {
      nativeEvent?: {
        description?: string;
        statusCode?: number;
        code?: number;
      };
    }) => {
      const ne = event?.nativeEvent;
      const detail = `webview(${ne?.statusCode ?? ne?.code ?? 'err'}): ${
        ne?.description ?? 'unknown'
      }`;
      console.warn('[WebViewPlayerLayer]', videoId, detail);
      setErrorDetail(detail);
      setHasError(true);
    },
    [videoId],
  );

  const handleRetry = useCallback(() => {
    setHasError(false);
    setErrorDetail('');
    setIsWebReady(false);
    setReloadNonce(nonce => nonce + 1);
  }, []);

  const showPosterOverlay = !shouldMountVideo || !isWebReady || hasError;

  return (
    <View style={styles.container}>
      {shouldMountVideo && !hasError ? (
        <View pointerEvents="none" style={styles.webview}>
          <WebView<{}>
            key={`${videoId}-${reloadNonce}`}
            ref={webViewRef}
            source={source}
            originWhitelist={WEBVIEW_ORIGIN_WHITELIST}
            style={styles.webview}
            scrollEnabled={false}
            nestedScrollEnabled={false}
            bounces={false}
            overScrollMode="never"
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo={false}
            javaScriptEnabled
            cacheEnabled
            androidLayerType="hardware"
            webviewDebuggingEnabled={__DEV__}
            onMessage={handleMessage}
            onLoadEnd={handleLoadEnd}
            onError={handleWebError}
            onHttpError={handleWebError}
          />
        </View>
      ) : null}

      {showPosterOverlay ? (
        <View pointerEvents="none" style={styles.webview}>
          <FastImage
            source={{
              uri: thumbnailUrl,
              priority: isActive
                ? FastImage.priority.high
                : FastImage.priority.normal,
              cache: FastImage.cacheControl.immutable,
            }}
            style={styles.posterMedia}
            resizeMode={FastImage.resizeMode.cover}
            transition={FastImage.transition.none}
          />
        </View>
      ) : null}

      {shouldMountVideo && !isWebReady && !hasError && isActive ? (
        <View pointerEvents="none" style={styles.statusOverlay}>
          <ActivityIndicator size="large" color="#ffffff" />
        </View>
      ) : null}

      {hasError ? (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorText}>Unable to load HTML video player</Text>
          {errorDetail ? (
            <Text style={styles.errorDetailText}>{errorDetail}</Text>
          ) : null}
          <Pressable
            onPress={handleRetry}
            accessibilityRole="button"
            accessibilityLabel="Retry WebView video playback"
            style={styles.retryButton}
          >
            <Text style={styles.retryLabel}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export const WebViewPlayerLayer = React.memo(WebViewPlayerLayerImpl);

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  webview: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  posterMedia: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  statusOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  errorText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  errorDetailText: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 12,
    marginBottom: 12,
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  retryLabel: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
});
