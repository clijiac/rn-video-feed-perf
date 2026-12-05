/**
 * ASSUMPTION: Evaluating Release-mode (Hermes AOT, no dev-server overhead) before-vs-after metrics via
 * Detox/Flashlight requires mounting the 4 comparison modes and `PerfTelemetryOverlay` outside `__DEV__`,
 * while keeping normal Production Release builds clean. Separating `BenchmarkApp` behind the explicit
 * Gradle flag `-PdemoBenchmark=true` (`index.benchmark.js`) isolates benchmark harnesses cleanly.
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
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import CreatorDetailScreen from './src/screens/CreatorDetailScreen';
import DevBenchmarkHomeScreen from './src/screens/DevBenchmarkHomeScreen';
import type { RootStackParamList } from './src/types/video';
import { enableBenchmarkTelemetry } from './src/utils/perfTelemetry';

enableBenchmarkTelemetry();

const Stack = createNativeStackNavigator<RootStackParamList>();

function BenchmarkApp() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar barStyle="light-content" />
      <AppErrorBoundary>
        <NavigationContainer>
          <Stack.Navigator
            initialRouteName="FeedHome"
            screenOptions={{ headerShown: false }}
          >
            <Stack.Screen name="FeedHome" component={DevBenchmarkHomeScreen} />
            <Stack.Screen
              name="CreatorDetail"
              component={CreatorDetailScreen}
            />
          </Stack.Navigator>
        </NavigationContainer>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

export default BenchmarkApp;
