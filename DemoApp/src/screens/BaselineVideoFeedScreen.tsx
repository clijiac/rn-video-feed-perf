import React, { useEffect, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type FlatListProps,
  type ListRenderItemInfo,
} from 'react-native';
import Video from 'react-native-video';
import { createMockVideos } from '../data/mockVideos';
import { useOptionalSafeAreaInsets } from '../hooks/useOptionalSafeAreaInsets';
import type { VideoItem } from '../types/video';
import {
  markVideoFirstFrameReady,
  markVideoTransitionStart,
  recordFeedRender,
  recordMediaLayerRender,
  recordTimelineEvent,
} from '../utils/perfTelemetry';

const SCREEN_HEIGHT = Dimensions.get('window').height;

type BaselineViewableCallback = NonNullable<
  FlatListProps<VideoItem>['onViewableItemsChanged']
>;

type BaselineVideoStageProps = {
  videoId: string;
  videoUrl: string;
  paused: boolean;
};

function BaselineVideoStage({
  videoId,
  videoUrl,
  paused,
}: BaselineVideoStageProps) {
  recordMediaLayerRender();

  return (
    <Video
      source={{ uri: videoUrl }}
      style={styles.media}
      paused={paused}
      repeat
      muted
      resizeMode="cover"
      onReadyForDisplay={() => markVideoFirstFrameReady(videoId)}
    />
  );
}

/**
 * ASSUMPTION: Faithfully reproduces Part B's unoptimized `VideoFeedScreen` (`baseline/VideoFeedScreen.original.tsx`)
 * inside the live app for real device / Detox Before vs. After comparison:
 * - Uses `createMockVideos(120)` so baseline and optimized modes stream identical real MP4/cover URLs.
 * - Preserves every Part B anti-pattern: parent `useState(videos)`, O(N) array `map` on Like/Follow,
 *   unconditional `useEffect`, static `Dimensions.get('window').height`, no `getItemLayout`, default
 *   `windowSize={21}`, unstable `keyExtractor` `${id}-${index}`, inline `onViewableItemsChanged`,
 *   direct `<Video>` vs `<Image>` swap (no `onReadyForDisplay` overlay or `ViewType.TEXTURE`),
 *   no `±1` player cap, no focus/AppState pause, and eagerly mounted `<Modal>`.
 * - Adds standardized `testID`s so the same Detox script drives all 4 comparison modes identically.
 */
export default function BaselineVideoFeedScreen() {
  const insets = useOptionalSafeAreaInsets();
  const [videos, setVideos] = useState<VideoItem[]>(() =>
    createMockVideos(120),
  );
  const [currentVideoId, setCurrentVideoId] = useState<string | null>(
    () => videos[0]?.id ?? null,
  );
  const [visibleVideoIds, setVisibleVideoIds] = useState<string[]>(() =>
    videos[0] ? [videos[0].id] : [],
  );
  const [commentVisible, setCommentVisible] = useState(false);
  const [selectedCommentVideoId, setSelectedCommentVideoId] = useState<
    string | null
  >(null);

  useEffect(() => {
    recordFeedRender();
  });

  const toggleLike = (id: string) => {
    recordTimelineEvent('baseline_like_tap', id);
    setVideos(
      videos.map(item =>
        item.id === id
          ? {
              ...item,
              liked: !item.liked,
              likeCount: item.liked
                ? Math.max(0, item.likeCount - 1)
                : item.likeCount + 1,
            }
          : item,
      ),
    );
  };

  const toggleFollow = (id: string) => {
    recordTimelineEvent('baseline_follow_tap', id);
    setVideos(
      videos.map(item =>
        item.id === id
          ? {
              ...item,
              followed: !item.followed,
            }
          : item,
      ),
    );
  };

  const openComments = (id: string) => {
    recordTimelineEvent('baseline_open_comments', id);
    setSelectedCommentVideoId(id);
    setCommentVisible(true);
  };

  const handleViewableItemsChanged: BaselineViewableCallback = ({
    viewableItems,
  }) => {
    const ids = viewableItems
      .map(v => v.item?.id)
      .filter((id): id is string => typeof id === 'string');
    if (ids.length > 0) {
      setVisibleVideoIds(ids);
      setCurrentVideoId(ids[0]);
      markVideoTransitionStart(ids[0]);
    }
  };

  const renderItem = ({ item }: ListRenderItemInfo<VideoItem>) => {
    const isCurrent = currentVideoId === item.id;
    const isVisible = visibleVideoIds.includes(item.id);

    return (
      <View testID={`feed-item-${item.id}`} style={styles.page}>
        {isVisible ? (
          <BaselineVideoStage
            videoId={item.id}
            videoUrl={item.videoUrl}
            paused={!isCurrent}
          />
        ) : (
          <Image source={{ uri: item.thumbnailUrl }} style={styles.media} />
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
        >
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.author}>{item.authorName}</Text>

          <TouchableOpacity
            testID={`like-btn-${item.id}`}
            onPress={() => toggleLike(item.id)}
          >
            <Text style={styles.actionText}>
              {item.liked ? 'Unlike' : 'Like'} · {item.likeCount}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID={`follow-btn-${item.id}`}
            onPress={() => toggleFollow(item.id)}
          >
            <Text style={styles.actionText}>
              {item.followed ? 'Following' : 'Follow'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID={`comments-btn-${item.id}`}
            onPress={() => openComments(item.id)}
          >
            <Text style={styles.actionText}>Comments</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        testID="feed-list"
        data={videos}
        pagingEnabled
        keyExtractor={(item, index) => `${item.id}-${index}`}
        renderItem={renderItem}
        onViewableItemsChanged={handleViewableItemsChanged}
      />

      <Modal
        visible={commentVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        statusBarTranslucent
      >
        <View
          testID="comments-modal"
          style={[
            styles.modalBody,
            {
              paddingTop: insets.top + 24,
              paddingBottom: insets.bottom + 24,
              paddingLeft: insets.left + 24,
              paddingRight: insets.right + 24,
            },
          ]}
        >
          <Text style={styles.modalTitle}>
            Comments for {selectedCommentVideoId}
          </Text>

          <TouchableOpacity
            testID="comments-close-btn"
            onPress={() => setCommentVisible(false)}
          >
            <Text style={styles.modalClose}>Close</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  page: {
    height: SCREEN_HEIGHT,
    backgroundColor: '#000000',
  },
  media: {
    width: '100%',
    height: '100%',
  },
  overlay: {
    position: 'absolute',
    bottom: 60,
    left: 16,
    right: 16,
  },
  title: {
    color: '#ffffff',
    fontSize: 18,
  },
  author: {
    color: '#ffffff',
  },
  actionText: {
    color: '#ffffff',
    marginTop: 6,
  },
  modalBody: {
    flex: 1,
    padding: 24,
  },
  modalTitle: {
    fontSize: 16,
    color: '#111111',
  },
  modalClose: {
    marginTop: 16,
    fontSize: 16,
    color: '#2563eb',
  },
});
