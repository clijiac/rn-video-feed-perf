import type { AppFeedMode } from '../types/video';

/**
 * ASSUMPTION: `DemoApp` wires `react-native-performance` (`performance.mark` / `measure` +
 * `PerformanceObserver`) together with `@rozenite/performance-monitor-plugin` (`usePerformanceMonitorDevTools`
 * in `App.tsx`) strictly in `__DEV__` or explicit opt-in benchmark builds (`enableBenchmarkTelemetry()`).
 * Standard Production Release builds (`__DEV__ === false`) treat all telemetry helpers as zero-overhead
 * no-ops and avoid loading `react-native-performance` or starting JS FPS sampling timers.
 */

type PerformanceModuleShape = typeof import('react-native-performance');

let benchmarkTelemetryEnabled = false;
let cachedPerfModule: PerformanceModuleShape | null | undefined;

export function setBenchmarkTelemetryEnabled(enabled: boolean): void {
  benchmarkTelemetryEnabled = enabled;
}

export function enableBenchmarkTelemetry(): void {
  benchmarkTelemetryEnabled = true;
}

export function isPerfTelemetryEnabled(): boolean {
  return (
    (typeof __DEV__ !== 'undefined' && __DEV__) || benchmarkTelemetryEnabled
  );
}

function getPerformanceModule(): PerformanceModuleShape | null {
  if (!isPerfTelemetryEnabled()) {
    return null;
  }
  if (cachedPerfModule !== undefined) {
    return cachedPerfModule;
  }
  try {
    cachedPerfModule =
      require('react-native-performance') as PerformanceModuleShape;
  } catch {
    cachedPerfModule = null;
  }
  return cachedPerfModule;
}

export type TimelineEntry = {
  atMs: number;
  event: string;
  detail?: string;
};

export type PerfTelemetrySnapshot = {
  mode: AppFeedMode;
  elapsedMs: number;
  jsFps: number;
  maxJsFrameMs: number;
  jsJankyFrames: number;
  feedRenders: number;
  mediaRenders: number;
  ttffCount: number;
  ttffAvgMs: number;
  ttffP95Ms: number;
};

const MAX_TTFF_SAMPLES = 100;
const MAX_TIMELINE_ENTRIES = 120;
const JS_JANK_THRESHOLD_MS = 20;

let currentMode: AppFeedMode = 'optimized-native';
let sessionStartMs = Date.now();
let feedRenders = 0;
let mediaRenders = 0;
let jsFrameCount = 0;
let jsJankyFrames = 0;
let jsFrameTotalMs = 0;
let maxJsFrameMs = 0;
let jsFps = 60;

const activeStartMarks = new Set<string>();
const startTimesMs = new Map<string, number>();
const observedMeasureNames = new Set<string>();
const ttffSamplesMs: number[] = [];
const timelineLog: TimelineEntry[] = [];

let rafHandle: number | null = null;
let lastFrameAtMs: number | null = null;
let observerInitialized = false;

function nowMs(): number {
  const perfNow = (globalThis as { performance?: { now?: () => number } })
    .performance?.now;
  if (typeof perfNow === 'function') {
    return perfNow.call((globalThis as { performance: object }).performance);
  }
  return Date.now();
}

function recordTtffSample(durationMs: number, measureName?: string): void {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return;
  }
  if (measureName && observedMeasureNames.has(measureName)) {
    return;
  }
  if (measureName) {
    observedMeasureNames.add(measureName);
    if (observedMeasureNames.size > MAX_TTFF_SAMPLES * 2) {
      observedMeasureNames.clear();
    }
  }
  if (ttffSamplesMs.length >= MAX_TTFF_SAMPLES) {
    ttffSamplesMs.shift();
  }
  ttffSamplesMs.push(Math.round(durationMs));
}

function ensurePerformanceObserver(): void {
  if (
    !isPerfTelemetryEnabled() ||
    observerInitialized ||
    process.env.NODE_ENV === 'test'
  ) {
    return;
  }
  const perfMod = getPerformanceModule();
  const PerfObserverCtor = perfMod?.PerformanceObserver;
  if (typeof PerfObserverCtor !== 'function') {
    return;
  }
  observerInitialized = true;
  try {
    const observer = new PerfObserverCtor(list => {
      const entries = list.getEntries();
      for (const entry of entries) {
        if (
          entry.entryType === 'measure' &&
          typeof entry.name === 'string' &&
          entry.name.startsWith('video_ttff:')
        ) {
          recordTtffSample(entry.duration, entry.name);
        }
      }
    });
    observer.observe({ type: 'measure', buffered: false });
  } catch {
    // No-op if native PerformanceObserver is unavailable.
  }
}

export function recordTimelineEvent(event: string, detail?: string): void {
  if (!isPerfTelemetryEnabled()) {
    return;
  }
  if (timelineLog.length >= MAX_TIMELINE_ENTRIES) {
    timelineLog.shift();
  }
  timelineLog.push({
    atMs: Math.max(0, Math.round(Date.now() - sessionStartMs)),
    event,
    ...(detail ? { detail } : {}),
  });
}

export function markInteraction(name: string, detail?: string): void {
  if (!isPerfTelemetryEnabled()) {
    return;
  }
  ensurePerformanceObserver();
  recordTimelineEvent(name, detail);
  try {
    getPerformanceModule()?.default?.mark(detail ? `${name}:${detail}` : name);
  } catch {
    // No-op when native performance bridge is unavailable.
  }
}

