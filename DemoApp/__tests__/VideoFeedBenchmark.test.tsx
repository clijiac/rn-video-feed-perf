import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {
  AppState,
  FlatList,
  Platform,
  Text,
  TouchableOpacity,
} from 'react-native';

let videoRenderCount = 0;
let MockVideoComponent: React.ComponentType<Record<string, unknown>>;
let MockWebViewComponent: React.ComponentType<Record<string, unknown>>;
let MockFastImageComponent: React.ComponentType<Record<string, unknown>>;
const mockWebViewInject = jest.fn();
const mockFastImagePreload = jest.fn();
const mockFastImageClearMemoryCache = jest.fn(() => Promise.resolve());

jest.mock('react-native-video', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  MockVideoComponent = (props: Record<string, unknown>) => {
    videoRenderCount += 1;
    const rest = { ...props };
    delete rest.testID;
    return ReactActual.createElement(View, rest);
  };
  return {
    __esModule: true,
    default: MockVideoComponent,
    ViewType: { TEXTURE: 0, SURFACE: 1, SURFACE_SECURE: 2 },
    BufferingStrategyType: {
      DEFAULT: 'Default',
      DISABLE_BUFFERING: 'DisableBuffering',
      DEPENDING_ON_MEMORY: 'DependingOnMemory',
    },
  };
});

jest.mock('react-native-webview', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  MockWebViewComponent = ReactActual.forwardRef(
    (props: Record<string, unknown>, ref: React.Ref<unknown>) => {
      ReactActual.useImperativeHandle(ref, () => ({
        injectJavaScript: mockWebViewInject,
      }));
      return ReactActual.createElement(View, props);
    },
  );
  return {
    __esModule: true,
    default: MockWebViewComponent,
    WebView: MockWebViewComponent,
  };
});

jest.mock('@d11/react-native-fast-image', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  MockFastImageComponent = (props: Record<string, unknown>) =>
    ReactActual.createElement(View, props);
  const FastImageMock = Object.assign(MockFastImageComponent, {
    priority: { low: 'low', normal: 'normal', high: 'high' },
    cacheControl: {
      immutable: 'immutable',
      web: 'web',
      cacheOnly: 'cacheOnly',
    },
    resizeMode: {
      contain: 'contain',
      cover: 'cover',
      stretch: 'stretch',
      center: 'center',
    },
    transition: { fade: 'fade', none: 'none' },
    preload: (...args: unknown[]) => mockFastImagePreload(...args),
    clearMemoryCache: () => mockFastImageClearMemoryCache(),
    clearDiskCache: jest.fn(() => Promise.resolve()),
  });
  return {
    __esModule: true,
    default: FastImageMock,
  };
});

jest.mock('react-native-performance', () => ({
  __esModule: true,
  default: {
    mark: jest.fn(),
    measure: jest.fn(),
  },
  PerformanceObserver: jest.fn(),
}));

const OriginalVideoFeedScreen =
  require('../../baseline/VideoFeedScreen.original')
    .default as React.ComponentType;
import RefactoredVideoFeedScreen from '../src/screens/VideoFeedScreen';
import WebViewVideoFeedScreen from '../src/screens/WebViewVideoFeedScreen';
import {
  VERIFIED_SAMPLE_MEDIA,
  createMockVideos,
} from '../src/data/mockVideos';
import { buildVideoDetailHtml } from '../src/hybrid/buildVideoDetailHtml';
import {
  feedActions,
  sanitizeRozeniteFeedState,
  useVideoFeedStore,
} from '../src/store/videoFeedStore';

function getTextContent(node: ReactTestRenderer.ReactTestInstance): string {
  return node
    .findAllByType(Text)
    .map(t =>
      Array.isArray(t.props.children)
        ? t.props.children.join('')
        : String(t.props.children ?? ''),
    )
    .join(' ');
}

function findButtonByLabel(
  root: ReactTestRenderer.ReactTestInstance,
  matcher: RegExp,
): ReactTestRenderer.ReactTestInstance {
  const accessibleButtons = root.findAll(
    n =>
      typeof n.props?.onPress === 'function' &&
      (matcher.test(String(n.props?.accessibilityLabel ?? '')) ||
        matcher.test(getTextContent(n))),
  );
  if (accessibleButtons.length > 0) {
    return accessibleButtons[0];
  }

  const touchables = root.findAllByType(TouchableOpacity);
  const foundTouchable = touchables.find(t => matcher.test(getTextContent(t)));
  if (!foundTouchable) {
    throw new Error(`Button matching ${matcher} not found`);
  }
  return foundTouchable;
}

