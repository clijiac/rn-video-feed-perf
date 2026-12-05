import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BaselineVideoFeedScreen from './BaselineVideoFeedScreen';
import BaselineWebViewFeedScreen from './BaselineWebViewFeedScreen';
import VideoFeedScreen from './VideoFeedScreen';
import WebViewVideoFeedScreen from './WebViewVideoFeedScreen';
import { PerfTelemetryOverlay } from '../components/PerfTelemetryOverlay';
import { feedActions } from '../store/videoFeedStore';
import type { AppFeedMode, RootStackParamList } from '../types/video';
import { markInteraction, resetPerfTelemetry } from '../utils/perfTelemetry';

const MODE_OPTIONS: ReadonlyArray<{ id: AppFeedMode; label: string }> = [
  { id: 'baseline-native', label: 'Orig Native' },
  { id: 'optimized-native', label: 'Opt Native' },
  { id: 'baseline-webview', label: 'Orig Web' },
  { id: 'optimized-webview', label: 'Opt Web' },
];

type DevBenchmarkHomeProps = NativeStackScreenProps<
  RootStackParamList,
  'FeedHome'
>;

/**
 * Dev / explicit benchmark host screen inside the React Navigation stack. Coordinates the 4 comparison
 * modes (`Orig Native`, `Opt Native`, `Orig Web`, `Opt Web`), live telemetry HUD overlay, and navigation
 * to `CreatorDetailScreen`. Excluded from standard production Release bundles.
 */
export default function DevBenchmarkHomeScreen({
  navigation,
}: DevBenchmarkHomeProps) {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<AppFeedMode>('optimized-native');

  const handleSelectMode = useCallback((nextMode: AppFeedMode) => {
    resetPerfTelemetry(nextMode);
    setMode(nextMode);
  }, []);

  const handlePushDetail = useCallback(() => {
    const activeIndex = feedActions.getActiveIndexSnapshot();
    const activeId = `video_${activeIndex}`;
    markInteraction('nav_push_detail', activeId);
    navigation.navigate('CreatorDetail', { videoId: activeId });
  }, [navigation]);

  let activeScreen: React.ReactElement;
  switch (mode) {
    case 'baseline-native':
      activeScreen = <BaselineVideoFeedScreen />;
      break;
    case 'baseline-webview':
      activeScreen = <BaselineWebViewFeedScreen />;
      break;
    case 'optimized-webview':
      activeScreen = <WebViewVideoFeedScreen />;
      break;
    case 'optimized-native':
    default:
      activeScreen = <VideoFeedScreen />;
      break;
  }

  return (
    <View style={styles.container}>
      {activeScreen}

      <View
        pointerEvents="box-none"
        style={[
          styles.switcherWrap,
          {
            top: insets.top + 8,
            left: insets.left + 6,
            right: insets.right + 6,
          },
        ]}
      >
        <View style={styles.topControlsRow} pointerEvents="box-none">
          <View style={styles.switcherPill} accessibilityRole="tablist">
            {MODE_OPTIONS.map(option => {
              const isSelected = mode === option.id;
              return (
                <Pressable
                  key={option.id}
                  testID={`mode-tab-${option.id}`}
                  onPress={() => handleSelectMode(option.id)}
                  accessibilityRole="tab"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: isSelected }}
                  style={[
                    styles.tabButton,
                    isSelected && styles.tabButtonActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.tabLabel,
                      isSelected && styles.tabLabelActive,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            testID="nav-push-detail-btn"
            onPress={handlePushDetail}
            accessibilityRole="button"
            accessibilityLabel="Creator Detail"
            style={styles.detailButton}
          >
            <Text style={styles.detailButtonLabel}>Detail</Text>
          </Pressable>
        </View>
      </View>

      <PerfTelemetryOverlay mode={mode} topOffset={insets.top + 52} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  switcherWrap: {
    position: 'absolute',
    left: 6,
    right: 6,
    alignItems: 'center',
    zIndex: 20,
  },
  topControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  switcherPill: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderRadius: 999,
    padding: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  tabButton: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
  },
  tabButtonActive: {
    backgroundColor: '#ffffff',
  },
  tabLabel: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: 10.5,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: '#0f172a',
  },
  detailButton: {
    backgroundColor: 'rgba(37, 99, 235, 0.86)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  detailButtonLabel: {
    color: '#ffffff',
    fontSize: 10.5,
    fontWeight: '700',
  },
});
