/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

const mockInjectJavaScript = jest.fn();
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
  const MockWebView = ReactActual.forwardRef(
    (props: Record<string, unknown>, ref: React.Ref<unknown>) => {
      ReactActual.useImperativeHandle(ref, () => ({
        injectJavaScript: mockInjectJavaScript,
      }));
      return ReactActual.createElement(View, {
        ...props,
        testID: 'mock-webview',
      });
    },
  );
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

import App from '../App';

test('renders 4 modes, wires DevTools plugins, and navigates to CreatorDetail & back', async () => {
  jest.useFakeTimers();
  mockInjectJavaScript.mockClear();
  mockUseZustandAgentTools.mockClear();
  mockUsePerformanceMonitorDevTools.mockClear();

  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  expect(tree).toBeDefined();
  expect(mockUseZustandAgentTools).toHaveBeenCalled();
  expect(mockUsePerformanceMonitorDevTools).toHaveBeenCalled();

  const root = tree!.root;
  expect(
    root.findAllByProps({ testID: 'perf-telemetry-snapshot' }).length,
  ).toBeGreaterThan(0);

  // Default: Opt Native
  expect(root.findAllByProps({ testID: 'mock-video' }).length).toBeGreaterThan(
    0,
  );
  expect(root.findAllByProps({ testID: 'mock-webview' })).toHaveLength(0);

  // Navigate to CreatorDetail & back
  const detailBtn = root.find(
    n =>
      n.props?.testID === 'nav-push-detail-btn' &&
      typeof n.props?.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => {
    detailBtn.props.onPress();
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
  expect(root.findAllByProps({ testID: 'creator-detail-screen' })).toHaveLength(
    0,
  );

  // Switch to Orig Native
  const origNativeTab = root.find(
    n =>
      n.props?.testID === 'mode-tab-baseline-native' &&
      typeof n.props?.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => {
    origNativeTab.props.onPress();
  });
  expect(root.findAllByProps({ testID: 'mock-video' }).length).toBeGreaterThan(
    0,
  );
  expect(root.findAllByProps({ testID: 'mock-webview' })).toHaveLength(0);

  // Switch to Orig WebView
  const origWebTab = root.find(
    n =>
      n.props?.testID === 'mode-tab-baseline-webview' &&
      typeof n.props?.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => {
    origWebTab.props.onPress();
  });
  expect(
    root.findAllByProps({ testID: 'mock-webview' }).length,
  ).toBeGreaterThan(0);
  expect(root.findAllByProps({ testID: 'mock-video' })).toHaveLength(0);

  // Switch to Opt WebView
  const optWebTab = root.find(
    n =>
      n.props?.testID === 'mode-tab-optimized-webview' &&
      typeof n.props?.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => {
    optWebTab.props.onPress();
  });
  expect(
    root.findAllByProps({ testID: 'mock-webview' }).length,
  ).toBeGreaterThan(0);
  expect(root.findAllByProps({ testID: 'mock-video' })).toHaveLength(0);

  // Switch back to Opt Native
  const optNativeTab = root.find(
    n =>
      n.props?.testID === 'mode-tab-optimized-native' &&
      typeof n.props?.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => {
    optNativeTab.props.onPress();
  });
  expect(root.findAllByProps({ testID: 'mock-video' }).length).toBeGreaterThan(
    0,
  );
  expect(root.findAllByProps({ testID: 'mock-webview' })).toHaveLength(0);

  await ReactTestRenderer.act(async () => {
    tree?.unmount();
    jest.runOnlyPendingTimers();
  });
  jest.useRealTimers();
});
