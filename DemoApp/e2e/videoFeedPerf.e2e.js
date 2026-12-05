/* eslint-env jest */
/* global device, element, by, waitFor */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
process.env.FLASHLIGHT_BINARY_PATH = path.join(__dirname, 'bin');
const { expect: detoxExpect } = require('detox');
const {
  PerformanceMeasurer,
  writeReport: writeFlashlightJson,
} = require('@perf-profiler/e2e');
const {
  writeReport: writeFlashlightHtml,
} = require('@perf-profiler/web-reporter/dist/writeReport');
const {
  collectGfxInfo,
  collectMemInfo,
  resetGfxInfo,
  summarizeFlashlightResult,
  writeBenchmarkReports,
} = require('./metricsCollector');

const MODES = [
  { id: 'baseline-native', label: 'Orig Native (Part B)' },
  { id: 'optimized-native', label: 'Opt Native (Refactored)' },
  { id: 'baseline-webview', label: 'Orig WebView (Part B+C)' },
  { id: 'optimized-webview', label: 'Opt WebView (Part C)' },
];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function readInAppSnapshot() {
  try {
    const attrs = await element(
      by.id('perf-telemetry-snapshot'),
    ).getAttributes();
    if (attrs && typeof attrs.text === 'string' && attrs.text.trim()) {
      return JSON.parse(attrs.text);
    }
  } catch (error) {
    console.warn('Unable to parse perf-telemetry-snapshot:', error?.message);
  }
  return {
    mode: 'unknown',
    elapsedMs: 0,
    jsFps: 0,
    maxJsFrameMs: 0,
    jsJankyFrames: 0,
    feedRenders: 0,
    mediaRenders: 0,
    ttffCount: 0,
    ttffAvgMs: 0,
    ttffP95Ms: 0,
  };
}

