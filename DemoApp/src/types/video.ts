export type VideoItem = {
  id: string;
  authorName: string;
  authorAvatar: string;
  videoUrl: string;
  webmUrl?: string;
  thumbnailUrl: string;
  title: string;
  liked: boolean;
  likeCount: number;
  followed: boolean;
};

export type VideoMountState = 'unmounted' | 'preloaded' | 'active';

export type FeedMediaMode = 'native' | 'webview';

export type AppFeedMode =
  | 'baseline-native'
  | 'optimized-native'
  | 'baseline-webview'
  | 'optimized-webview';

export type RootStackParamList = {
  FeedHome: undefined;
  CreatorDetail: { videoId: string };
};

export type VideoFeedScreenProps = {
  /**
   * ASSUMPTION: `DemoApp` now integrates `@react-navigation/native` + `@react-navigation/native-stack`,
   * automatically binding playback focus to the active route via `useOptionalNavigationFocused()`.
   * Callers or isolated tests can still pass an explicit `isFocused` override to force pause/play.
   */
  isFocused?: boolean;
  /**
   * Optional dataset override for deterministic testing or host injection.
   */
  initialVideos?: VideoItem[];
  /**
   * Rendering backend for the video stage. Defaults to `'native'` (`react-native-video`);
   * `'webview'` renders the exact same feed structure using `WebViewPlayerLayer`.
   */
  mediaMode?: FeedMediaMode;
};
