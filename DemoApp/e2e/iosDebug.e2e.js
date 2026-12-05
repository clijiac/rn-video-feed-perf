/* eslint-env jest */
/* global device, element, by, waitFor */

// iOS Debug (__DEV__ === true) simulator verification suite.
// Run with: npx detox test --configuration ios.sim.debug e2e/iosDebug.e2e.js

const assert = require('node:assert/strict');
const { expect: detoxExpect } = require('detox');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function readInAppSnapshot() {
  const attrs = await element(
    by.id('perf-telemetry-snapshot'),
  ).getAttributes();
  return JSON.parse(attrs.text);
}

describe('iOS Debug Mode Verification (ios.sim.debug)', () => {
  it('verifies dev controls, Opt Native playback + Feed stability, Detail nav, and Opt Web swipes', async () => {
    await device.launchApp({
      newInstance: true,
      launchArgs: { detoxEnableSynchronization: 0 },
    });
    await device.disableSynchronization();
    await device.setURLBlacklist(['.*']);

    // 1. Top dev controls & HUD present (4-mode pill, Detail button, PerfTelemetryOverlay).
    await waitFor(element(by.id('mode-tab-baseline-native')))
      .toBeVisible()
      .withTimeout(20000);
    await detoxExpect(
      element(by.id('mode-tab-optimized-native')),
    ).toBeVisible();
    await detoxExpect(
      element(by.id('mode-tab-baseline-webview')),
    ).toBeVisible();
    await detoxExpect(
      element(by.id('mode-tab-optimized-webview')),
    ).toBeVisible();
    await detoxExpect(element(by.id('nav-push-detail-btn'))).toBeVisible();
    await detoxExpect(element(by.id('perf-telemetry-snapshot'))).toExist();

    // 2. Opt Native (default): video 0 mounted without load errors.
    await waitFor(element(by.id('feed-list')))
      .toBeVisible()
      .withTimeout(15000);
    await waitFor(element(by.id('like-btn-video_0')))
      .toBeVisible()
      .withTimeout(15000);
    await sleep(3000);
    await detoxExpect(
      element(by.text('Video failed to load')),
    ).not.toBeVisible();

    // 3. Feed render count must stay constant across Like / Follow / Comments taps.
    const before = await readInAppSnapshot();
    await element(by.id('like-btn-video_0')).tap();
    await sleep(400);
    await element(by.id('follow-btn-video_0')).tap();
    await sleep(400);
    await element(by.id('comments-btn-video_0')).tap();
    await waitFor(element(by.id('comments-close-btn')))
      .toBeVisible()
      .withTimeout(8000);
    await sleep(700); // let the fullScreen slide-in animation settle before tapping
    await element(by.id('comments-close-btn')).tap();
    await waitFor(element(by.id('comments-modal')))
      .not.toExist()
      .withTimeout(8000);
    await sleep(400);
    const after = await readInAppSnapshot();
    console.info(
      `IOS_DEBUG_FEED_STABILITY before=${before.feedRenders} after=${after.feedRenders} jsFps=${after.jsFps}`,
    );
    assert.equal(
      after.feedRenders,
      before.feedRenders,
      'Feed render count changed during Like/Follow/Comments taps',
    );
    // Like/Follow optimistic state applied (accessibility labels reflect toggled state).
    await detoxExpect(element(by.label('Unfollow creator'))).toBeVisible();
    await detoxExpect(element(by.label('Unlike video'))).toBeVisible();

    // 4. Detail push -> pause -> back restores scroll index + like/follow state.
    await element(by.id('nav-push-detail-btn')).tap();
    await waitFor(element(by.id('creator-detail-screen')))
      .toBeVisible()
      .withTimeout(8000);
    await waitFor(element(by.id('nav-back-btn')))
      .toBeVisible()
      .withTimeout(8000);
    await sleep(600); // let the push transition settle before tapping Back
    await element(by.id('nav-back-btn')).tap();
    await waitFor(element(by.id('feed-list')))
      .toBeVisible()
      .withTimeout(8000);
    await sleep(500);
    await detoxExpect(element(by.label('Unfollow creator'))).toBeVisible();
    await detoxExpect(element(by.label('Unlike video'))).toBeVisible();
    await detoxExpect(
      element(by.text('Video failed to load')),
    ).not.toBeVisible();

    // 5. Opt Web: switch tab, inline WebView mounts, 4 vertical swipes keep HUD responsive.
    await element(by.id('mode-tab-optimized-webview')).tap();
    await waitFor(element(by.id('feed-list')))
      .toBeVisible()
      .withTimeout(15000);
    await sleep(3500);
    await detoxExpect(
      element(by.text('Unable to load HTML video player')),
    ).not.toBeVisible();
    for (let i = 0; i < 4; i++) {
      await element(by.id('feed-list')).swipe('up', 'fast', 0.55, 0.5, 0.72);
      await sleep(1100);
    }
    const webSnapshot = await readInAppSnapshot();
    console.info(`IOS_DEBUG_OPT_WEB_SNAPSHOT ${JSON.stringify(webSnapshot)}`);
    assert.equal(webSnapshot.mode, 'optimized-webview');
    assert.ok(webSnapshot.jsFps > 0, 'Expected jsFps > 0 after web swipes');
  });
});
