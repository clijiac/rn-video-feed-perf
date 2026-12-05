import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import FastImage from '@d11/react-native-fast-image';
import Video, {
  BufferingStrategyType,
  ViewType,
  type BufferConfig,
  type OnProgressData,
  type ReactVideoPoster,
  type ReactVideoSource,
} from 'react-native-video';
import { feedActions } from '../store/videoFeedStore';
import {
  markVideoFirstFrameReady,
  recordMediaLayerRender,
} from '../utils/perfTelemetry';

type VideoPlayerLayerProps = {
  videoId: string;
  videoUrl: string;
  thumbnailUrl: string;
  shouldMountVideo: boolean;
  isActive: boolean;
};

/**
 * ASSUMPTION: The prompt does not specify buffer sizes, looping/audio defaults, resume cadence, or
 * failure recovery UX. We assume looping short-form playback (`repeat`), 1s saved resume checkpoints,
 * bounded startup buffering (`bufferForPlaybackMs: 1000`, `maxBufferMs: 5000`, honoring Media3
 * ExoPlayer's invariant `maxBufferMs >= minBufferMs >= bufferForPlaybackAfterRebufferMs >= bufferForPlaybackMs`),
 * and an inline Retry banner so stalled or failed clips on flaky networks can recover cleanly.
 */
const FEED_BUFFER_CONFIG: BufferConfig = {
  minBufferMs: 2500,
  maxBufferMs: 5000,
  bufferForPlaybackMs: 1000,
  bufferForPlaybackAfterRebufferMs: 2000,
};

function VideoPlayerLayerImpl({
  videoId,
  videoUrl,
  thumbnailUrl,
  shouldMountVideo,
  isActive,
}: VideoPlayerLayerProps) {
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  if (shouldMountVideo) {
    recordMediaLayerRender();
  }

  // Capture saved resume position once at mount time so updating playback progress
  // does NOT mutate `source` and inadvertently reload the native player.
  const initialStartPositionMsRef = useRef<number | null>(null);
  if (shouldMountVideo && initialStartPositionMsRef.current === null) {
    initialStartPositionMsRef.current = Math.round(
      feedActions.getPlaybackProgress(videoId) * 1000,
    );
  }

  // Reset ready/error flags and captured resume timestamp when this cell drops outside
  // the ±1 pre-mount window so re-entering later starts cleanly from saved progress.
  useEffect(() => {
    if (!shouldMountVideo) {
      setIsVideoReady(false);
      setHasError(false);
      initialStartPositionMsRef.current = null;
    }
  }, [shouldMountVideo]);

  const videoSource = useMemo<ReactVideoSource>(
    () => ({
      uri: videoUrl,
      startPosition:
        (initialStartPositionMsRef.current ?? 0) > 0
          ? initialStartPositionMsRef.current ?? undefined
          : undefined,
      bufferConfig: FEED_BUFFER_CONFIG,
    }),
    // `retryCount` intentionally forces a fresh source object on explicit retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [videoUrl, retryCount],
  );

  const posterConfig = useMemo<ReactVideoPoster>(
    () => ({
      source: { uri: thumbnailUrl },
      resizeMode: 'cover',
    }),
    [thumbnailUrl],
  );

  const handleReadyForDisplay = useCallback(() => {
    setIsVideoReady(true);
    setHasError(false);
    markVideoFirstFrameReady(videoId);
  }, [videoId]);

  const handleProgress = useCallback(
    (data: OnProgressData) => {
      feedActions.savePlaybackProgress(videoId, data.currentTime);
    },
    [videoId],
  );

  const handleError = useCallback(() => {
    setHasError(true);
    setIsVideoReady(false);
  }, []);

  const handleRetry = useCallback(() => {
    setHasError(false);
    setIsVideoReady(false);
    setRetryCount(c => c + 1);
  }, []);

  const showThumbnailFallback = !shouldMountVideo || !isVideoReady || hasError;

  return (
    <View style={styles.layer}>
      {shouldMountVideo && !hasError ? (
        <Video
          key={`${videoId}-${retryCount}`}
          source={videoSource}
          style={styles.media}
          paused={!isActive}
          repeat
          resizeMode="cover"
          poster={posterConfig}
          /*
           * ASSUMPTION: Android defaults to SurfaceView (hardware punch-through window),
           * which commonly flashes black during FlatList transitions or overlay clipping.
           * Using `ViewType.TEXTURE` (the v6 replacement for `useTextureView`) composites
           * video inside the standard view hierarchy, eliminating black transition flashes
           * at a small GPU copy trade-off. `hideShutterView` + transparent shutter further
           * avoids ExoPlayer's default black shutter before the first frame renders.
           */
          viewType={Platform.OS === 'android' ? ViewType.TEXTURE : undefined}
          hideShutterView={Platform.OS === 'android'}
          shutterColor="transparent"
          bufferingStrategy={BufferingStrategyType.DEPENDING_ON_MEMORY}
          progressUpdateInterval={1000}
          onReadyForDisplay={handleReadyForDisplay}
          onProgress={handleProgress}
          onError={handleError}
        />
      ) : null}

      {/* Keep the FastImage cover mounted until the first video frame reaches display
          (`onReadyForDisplay`), eliminating the black unmount gap under bounded Glide memory. */}
      {showThumbnailFallback ? (
        <View pointerEvents="none" style={styles.thumbnailOverlay}>
          <FastImage
            source={{
              uri: thumbnailUrl,
              priority: isActive
                ? FastImage.priority.high
                : FastImage.priority.normal,
              cache: FastImage.cacheControl.immutable,
            }}
            style={styles.thumbnailCover}
            resizeMode={FastImage.resizeMode.cover}
            transition={FastImage.transition.none}
          />
        </View>
      ) : null}

      {hasError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>Video failed to load</Text>
          <Pressable
            onPress={handleRetry}
            accessibilityRole="button"
            accessibilityLabel="Retry loading video"
            style={styles.retryButton}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export const VideoPlayerLayer = React.memo(VideoPlayerLayerImpl);

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000',
  },
  media: {
    width: '100%',
    height: '100%',
  },
  thumbnailOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  thumbnailCover: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  errorBanner: {
    position: 'absolute',
    top: '45%',
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 8,
  },
  errorText: {
    color: '#fff',
    fontSize: 13,
  },
  retryButton: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#2563eb',
  },
  retryText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
});
