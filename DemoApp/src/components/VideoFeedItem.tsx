import React, { useCallback, useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import FastImage from '@d11/react-native-fast-image';
import { useOptionalSafeAreaInsets } from '../hooks/useOptionalSafeAreaInsets';
import { feedActions } from '../store/videoFeedStore';
import type { FeedMediaMode } from '../types/video';
import { markInteraction } from '../utils/perfTelemetry';
import { VideoActionBar } from './VideoActionBar';
import { VideoPlayerLayer } from './VideoPlayerLayer';
import { WebViewPlayerLayer } from './WebViewPlayerLayer';

type VideoFeedItemProps = {
  videoId: string;
  itemHeight: number;
  shouldMountVideo: boolean;
  isActive: boolean;
  mediaMode?: FeedMediaMode;
};

/**
 * ASSUMPTION: Static item metadata (`title`, `authorName`, `authorAvatar`, media URLs) is treated as
 * immutable within a feed session so `VideoFeedItem` reads it once without subscribing to Like/Follow
 * updates. `authorAvatar` existed on the baseline `VideoItem` type but was never rendered; displaying
 * it here with low-priority cached `FastImage` and making the creator header tappable (no-op when
 * rendered outside a `NavigationContainer`) completes the card UI cleanly.
 */
function VideoFeedItemImpl({
  videoId,
  itemHeight,
  shouldMountVideo,
  isActive,
  mediaMode = 'native',
}: VideoFeedItemProps) {
  const navigation = useContext(NavigationContext);
  const insets = useOptionalSafeAreaInsets();
  const handleOpenCreator = useCallback(() => {
    if (!navigation) {
      return;
    }
    markInteraction('nav_push_detail', videoId);
    (
      navigation as {
        navigate: (
          screen: 'CreatorDetail',
          params: { videoId: string },
        ) => void;
      }
    ).navigate('CreatorDetail', { videoId });
  }, [navigation, videoId]);

  const item = feedActions.getVideoSnapshot(videoId);
  if (!item) {
    return null;
  }

  return (
    <View
      testID={`feed-item-${item.id}`}
      style={[styles.container, { height: itemHeight }]}
    >
      {mediaMode === 'webview' ? (
        <WebViewPlayerLayer
          videoId={item.id}
          title={item.title}
          videoUrl={item.videoUrl}
          webmUrl={item.webmUrl}
          thumbnailUrl={item.thumbnailUrl}
          shouldMountVideo={shouldMountVideo}
          isActive={isActive}
        />
      ) : (
        <VideoPlayerLayer
          videoId={item.id}
          videoUrl={item.videoUrl}
          thumbnailUrl={item.thumbnailUrl}
          shouldMountVideo={shouldMountVideo}
          isActive={isActive}
        />
      )}

      <View
        style={[
          styles.overlay,
          {
            bottom: Math.max(insets.bottom + 24, 48),
            left: insets.left + 16,
            right: insets.right + 16,
          },
        ]}
        pointerEvents="box-none"
      >
        <Pressable
          testID={`creator-row-${item.id}`}
          onPress={handleOpenCreator}
          accessibilityRole="button"
          accessibilityLabel={`View ${item.authorName} profile`}
          style={styles.authorRow}
        >
          <FastImage
            source={{
              uri: item.authorAvatar,
              priority: FastImage.priority.low,
              cache: FastImage.cacheControl.immutable,
            }}
            style={styles.avatar}
            resizeMode={FastImage.resizeMode.cover}
            transition={FastImage.transition.none}
          />
          <Text style={styles.authorName}>{item.authorName}</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
        <VideoActionBar videoId={item.id} />
      </View>
    </View>
  );
}

export const VideoFeedItem = React.memo(VideoFeedItemImpl);

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  overlay: {
    position: 'absolute',
    bottom: 60,
    left: 16,
    right: 16,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#1f2937',
  },
  authorName: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  title: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '500',
  },
});