export function measureSpan(
  name: string,
  startMark: string,
  endMark: string,
): void {
  if (!isPerfTelemetryEnabled()) {
    return;
  }
  ensurePerformanceObserver();
  try {
    const perf = getPerformanceModule()?.default;
    perf?.mark(endMark);
    perf?.measure(name, startMark, endMark);
  } catch {
    // No-op when native performance bridge is unavailable.
  }
}

export function resetPerfTelemetry(mode: AppFeedMode): void {
  if (!isPerfTelemetryEnabled()) {
    return;
  }
  ensurePerformanceObserver();
  currentMode = mode;
  sessionStartMs = Date.now();
  feedRenders = 0;
  mediaRenders = 0;
  jsFrameCount = 0;
  jsJankyFrames = 0;
  jsFrameTotalMs = 0;
  maxJsFrameMs = 0;
  jsFps = 60;
  lastFrameAtMs = null;
  activeStartMarks.clear();
  startTimesMs.clear();
  observedMeasureNames.clear();
  ttffSamplesMs.length = 0;
  timelineLog.length = 0;
  markInteraction('feed_mode_switch', mode);
}

export function recordFeedRender(): void {
  if (!isPerfTelemetryEnabled()) {
    return;
  }
  feedRenders += 1;
}

export function recordMediaLayerRender(): void {
  if (!isPerfTelemetryEnabled()) {
    return;
  }
  mediaRenders += 1;
}

export function startJsFpsSampler(): void {
  if (
    !isPerfTelemetryEnabled() ||
    process.env.NODE_ENV === 'test' ||
    rafHandle !== null
  ) {
    return;
  }
  if (typeof requestAnimationFrame !== 'function') {
    return;
  }
  ensurePerformanceObserver();

  lastFrameAtMs = nowMs();
  const tick = () => {
    const current = nowMs();
    if (lastFrameAtMs !== null) {
      const deltaMs = current - lastFrameAtMs;
      if (deltaMs > 0 && deltaMs < 5000) {
        jsFrameCount += 1;
        jsFrameTotalMs += deltaMs;
        if (deltaMs > maxJsFrameMs) {
          maxJsFrameMs = Math.round(deltaMs * 10) / 10;
        }
        if (deltaMs > JS_JANK_THRESHOLD_MS) {
          jsJankyFrames += 1;
        }
        const avgDeltaMs = jsFrameTotalMs / jsFrameCount;
        jsFps = Math.min(60, Math.max(1, Math.round(1000 / avgDeltaMs)));
      }
    }
    lastFrameAtMs = current;
    rafHandle = requestAnimationFrame(tick);
  };

  rafHandle = requestAnimationFrame(tick);
}

export function stopJsFpsSampler(): void {
  if (rafHandle !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(rafHandle);
  }
  rafHandle = null;
  lastFrameAtMs = null;
}

export function markVideoTransitionStart(videoId: string): void {
  if (!isPerfTelemetryEnabled()) {
    return;
  }
  ensurePerformanceObserver();
  const startMark = `video_transition_start:${videoId}`;
  startTimesMs.set(videoId, nowMs());
  recordTimelineEvent('transition_start', videoId);
  try {
    activeStartMarks.add(videoId);
    getPerformanceModule()?.default?.mark(startMark);
  } catch {
    // No-op when native performance bridge is unavailable (e.g. Jest).
  }
}

export function markVideoFirstFrameReady(videoId: string): void {
  if (!isPerfTelemetryEnabled()) {
    return;
  }
  ensurePerformanceObserver();
  const startMark = `video_transition_start:${videoId}`;
  const readyMark = `video_first_frame_ready:${videoId}`;
  const measureName = `video_ttff:${videoId}`;
  const startedAt = startTimesMs.get(videoId);

  try {
    const perf = getPerformanceModule()?.default;
    perf?.mark(readyMark);
    if (activeStartMarks.has(videoId)) {
      perf?.measure(measureName, startMark, readyMark);
      activeStartMarks.delete(videoId);
    }
  } catch {
    // No-op when native performance bridge is unavailable.
  }

  if (typeof startedAt === 'number') {
    const durationMs = Math.max(0, Math.round(nowMs() - startedAt));
    recordTtffSample(durationMs, measureName);
    startTimesMs.delete(videoId);
    recordTimelineEvent('first_frame_ready', `${videoId}:${durationMs}ms`);
  } else {
    recordTimelineEvent('first_frame_ready', videoId);
  }
}

function computePercentile(values: number[], percentile: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1),
  );
  return sorted[index];
}

export function getPerfTelemetrySnapshot(): PerfTelemetrySnapshot {
  const ttffCount = ttffSamplesMs.length;
  const ttffAvgMs =
    ttffCount > 0
      ? Math.round(ttffSamplesMs.reduce((sum, val) => sum + val, 0) / ttffCount)
      : 0;
  const ttffP95Ms = computePercentile(ttffSamplesMs, 95);

  return {
    mode: currentMode,
    elapsedMs: Math.max(0, Date.now() - sessionStartMs),
    jsFps,
    maxJsFrameMs,
    jsJankyFrames,
    feedRenders,
    mediaRenders,
    ttffCount,
    ttffAvgMs,
    ttffP95Ms,
  };
}

export function getPerfTimeline(): readonly TimelineEntry[] {
  return timelineLog;
}
