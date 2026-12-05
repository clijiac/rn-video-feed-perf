import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FastImage from '@d11/react-native-fast-image';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  feedActions,
  useVideoFollow,
  useVideoLike,
} from '../store/videoFeedStore';
import type { RootStackParamList } from '../types/video';
import { markInteraction } from '../utils/perfTelemetry';

type Props = NativeStackScreenProps<RootStackParamList, 'CreatorDetail'>;

/**
 * ASSUMPTION: Because the prompt describes users "leaving the feed and coming back" without specifying
 * a destination route, `CreatorDetailScreen` models a realistic secondary route pushed from the creator
 * row: pushing blurs `FeedHome` (pausing active playback cleanly without unmounting the feed), shares live
 * normalized Zustand state (`liked`, `followed`, `savedSeconds`), and pops back without reloading data.
 */
export default function CreatorDetailScreen({ navigation, route }: Props) {
  const { videoId } = route.params;
  const video = feedActions.getVideoSnapshot(videoId);
  const { liked, likeCount } = useVideoLike(videoId);
  const followed = useVideoFollow(videoId);
  const savedSeconds = feedActions.getPlaybackProgress(videoId);

  useEffect(() => {
    markInteraction('creator_detail_mount', videoId);
  }, [videoId]);

  const handleGoBack = () => {
    markInteraction('nav_back_to_feed', videoId);
    navigation.goBack();
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      testID="creator-detail-screen"
      style={styles.safeArea}
    >
      <View style={styles.container}>
        <Pressable
          testID="nav-back-btn"
          onPress={handleGoBack}
          accessibilityRole="button"
          accessibilityLabel="Back to Feed"
          style={styles.backButton}
        >
          <Text style={styles.backText}>← Back to Feed</Text>
        </Pressable>

        <View style={styles.card}>
          {video ? (
            <>
              <View style={styles.headerRow}>
                <FastImage
                  source={{
                    uri: video.authorAvatar,
                    priority: FastImage.priority.normal,
                    cache: FastImage.cacheControl.immutable,
                  }}
                  style={styles.avatar}
                  resizeMode={FastImage.resizeMode.cover}
                  transition={FastImage.transition.none}
                />
                <View style={styles.headerText}>
                  <Text style={styles.author}>{video.authorName}</Text>
                  <Text style={styles.subtitle}>Video ID: {video.id}</Text>
                </View>
              </View>
              <Text style={styles.title}>{video.title}</Text>
              <Text style={styles.meta}>
                {`Status: ${liked ? 'Liked' : 'Not liked'} (${likeCount}) · ${
                  followed ? 'Following' : 'Not following'
                }`}
              </Text>
              <Text style={styles.meta}>
                {`Saved playback checkpoint: ${savedSeconds.toFixed(1)}s`}
              </Text>
            </>
          ) : (
            <Text style={styles.title}>Creator video unavailable</Text>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  container: {
    flex: 1,
    padding: 16,
  },
  backButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#1e293b',
    marginBottom: 20,
  },
  backText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 16,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1f2937',
  },
  headerText: {
    flex: 1,
  },
  author: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 2,
  },
  title: {
    color: '#e2e8f0',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 10,
  },
  meta: {
    color: '#94a3b8',
    fontSize: 13,
    marginTop: 4,
  },
});
