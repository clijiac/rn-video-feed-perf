import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useOptionalSafeAreaInsets } from '../hooks/useOptionalSafeAreaInsets';
import type { AppFeedMode } from '../types/video';
import {
  getPerfTelemetrySnapshot,
  isPerfTelemetryEnabled,
  startJsFpsSampler,
  stopJsFpsSampler,
  type PerfTelemetrySnapshot,
} from '../utils/perfTelemetry';

type PerfTelemetryOverlayProps = {
  mode: AppFeedMode;
  topOffset: number;
};

const POLL_INTERVAL_MS = 500;

/**
 * ASSUMPTION: In-app FPS/render HUD telemetry (`500ms` polling interval and hidden Detox JSON snapshot)
 * belongs strictly to Dev / `-PdemoBenchmark=true` builds. Keeping polling local to this memoized overlay
 * avoids re-rendering `VideoFeedScreen`, while `isPerfTelemetryEnabled()` ensures Production Release
 * renders `null` with zero active timers.
 */
function PerfTelemetryOverlayInner({
  mode,
  topOffset,
}: PerfTelemetryOverlayProps) {
  const insets = useOptionalSafeAreaInsets();
  const [snapshot, setSnapshot] = useState<PerfTelemetrySnapshot>(() =>
    getPerfTelemetrySnapshot(),
  );

  useEffect(() => {
    setSnapshot(getPerfTelemetrySnapshot());

    if (process.env.NODE_ENV === 'test') {
      return undefined;
    }

    startJsFpsSampler();
    const timer = setInterval(() => {
      setSnapshot(getPerfTelemetrySnapshot());
    }, POLL_INTERVAL_MS);

    return () => {
      clearInterval(timer);
      stopJsFpsSampler();
    };
  }, [mode]);

  return (
    <View
      pointerEvents="none"
      style={[
        styles.overlayContainer,
        {
          top: topOffset,
          left: insets.left + 8,
          right: insets.right + 8,
        },
      ]}
    >
      <View style={styles.pill}>
        <Text style={styles.summaryText}>
          {`JS ${snapshot.jsFps}fps · Max ${snapshot.maxJsFrameMs}ms · Feed ${snapshot.feedRenders} · Media ${snapshot.mediaRenders} · TTFF ${snapshot.ttffAvgMs}ms (${snapshot.ttffCount})`}
        </Text>
        <Text
          testID="perf-telemetry-snapshot"
          numberOfLines={1}
          style={styles.machineSnapshot}
        >
          {JSON.stringify(snapshot)}
        </Text>
      </View>
    </View>
  );
}

function PerfTelemetryOverlayImpl(props: PerfTelemetryOverlayProps) {
  if (!isPerfTelemetryEnabled()) {
    return null;
  }
  return <PerfTelemetryOverlayInner {...props} />;
}

export const PerfTelemetryOverlay = React.memo(PerfTelemetryOverlayImpl);

const styles = StyleSheet.create({
  overlayContainer: {
    position: 'absolute',
    left: 8,
    right: 8,
    alignItems: 'center',
    zIndex: 15,
  },
  pill: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  summaryText: {
    color: '#e2e8f0',
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  machineSnapshot: {
    color: 'rgba(226, 232, 240, 0.55)',
    fontSize: 7,
    lineHeight: 9,
    textAlign: 'center',
  },
});
