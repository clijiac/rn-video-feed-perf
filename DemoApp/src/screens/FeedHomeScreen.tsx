import React from 'react';
import { StyleSheet, View } from 'react-native';
import VideoFeedScreen from './VideoFeedScreen';

/**
 * ASSUMPTION: In standard Production Release builds (`__DEV__ === false`), users expect only the
 * optimized native feed screen—with zero dev mode tabs, baseline implementations, or FPS/render HUDs—
 * while navigating to creator profiles directly from each item's creator row.
 */
export default function FeedHomeScreen() {
  return (
    <View testID="release-feed-home" style={styles.container}>
      <VideoFeedScreen />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
