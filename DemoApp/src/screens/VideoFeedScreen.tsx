import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  useWindowDimensions,
  View,
  type FlatListProps,
  type LayoutChangeEvent,
  type ListRenderItemInfo,
} from 'react-native';
import { CommentsModal } from '../components/CommentsModal';
import { VideoFeedItem } from '../components/VideoFeedItem';
import { useAppStateActive } from '../hooks/useAppStateActive';
import { useOptionalNavigationFocused } from '../hooks/useOptionalNavigationFocused';
import { useThumbnailPrefetch } from '../hooks/useThumbnailPrefetch';
import {
  feedActions,
  useActiveIndex,
  useFeedIds,
  useVideoMountState,
} from '../store/videoFeedStore';
import type { FeedMediaMode, VideoFeedScreenProps } from '../types/video';
import {
  markVideoTransitionStart,
  recordFeedRender,
} from '../utils/perfTelemetry';

/**
 * Module-level constant so `FlatList` receives an immutable reference across all renders.
 * Passing an inline object or callback to `viewabilityConfig` / `onViewableItemsChanged`
 * triggers React Native's `Invariant Violation: Changing onViewableItemsChanged on the fly`.
 */
type ViewabilityConfig = NonNullable<
  FlatListProps<string>['viewabilityConfig']
>;
type ViewableItemsCallback = NonNullable<
  FlatListProps<string>['onViewableItemsChanged']
>;
type ViewableInfo = Parameters<ViewableItemsCallback>[0];

/**
 * ASSUMPTION: The baseline does not specify viewability dwell thresholds. Setting
 * `itemVisiblePercentThreshold: 80` and `minimumViewTime: 100` prevents transient mid-fling
 * cells from acquiring playback focus before a swipe settles, while keeping this config as a
 * module-level constant satisfies React Native `FlatList`'s immutable `viewabilityConfig` rule.
 */
const VIEWABILITY_CONFIG: ViewabilityConfig = {
  itemVisiblePercentThreshold: 80,
  minimumViewTime: 100,
};

const keyExtractor = (id: string): string => id;

type VideoFeedRowProps = {
  videoId: string;
  index: number;
  itemHeight: number;
  isPlaybackAllowed: boolean;
  mediaMode: FeedMediaMode;
};

/**
 * Subscribes only to the discrete mount state (`unmounted` | `preloaded` | `active`)
 * for its own `index`. When swiping from index N to N+1, only rows entering/leaving the
 * ±1 window update; the remaining rows and `VideoFeedScreen` itself do not re-render.
 */
function VideoFeedRowImpl({
  videoId,
  index,
  itemHeight,
  isPlaybackAllowed,
  mediaMode,
}: VideoFeedRowProps) {
  const mountState = useVideoMountState(index);
  const shouldMountVideo = mountState !== 'unmounted';
  const isActive = mountState === 'active' && isPlaybackAllowed;

  return (
    <VideoFeedItem
      videoId={videoId}
      itemHeight={itemHeight}
      shouldMountVideo={shouldMountVideo}
      isActive={isActive}
      mediaMode={mediaMode}
    />
  );
}

const VideoFeedRow = React.memo(VideoFeedRowImpl);

export default function VideoFeedScreen({
  isFocused,
  initialVideos,
  mediaMode = 'native',
}: VideoFeedScreenProps) {
  if (initialVideos) {
    feedActions.seedIfChanged(initialVideos);
  }

  const videoIds = useFeedIds();
  const activeIndex = useActiveIndex();
  const isAppActive = useAppStateActive();
  const isNavFocused = useOptionalNavigationFocused();
  const effectiveFocused = isFocused ?? isNavFocused;
  const isPlaybackAllowed = effectiveFocused && isAppActive;

  // ASSUMPTION: `Dimensions.get('window').height` in the baseline drifts under Android soft-nav
  // bars, safe areas, split-screen, and orientation changes. Measuring actual container layout
  // height via `onLayout` (falling back to `useWindowDimensions()` before first layout) ensures
  // exact paging snap intervals across devices.
  const { height: windowHeight } = useWindowDimensions();
  const [measuredHeight, setMeasuredHeight] = useState<number>(0);
  const itemHeight = measuredHeight > 0 ? measuredHeight : windowHeight;

  // Capture initial index on mount so returning to the screen restores the last watched page
  // via `initialScrollIndex` without jumping if `activeIndex` updates during scrolling.
  const initialScrollIndexRef = useRef<number>(
    feedActions.getActiveIndexSnapshot(),
  );

  useThumbnailPrefetch(videoIds, activeIndex, 3);

  useEffect(() => {
    recordFeedRender();
  });

  useEffect(() => {
    const activeId = videoIds[activeIndex];
    if (activeId) {
      markVideoTransitionStart(activeId);
    }
  }, [videoIds, activeIndex]);

  const handleContainerLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    if (nextHeight > 0) {
      setMeasuredHeight(prev => (prev === nextHeight ? prev : nextHeight));
    }
  }, []);

  const getItemLayout = useCallback(
    (_data: ArrayLike<string> | null | undefined, index: number) => ({
      length: itemHeight,
      offset: itemHeight * index,
      index,
    }),
    [itemHeight],
  );

  // Ref-stabilized viewability handler prevents VirtualizedList runtime crash on re-render
  // and guards against empty transient `viewableItems` arrays during fast flings.
  const onViewableItemsChangedRef = useRef<ViewableItemsCallback>(
    ({ viewableItems }: ViewableInfo) => {
      const topVisible = viewableItems.find(
        token => token.isViewable && typeof token.index === 'number',
      );
      if (topVisible && typeof topVisible.index === 'number') {
        feedActions.setActiveIndex(topVisible.index);
      }
    },
  );

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<string>) => (
      <VideoFeedRow
        videoId={item}
        index={index}
        itemHeight={itemHeight}
        isPlaybackAllowed={isPlaybackAllowed}
        mediaMode={mediaMode}
      />
    ),
    [itemHeight, isPlaybackAllowed, mediaMode],
  );

  return (
    <View style={styles.container} onLayout={handleContainerLayout}>
      <FlatList
        testID="feed-list"
        // ASSUMPTION: The baseline fixes the dataset at 120 items in memory with no backend
        // cursor/pagination API. In production, `onEndReached` would append page cursors into
        // the normalized Zustand store without recreating existing `ids` entries.
        data={videoIds}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        getItemLayout={getItemLayout}
        initialScrollIndex={
          initialScrollIndexRef.current > 0
            ? initialScrollIndexRef.current
            : undefined
        }
        pagingEnabled
        snapToInterval={itemHeight}
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        /*
         * ASSUMPTION: `windowSize={5}` tightens FlatList's default (21 viewports) down to
         * ~2 viewports above/below, cutting off-screen node retention. `removeClippedSubviews`
         * is intentionally kept `false` on this full-screen video feed because clipping
         * native Android video views frequently causes surface flicker; native decoder/memory
         * pressure is bounded instead by the ±1 `<Video>` mount window in `VideoFeedRow`.
         */
        windowSize={5}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={false}
        viewabilityConfig={VIEWABILITY_CONFIG}
        onViewableItemsChanged={onViewableItemsChangedRef.current}
      />
      <CommentsModal />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
});
