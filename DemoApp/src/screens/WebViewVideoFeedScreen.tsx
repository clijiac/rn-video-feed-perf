import React from 'react';
import VideoFeedScreen from './VideoFeedScreen';
import type { VideoFeedScreenProps } from '../types/video';

type WebViewVideoFeedScreenProps = Omit<VideoFeedScreenProps, 'mediaMode'>;

/**
 * ASSUMPTION: Part C specifies WebView/hybrid rendering for video detail pages rather than the main feed.
 * In Dev and explicit `-PdemoBenchmark=true` builds, this screen mirrors the exact same FlatList paging
 * window (`±1`), normalized store, and overlay chrome onto `WebViewPlayerLayer` for apples-to-apples
 * native vs. WebView benchmarking; it is tree-shaken out of standard Production Release builds.
 */
export default function WebViewVideoFeedScreen(
  props: WebViewVideoFeedScreenProps,
) {
  return <VideoFeedScreen {...props} mediaMode="webview" />;
}
