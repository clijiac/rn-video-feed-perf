/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 */

import React from 'react';
import { StatusBar } from 'react-native';
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
// Direct file imports (not `./src/screens` barrel) ensure Metro dead-code eliminates
// DevBenchmarkHomeScreen, Baseline* screens, and WebView test harness in Release builds.
import CreatorDetailScreen from './src/screens/CreatorDetailScreen';
import FeedHomeScreen from './src/screens/FeedHomeScreen';
import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import type { RootStackParamList } from './src/types/video';

const Stack = createNativeStackNavigator<RootStackParamList>();

type HomeScreenType = React.ComponentType<
  NativeStackScreenProps<RootStackParamList, 'FeedHome'>
>;

/**
 * ASSUMPTION: The prompt references leaving and returning to the feed without specifying a navigation
 * library or destination screen. `App.tsx` introduces a `@react-navigation/native-stack` (`FeedHome` <->
 * `CreatorDetail`) so route focus/blur pause and state preservation work realistically on device. Direct file
 * imports (not `./src/screens` barrel) paired with `__DEV__` gating allow Metro to dead-code eliminate
 * `DevBenchmarkHomeScreen`, unoptimized `Baseline*` screens, `PerfTelemetryOverlay`, and Rozenite DevTools
 * plugins from standard Production Release bundles.
 */
const HomeScreenComponent: HomeScreenType = __DEV__
  ? (
      require('./src/screens/DevBenchmarkHomeScreen') as {
        default: HomeScreenType;
      }
    ).default
  : FeedHomeScreen;

const DevToolsBridge: React.ComponentType | null = __DEV__
  ? function DevToolsBridgeImpl() {
      const { usePerformanceMonitorDevTools } =
        require('@rozenite/performance-monitor-plugin') as typeof import('@rozenite/performance-monitor-plugin');
      const { useZustandAgentTools } =
        require('@rozenite/zustand-plugin') as typeof import('@rozenite/zustand-plugin');
      usePerformanceMonitorDevTools();
      useZustandAgentTools();
      return null;
    }
  : null;

function AppContent() {
  return (
    <>
      {DevToolsBridge ? <DevToolsBridge /> : null}
      <NavigationContainer>
        <Stack.Navigator
          initialRouteName="FeedHome"
          screenOptions={{ headerShown: false }}
        >
          <Stack.Screen name="FeedHome" component={HomeScreenComponent} />
          <Stack.Screen name="CreatorDetail" component={CreatorDetailScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </>
  );
}

function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar barStyle="light-content" />
      <AppErrorBoundary>
        <AppContent />
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

export default App;