async function unmountCleanly(tree: ReactTestRenderer.ReactTestRenderer) {
  await ReactTestRenderer.act(async () => {
    tree.unmount();
    jest.runOnlyPendingTimers();
  });
}

describe('VideoFeedScreen Before vs. After Benchmark & Behavioral Suite', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    videoRenderCount = 0;
    mockWebViewInject.mockClear();
    mockFastImagePreload.mockClear();
    mockFastImageClearMemoryCache.mockClear();
    await ReactTestRenderer.act(async () => {
      feedActions.resetFeedStore(createMockVideos(120));
    });
    jest.restoreAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('Before vs. After: onViewableItemsChanged reference stability across re-renders', async () => {
    // BEFORE: original code passes an inline arrow function on every render.
    let beforeTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      beforeTree = ReactTestRenderer.create(<OriginalVideoFeedScreen />);
    });
    const beforeList1 = beforeTree.root.findByType(FlatList);
    const beforeHandler1 = beforeList1.props.onViewableItemsChanged;

    await ReactTestRenderer.act(async () => {
      findButtonByLabel(beforeTree.root, /^Like/i).props.onPress();
    });
    const beforeList2 = beforeTree.root.findByType(FlatList);
    const beforeHandler2 = beforeList2.props.onViewableItemsChanged;

    // Reference mutates on re-render -> React Native VirtualizedList throws Invariant Violation in production.
    expect(beforeHandler1).not.toBe(beforeHandler2);
    await unmountCleanly(beforeTree);

    // AFTER: refactored code stabilizes both onViewableItemsChanged and viewabilityConfig.
    let afterTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      afterTree = ReactTestRenderer.create(<RefactoredVideoFeedScreen />);
    });
    const afterList1 = afterTree.root.findByType(FlatList);
    const afterHandler1 = afterList1.props.onViewableItemsChanged;
    const afterConfig1 = afterList1.props.viewabilityConfig;

    await ReactTestRenderer.act(async () => {
      findButtonByLabel(afterTree.root, /^Like video/i).props.onPress();
      findButtonByLabel(afterTree.root, /^Follow creator/i).props.onPress();
      findButtonByLabel(afterTree.root, /^Open comments/i).props.onPress();
    });
    const afterList2 = afterTree.root.findByType(FlatList);
    expect(afterList2.props.onViewableItemsChanged).toBe(afterHandler1);
    expect(afterList2.props.viewabilityConfig).toBe(afterConfig1);

    await unmountCleanly(afterTree);
  });

  test('Before vs. After: Like, Follow, and Comment interactions cause ZERO <Video> re-renders after refactor', async () => {
    // 1. Measure BEFORE (baseline)
    let beforeTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      beforeTree = ReactTestRenderer.create(<OriginalVideoFeedScreen />);
    });
    const beforeFlatList = beforeTree.root.findByType(FlatList);
    await ReactTestRenderer.act(async () => {
      beforeFlatList.props.onViewableItemsChanged({
        viewableItems: [
          {
            item: beforeFlatList.props.data[0],
            index: 0,
            isViewable: true,
            key: 'video_0',
          },
          {
            item: beforeFlatList.props.data[1],
            index: 1,
            isViewable: true,
            key: 'video_1',
          },
        ],
        changed: [],
      });
    });

    videoRenderCount = 0;
    await ReactTestRenderer.act(async () => {
      findButtonByLabel(beforeTree.root, /^Like/i).props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findButtonByLabel(beforeTree.root, /^Follow/i).props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findButtonByLabel(beforeTree.root, /^Comments$/i).props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findButtonByLabel(beforeTree.root, /^Close$/i).props.onPress();
    });
    const beforeInteractionVideoRenders = videoRenderCount;

    await unmountCleanly(beforeTree);

    // 2. Measure AFTER (refactored)
    let afterTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      afterTree = ReactTestRenderer.create(<RefactoredVideoFeedScreen />);
    });

    // Reset counter once initial mount settles, then trigger identical interactions.
    videoRenderCount = 0;
    await ReactTestRenderer.act(async () => {
      findButtonByLabel(afterTree.root, /^Like video/i).props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findButtonByLabel(afterTree.root, /^Follow creator/i).props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findButtonByLabel(afterTree.root, /^Open comments/i).props.onPress();
    });
    expect(getTextContent(afterTree.root)).toContain('Comments for video_0');

    await ReactTestRenderer.act(async () => {
      findButtonByLabel(afterTree.root, /^Close comments/i).props.onPress();
    });
    const afterInteractionVideoRenders = videoRenderCount;

    console.info(
      `BENCHMARK_INTERACTION_VIDEO_RENDERS before=${beforeInteractionVideoRenders} after=${afterInteractionVideoRenders}`,
    );

    expect(beforeInteractionVideoRenders).toBeGreaterThan(0);
    expect(afterInteractionVideoRenders).toBe(0);
    expect(getTextContent(afterTree.root)).toContain('Unlike');
    expect(getTextContent(afterTree.root)).toContain('Following');

    await unmountCleanly(afterTree);
  });

  test('Bounded player window: at most 3 <Video> instances mounted and exactly 1 unpaused across scrolls', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<RefactoredVideoFeedScreen />);
    });

    const inspectWindow = (expectedActiveUri: string) => {
      const videos = tree.root.findAllByType(MockVideoComponent);
      expect(videos.length).toBeLessThanOrEqual(3);
      expect(videos.length).toBeGreaterThanOrEqual(2);
      const playing = videos.filter(v => v.props.paused === false);
      expect(playing).toHaveLength(1);
      expect(playing[0].props.source.uri).toBe(expectedActiveUri);
    };

    // At index 0: items 0 and 1 mounted, item 0 active
    inspectWindow(VERIFIED_SAMPLE_MEDIA[0].videoUrl);
    expect(mockFastImagePreload).toHaveBeenCalledTimes(1);
    expect(mockFastImagePreload.mock.calls[0][0]).toHaveLength(3);

    const flatList = tree.root.findByType(FlatList);
    for (const targetIndex of [1, 5, 8]) {
      await ReactTestRenderer.act(async () => {
        flatList.props.onViewableItemsChanged({
          viewableItems: [
            {
              item: `video_${targetIndex}`,
              key: `video_${targetIndex}`,
              index: targetIndex,
              isViewable: true,
            },
          ],
          changed: [],
        });
      });
      await ReactTestRenderer.act(async () => {
        flatList.props.onScroll?.({
          nativeEvent: {
            contentOffset: { x: 0, y: targetIndex * 800 },
            layoutMeasurement: { width: 400, height: 800 },
            contentSize: { width: 400, height: 120 * 800 },
          },
        });
      });

      const mountedVideos = tree.root.findAllByType(MockVideoComponent);
      expect(mountedVideos.length).toBeLessThanOrEqual(3);
      const activePlayers = mountedVideos.filter(v => v.props.paused === false);
      expect(activePlayers.length).toBeLessThanOrEqual(1);
    }

    await unmountCleanly(tree);
  });

  test('Android black-screen mitigation: thumbnail stays mounted until onReadyForDisplay fires', async () => {
    const originalOs = Platform.OS;
    Platform.OS = 'android';

    try {
      let tree!: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(<RefactoredVideoFeedScreen />);
      });

      const firstVideo = tree.root.findAllByType(MockVideoComponent)[0];
      expect(firstVideo.props.viewType).toBe(0); // ViewType.TEXTURE
      expect(firstVideo.props.hideShutterView).toBe(true);
      expect(firstVideo.props.shutterColor).toBe('transparent');
      const { bufferConfig } = firstVideo.props.source;
      expect(bufferConfig.maxBufferMs).toBeGreaterThanOrEqual(
        bufferConfig.minBufferMs,
      );
      expect(bufferConfig.minBufferMs).toBeGreaterThanOrEqual(
        bufferConfig.bufferForPlaybackAfterRebufferMs,
      );
      expect(bufferConfig.minBufferMs).toBeGreaterThanOrEqual(
        bufferConfig.bufferForPlaybackMs,
      );
      expect(firstVideo.props.poster).toEqual({
        source: { uri: VERIFIED_SAMPLE_MEDIA[0].thumbnailUrl },
        resizeMode: 'cover',
      });

      const thumbCountBeforeReady = tree.root
        .findAllByType(MockFastImageComponent)
        .filter(
          img =>
            img.props.source?.uri === VERIFIED_SAMPLE_MEDIA[0].thumbnailUrl &&
            img.props.transition === 'none',
        ).length;
      expect(thumbCountBeforeReady).toBe(1);

      await ReactTestRenderer.act(async () => {
        firstVideo.props.onReadyForDisplay();
      });

      const thumbCountAfterReady = tree.root
        .findAllByType(MockFastImageComponent)
        .filter(
          img =>
            img.props.source?.uri === VERIFIED_SAMPLE_MEDIA[0].thumbnailUrl,
        ).length;
      expect(thumbCountAfterReady).toBe(0);

      await unmountCleanly(tree);
    } finally {
      Platform.OS = originalOs;
    }
  });

  test('Focus/AppState pause and state persistence across unmount & return', async () => {
    let appStateListener: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, cb) => {
      appStateListener = cb as (state: string) => void;
      return {
        remove: jest.fn(),
      } as unknown as ReturnType<typeof AppState.addEventListener>;
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<RefactoredVideoFeedScreen isFocused />);
    });

    // Like, follow, and record playback progress on video_0
    await ReactTestRenderer.act(async () => {
      findButtonByLabel(tree.root, /^Like video/i).props.onPress();
      findButtonByLabel(tree.root, /^Follow creator/i).props.onPress();
    });

    const activeVideo = tree.root
      .findAllByType(MockVideoComponent)
      .find(v => v.props.paused === false)!;
    await ReactTestRenderer.act(async () => {
      activeVideo.props.onProgress({ currentTime: 12.5 });
    });

    // Move to index 2 and verify backgrounding pauses all mounted players
    const flatList = tree.root.findByType(FlatList);
    await ReactTestRenderer.act(async () => {
      flatList.props.onViewableItemsChanged({
        viewableItems: [
          { item: 'video_2', key: 'video_2', index: 2, isViewable: true },
        ],
        changed: [],
      });
    });

    await ReactTestRenderer.act(async () => {
      appStateListener?.('background');
    });
    const videosWhileBackgrounded = tree.root.findAllByType(MockVideoComponent);
    expect(videosWhileBackgrounded.every(v => v.props.paused === true)).toBe(
      true,
    );

    // Losing navigation focus also pauses playback
    await ReactTestRenderer.act(async () => {
      appStateListener?.('active');
      tree.update(<RefactoredVideoFeedScreen isFocused={false} />);
    });
    const videosWhileBlurred = tree.root.findAllByType(MockVideoComponent);
    expect(videosWhileBlurred.every(v => v.props.paused === true)).toBe(true);

    // Unmount and re-mount: saved index (2), likes/follows, and playback position are preserved
    await unmountCleanly(tree);

    let returnedTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      returnedTree = ReactTestRenderer.create(
        <RefactoredVideoFeedScreen isFocused />,
      );
    });
    const returnedFlatList = returnedTree.root.findByType(FlatList);
    expect(returnedFlatList.props.initialScrollIndex).toBe(2);
    expect(feedActions.getVideoSnapshot('video_0')?.liked).toBe(true);
    expect(feedActions.getVideoSnapshot('video_0')?.followed).toBe(true);
    expect(feedActions.getPlaybackProgress('video_0')).toBe(12.5);

    await unmountCleanly(returnedTree);
  });

  test('FlatList virtualization, deterministic getItemLayout, and stable keyExtractor', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<RefactoredVideoFeedScreen />);
    });

    const list = tree.root.findByType(FlatList);
    expect(list.props.windowSize).toBe(5);
    expect(list.props.initialNumToRender).toBe(2);
    expect(list.props.maxToRenderPerBatch).toBe(2);
    expect(list.props.removeClippedSubviews).toBe(false);
    expect(list.props.keyExtractor('video_7', 99)).toBe('video_7');

    const layout = list.props.getItemLayout(list.props.data, 3);
    expect(layout.index).toBe(3);
    expect(layout.length).toBeGreaterThan(0);
    expect(layout.offset).toBe(layout.length * 3);

    await unmountCleanly(tree);
  });

  test('buildVideoDetailHtml emits Part C optimizations, deduplicated origins, and escaped metadata', () => {
    const html = buildVideoDetailHtml({
      videoId: 'video_0',
      title: 'Clip <script> & "Quote"',
      videoUrl: 'https://media.w3.org/2010/05/sintel/trailer.mp4',
      webmUrl: 'https://media.w3.org/2010/05/sintel/trailer.webm',
      thumbnailUrl: 'https://media.w3.org/2010/05/sintel/poster.png',
      initialActive: true,
      initialSeekSeconds: 4.5,
    });

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('fetchpriority="high"');
    expect(html).toContain('preload="metadata"');
    expect(html).toContain('playsinline');
    expect(html).toContain('type="video/mp4"');
    expect(html).toContain('type="video/webm"');
    expect(html).toContain('window.__setFeedPlayback');
    expect(html).toContain(
      '<title>Clip &lt;script&gt; &amp; &quot;Quote&quot;</title>',
    );
    expect(html.match(/rel="preconnect"/g)).toHaveLength(1);
    expect(html.match(/rel="dns-prefetch"/g)).toHaveLength(1);
  });

  test('WebViewVideoFeedScreen preserves bounded ±1 window, hides poster on ready, and syncs playback', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<WebViewVideoFeedScreen isFocused />);
    });

    const webViews = tree.root.findAllByType(MockWebViewComponent);
    expect(webViews.length).toBeLessThanOrEqual(3);
    expect(webViews.length).toBeGreaterThanOrEqual(2);

    const firstWebView = webViews[0];
    expect(firstWebView.props.allowsInlineMediaPlayback).toBe(true);
    expect(firstWebView.props.mediaPlaybackRequiresUserAction).toBe(false);
    expect(firstWebView.props.scrollEnabled).toBe(false);
    expect(firstWebView.props.source.html).toContain(
      VERIFIED_SAMPLE_MEDIA[0].videoUrl,
    );

    const thumbCountBeforeReady = tree.root
      .findAllByType(MockFastImageComponent)
      .filter(
        img => img.props.source?.uri === VERIFIED_SAMPLE_MEDIA[0].thumbnailUrl,
      ).length;
    expect(thumbCountBeforeReady).toBe(1);

    await ReactTestRenderer.act(async () => {
      firstWebView.props.onMessage({
        nativeEvent: {
          data: JSON.stringify({ type: 'ready', videoId: 'video_0' }),
        },
      });
      firstWebView.props.onMessage({
        nativeEvent: {
          data: JSON.stringify({
            type: 'progress',
            videoId: 'video_0',
            currentTime: 9.25,
          }),
        },
      });
    });

    const thumbCountAfterReady = tree.root
      .findAllByType(MockFastImageComponent)
      .filter(
        img => img.props.source?.uri === VERIFIED_SAMPLE_MEDIA[0].thumbnailUrl,
      ).length;
    expect(thumbCountAfterReady).toBe(0);
    expect(feedActions.getPlaybackProgress('video_0')).toBe(9.25);

    await ReactTestRenderer.act(async () => {
      tree.update(<WebViewVideoFeedScreen isFocused={false} />);
    });
    expect(mockWebViewInject).toHaveBeenCalledWith(
      expect.stringContaining('window.__setFeedPlayback(false)'),
    );

    await unmountCleanly(tree);
  });

  test('Zustand store preserves normalized ids identity and Rozenite sanitizer bounds oversized snapshots', () => {
    expect(typeof useVideoFeedStore.getState).toBe('function');
    expect(typeof useVideoFeedStore.subscribe).toBe('function');

    const subscriber = jest.fn();
    const unsubscribe = useVideoFeedStore.subscribe(subscriber);
    const idsBefore = useVideoFeedStore.getState().ids;
    const initialLikes =
      useVideoFeedStore.getState().entities.video_0.likeCount;

    useVideoFeedStore.getState().toggleLike('video_0');
    const afterState = useVideoFeedStore.getState();

    expect(subscriber).toHaveBeenCalledTimes(1);
    expect(afterState.ids).toBe(idsBefore);
    expect(afterState.entities.video_0.liked).toBe(true);
    expect(afterState.entities.video_0.likeCount).toBe(initialLikes + 1);
    unsubscribe();

    const defaultSanitized = sanitizeRozeniteFeedState({
      ids: afterState.ids,
      entities: afterState.entities,
      activeIndex: 0,
    }) as { entities: Record<string, unknown> };
    expect(Object.keys(defaultSanitized.entities)).toHaveLength(120);

    const largeVideos = createMockVideos(300);
    const largeEntities: Record<string, unknown> = {};
    for (const item of largeVideos) {
      largeEntities[item.id] = item;
    }
    const trimmed = sanitizeRozeniteFeedState({
      ids: largeVideos.map(v => v.id),
      entities: largeEntities,
      activeIndex: 150,
    }) as { entities: Record<string, unknown> };
    expect(Object.keys(trimmed.entities)).toHaveLength(51);
    expect(trimmed.entities.video_125).toBeDefined();
    expect(trimmed.entities.video_150).toBeDefined();
    expect(trimmed.entities.video_175).toBeDefined();
    expect(trimmed.entities.video_0).toBeUndefined();
  });
});