describe('Paramount Video Feed — 4-Mode Detox + Flashlight Performance Benchmark', () => {
  const results = [];
  const flashlightJsonPaths = [];

  afterAll(() => {
    const outDir = path.join(__dirname, 'artifacts');
    const { mdPath, markdown } = writeBenchmarkReports(results, outDir);

    if (flashlightJsonPaths.length > 0) {
      try {
        const htmlPath = writeFlashlightHtml({
          jsonPaths: flashlightJsonPaths,
          outputDir: path.join(outDir, 'flashlight-html'),
          duration: null,
          skip: 0,
        });
        console.info(`FLASHLIGHT_HTML_REPORT_WRITTEN path=${htmlPath}`);
      } catch (error) {
        console.warn(
          'Flashlight HTML report generation failed:',
          error?.message,
        );
      }
    }

    console.info(`\nDETOX_BENCHMARK_REPORT_WRITTEN path=${mdPath}\n${markdown}`);
  });

  for (const modeInfo of MODES) {
    it(`profiles timeline, FPS, memory, and Flashlight for ${modeInfo.label}`, async () => {
      const adbId = device.id || process.env.DETOX_ADB_NAME || 'emulator-5554';
      process.env.ANDROID_SERIAL = adbId;

      await device.launchApp({
        newInstance: true,
        launchArgs: { detoxEnableSynchronization: 0 },
      });
      await device.disableSynchronization();
      await device.setURLBlacklist(['.*']);

      const tabId = `mode-tab-${modeInfo.id}`;
      await waitFor(element(by.id(tabId)))
        .toBeVisible()
        .withTimeout(20000);

      const switchStart = Date.now();
      await element(by.id(tabId)).tap();
      await waitFor(element(by.id('feed-list')))
        .toBeVisible()
        .withTimeout(15000);
      await waitFor(element(by.id('like-btn-video_0')))
        .toBeVisible()
        .withTimeout(15000);
      const modeSwitchToVisibleMs = Date.now() - switchStart;

      // Allow initial player/WebView mount and first frame warmup before baseline memory snapshot.
      await sleep(2500);
      if (modeInfo.id === 'optimized-native') {
        await detoxExpect(
          element(by.text('Video failed to load')),
        ).not.toBeVisible();
      } else if (modeInfo.id === 'optimized-webview') {
        await detoxExpect(
          element(by.text('Unable to load HTML video player')),
        ).not.toBeVisible();
      }
      const memBefore = collectMemInfo(adbId);
      resetGfxInfo(adbId);

      let flashlight = null;
      try {
        flashlight = new PerformanceMeasurer('com.demoapp', {
          recordOptions: { record: false },
        });
        await flashlight.start();
      } catch (error) {
        console.warn(
          `Flashlight start failed for ${modeInfo.id}:`,
          error?.message,
        );
        flashlight = null;
      }

      const scenarioStart = Date.now();

      const likeStart = Date.now();
      await element(by.id('like-btn-video_0')).tap();
      await sleep(300);
      const likeActionLatencyMs = Date.now() - likeStart;

      const followStart = Date.now();
      await element(by.id('follow-btn-video_0')).tap();
      await sleep(300);
      const followActionLatencyMs = Date.now() - followStart;

      const commentsStart = Date.now();
      await element(by.id('comments-btn-video_0')).tap();
      await waitFor(element(by.id('comments-close-btn')))
        .toBeVisible()
        .withTimeout(8000);
      await element(by.id('comments-close-btn')).tap();
      await sleep(300);
      const commentsRoundTripMs = Date.now() - commentsStart;

      let navRoundTripMs = 0;
      if (modeInfo.id === 'optimized-native') {
        const navStart = Date.now();
        await element(by.id('nav-push-detail-btn')).tap();
        await waitFor(element(by.id('nav-back-btn')))
          .toBeVisible()
          .withTimeout(8000);
        await element(by.id('nav-back-btn')).tap();
        await waitFor(element(by.id('feed-list')))
          .toBeVisible()
          .withTimeout(8000);
        await sleep(300);
        navRoundTripMs = Date.now() - navStart;
      }

      // Scroll 6 full-screen pages; keep swipe inside middle band so top HUD & bottom buttons stay untouched.
      const scrollStart = Date.now();
      for (let swipeIndex = 0; swipeIndex < 6; swipeIndex++) {
        await element(by.id('feed-list')).swipe('up', 'fast', 0.55, 0.5, 0.72);
        await sleep(1200);
      }
      const scrollBurstDurationMs = Date.now() - scrollStart;

      await sleep(1000);
      const totalScenarioMs = Date.now() - scenarioStart;

      let flashlightSummary = null;
      if (flashlight) {
        try {
          const iteration = await flashlight.stop();
          const jsonDir = path.join(__dirname, 'artifacts', 'flashlight');
          fs.mkdirSync(jsonDir, { recursive: true });
          const jsonPath = path.join(jsonDir, `${modeInfo.id}.json`);
          writeFlashlightJson([iteration], {
            filePath: jsonPath,
            title: modeInfo.label,
          });
          flashlightJsonPaths.push(jsonPath);
          flashlightSummary = summarizeFlashlightResult(iteration);
        } catch (error) {
          console.warn(
            `Flashlight stop failed for ${modeInfo.id}:`,
            error?.message,
          );
          try {
            flashlight.forceStop();
          } catch {}
        }
      }

      const gfx = collectGfxInfo(adbId);
      const memAfter = collectMemInfo(adbId);
      const inApp = await readInAppSnapshot();

      assert.ok(memAfter.totalPssMb > 0, 'Expected totalPssMb > 0');
      assert.ok(gfx.totalFrames > 0, 'Expected totalFrames > 0');
      assert.ok(inApp.feedRenders >= 1, 'Expected feedRenders >= 1');

      const modeReport = {
        mode: modeInfo.id,
        label: modeInfo.label,
        timeline: {
          modeSwitchToVisibleMs,
          likeActionLatencyMs,
          followActionLatencyMs,
          commentsRoundTripMs,
          navRoundTripMs,
          scrollBurstDurationMs,
          totalScenarioMs,
        },
        gfx,
        memBefore,
        memAfter,
        inApp,
        ...(flashlightSummary ? { flashlight: flashlightSummary } : {}),
      };
      results.push(modeReport);
      console.info(
        `DETOX_MODE_SUMMARY mode=${modeInfo.id} jsFps=${inApp.jsFps} renderFps=${gfx.effectiveRenderFps} jankyPct=${gfx.jankyPercent} p95Ms=${gfx.p95Ms} pssAfter=${memAfter.totalPssMb} feedRenders=${inApp.feedRenders} navMs=${navRoundTripMs} flashlightFps=${flashlightSummary?.avgFps ?? 'n/a'} flashlightCpu=${flashlightSummary?.avgCpuPercent ?? 'n/a'}`,
      );
    });
  }
});
