import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  feedActions,
  useVideoFollow,
  useVideoLike,
} from '../store/videoFeedStore';
import { markInteraction } from '../utils/perfTelemetry';

type ActionButtonProps = {
  videoId: string;
};

const ACTION_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

/**
 * ASSUMPTION: The prompt specifies interactive Like, Follow, and Comments buttons without defining
 * a backend API, retry policy, or optimistic rollback contract. Actions update the normalized Zustand
 * store optimistically (`likeCount` clamped >= 0); production would dispatch idempotent mutations and
 * revert on request failure while keeping fine-grained selector boundaries intact.
 */
function LikeButtonImpl({ videoId }: ActionButtonProps) {
  const { liked, likeCount } = useVideoLike(videoId);
  const handlePress = useCallback(() => {
    markInteraction('like_tap', videoId);
    feedActions.toggleLike(videoId);
  }, [videoId]);

  return (
    <Pressable
      testID={`like-btn-${videoId}`}
      onPress={handlePress}
      hitSlop={ACTION_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={liked ? 'Unlike video' : 'Like video'}
      accessibilityState={{ selected: liked }}
      style={styles.actionButton}
    >
      <Text style={styles.actionText}>
        {liked ? 'Unlike' : 'Like'} · {likeCount}
      </Text>
    </Pressable>
  );
}

const LikeButton = React.memo(LikeButtonImpl);

function FollowButtonImpl({ videoId }: ActionButtonProps) {
  const followed = useVideoFollow(videoId);
  const handlePress = useCallback(() => {
    markInteraction('follow_tap', videoId);
    feedActions.toggleFollow(videoId);
  }, [videoId]);

  return (
    <Pressable
      testID={`follow-btn-${videoId}`}
      onPress={handlePress}
      hitSlop={ACTION_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={followed ? 'Unfollow creator' : 'Follow creator'}
      accessibilityState={{ selected: followed }}
      style={styles.actionButton}
    >
      <Text style={styles.actionText}>{followed ? 'Following' : 'Follow'}</Text>
    </Pressable>
  );
}

const FollowButton = React.memo(FollowButtonImpl);

function CommentsButtonImpl({ videoId }: ActionButtonProps) {
  const handlePress = useCallback(() => {
    markInteraction('comments_open', videoId);
    feedActions.openComments(videoId);
  }, [videoId]);

  return (
    <Pressable
      testID={`comments-btn-${videoId}`}
      onPress={handlePress}
      hitSlop={ACTION_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel="Open comments"
      style={styles.actionButton}
    >
      <Text style={styles.actionText}>Comments</Text>
    </Pressable>
  );
}

const CommentsButton = React.memo(CommentsButtonImpl);

function VideoActionBarImpl({ videoId }: ActionButtonProps) {
  return (
    <View style={styles.actionsRow}>
      <LikeButton videoId={videoId} />
      <FollowButton videoId={videoId} />
      <CommentsButton videoId={videoId} />
    </View>
  );
}

export const VideoActionBar = React.memo(VideoActionBarImpl);

const styles = StyleSheet.create({
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
  },
  actionButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  actionText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
});
