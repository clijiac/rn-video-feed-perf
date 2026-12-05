/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

const mockUseZustandAgentTools = jest.fn();
const mockUsePerformanceMonitorDevTools = jest.fn();

jest.mock('react-native-video', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockVideo = (props: Record<string, unknown>) =>
    ReactActual.createElement(View, { ...props, testID: 'mock-video' });
  return {
    __esModule: true,
    default: MockVideo,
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
  const MockWebView = (props: Record<string, unknown>) =>
    ReactActual.createElement(View, { ...props, testID: 'mock-webview' });
  return {
    __esModule: true,
    default: MockWebView,
    WebView: MockWebView,
  };
});

jest.mock('@d11/react-native-fast-image', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockFastImage = (props: Record<string, unknown>) =>
    ReactActual.createElement(View, { ...props, testID: 'mock-fast-image' });
  MockFastImage.priority = { low: 'low', normal: 'normal', high: 'high' };
  MockFastImage.cacheControl = {
    immutable: 'immutable',
    web: 'web',
    cacheOnly: 'cacheOnly',
  };
  MockFastImage.resizeMode = {
    contain: 'contain',
    cover: 'cover',
    stretch: 'stretch',
    center: 'center',
  };
  MockFastImage.transition = { fade: 'fade', none: 'none' };
  MockFastImage.preload = jest.fn();
  MockFastImage.clearMemoryCache = jest.fn(() => Promise.resolve());
  MockFastImage.clearDiskCache = jest.fn(() => Promise.resolve());
  return {
    __esModule: true,
    default: MockFastImage,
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

jest.mock('@rozenite/zustand-plugin', () => ({
  __esModule: true,
  rozenite: (initializer: unknown) => initializer,
  useZustandAgentTools: (...args: unknown[]) =>
    mockUseZustandAgentTools(...args),
}));

jest.mock('@rozenite/performance-monitor-plugin', () => ({
  __esModule: true,
  usePerformanceMonitorDevTools: (...args: unknown[]) =>
    mockUsePerformanceMonitorDevTools(...args),
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const insets = { top: 44, right: 0, bottom: 34, left: 0 };
  const frame = { x: 0, y: 0, width: 390, height: 844 };
  const SafeAreaInsetsContext = ReactActual.createContext(insets);
  const SafeAreaFrameContext = ReactActual.createContext(frame);
  return {
    __esModule: true,
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(ReactActual.Fragment, null, children),
    SafeAreaView: ({ children, ...rest }: Record<string, unknown>) =>
      ReactActual.createElement(View, rest, children),
    SafeAreaInsetsContext,
    SafeAreaFrameContext,
    useSafeAreaInsets: () => insets,
    useSafeAreaFrame: () => frame,
    initialWindowMetrics: { insets, frame },
  };
});

test('production Release mode (__DEV__=false) hides all test/perf UI and DevTools while preserving Creator navigation', async () => {
  const globalObj = globalThis as unknown as { __DEV__: boolean };
  const originalDev = globalObj.__DEV__;
  globalObj.__DEV__ = false;

  try {
    const perfTelemetry =
      require('../src/utils/perfTelemetry') as typeof import('../src/utils/perfTelemetry');
    const ReleaseApp = (require('../App') as typeof import('../App')).default;

    expect(perfTelemetry.isPerfTelemetryEnabled()).toBe(false);
    perfTelemetry.recordFeedRender();
    perfTelemetry.markVideoTransitionStart('video_0');
    expect(perfTelemetry.getPerfTelemetrySnapshot().feedRenders).toBe(0);

    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<ReleaseApp />);
    });

    const root = tree!.root;
    expect(
      root.findAllByProps({ testID: 'release-feed-home' }).length,
    ).toBeGreaterThan(0);
    expect(
      root.findAllByProps({ testID: 'mock-video' }).length,
    ).toBeGreaterThan(0);
    expect(root.findAllByProps({ testID: 'mock-webview' })).toHaveLength(0);

    expect(
      root.findAllByProps({ testID: 'perf-telemetry-snapshot' }),
    ).toHaveLength(0);
    expect(
      root.findAllByProps({ testID: 'mode-tab-baseline-native' }),
    ).toHaveLength(0);
    expect(
      root.findAllByProps({ testID: 'mode-tab-optimized-native' }),
    ).toHaveLength(0);
    expect(
      root.findAllByProps({ testID: 'mode-tab-baseline-webview' }),
    ).toHaveLength(0);
    expect(
      root.findAllByProps({ testID: 'mode-tab-optimized-webview' }),
    ).toHaveLength(0);
    expect(root.findAllByProps({ testID: 'nav-push-detail-btn' })).toHaveLength(
      0,
    );

    expect(mockUseZustandAgentTools).not.toHaveBeenCalled();
    expect(mockUsePerformanceMonitorDevTools).not.toHaveBeenCalled();

    const commentsBtn = root.find(
      n =>
        n.props?.testID === 'comments-btn-video_0' &&
        typeof n.props?.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => {
      commentsBtn.props.onPress();
    });
    const modalView = root.findByProps({ testID: 'comments-modal' });
    const modalStyle = StyleSheet.flatten(modalView.props.style);
    expect(modalStyle.paddingTop).toBeGreaterThanOrEqual(44);
    expect(modalStyle.paddingBottom).toBeGreaterThanOrEqual(34);

    const closeModalBtn = root.find(
      n =>
        n.props?.testID === 'comments-close-btn' &&
        typeof n.props?.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => {
      closeModalBtn.props.onPress();
    });
    expect(root.findAllByProps({ testID: 'comments-modal' })).toHaveLength(0);

    const creatorRow = root.find(
      n =>
        n.props?.testID === 'creator-row-video_0' &&
        typeof n.props?.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => {
      creatorRow.props.onPress();
    });
    expect(
      root.findAllByProps({ testID: 'creator-detail-screen' }).length,
    ).toBeGreaterThan(0);

    const backBtn = root.find(
      n =>
        n.props?.testID === 'nav-back-btn' &&
        typeof n.props?.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => {
      backBtn.props.onPress();
    });
    expect(
      root.findAllByProps({ testID: 'creator-detail-screen' }),
    ).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      tree?.unmount();
    });
  } finally {
    globalObj.__DEV__ = originalDev;
  }
});
