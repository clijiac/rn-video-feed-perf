/* eslint-env jest */
/* global device, element, by, waitFor */

const { expect: detoxExpect } = require('detox');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('Production Release APK Verification (android.att.release)', () => {
  it('renders ONLY the optimized feed with zero test/perf overlays and working Creator navigation', async () => {
    await device.launchApp({
      newInstance: true,
      launchArgs: { detoxEnableSynchronization: 0 },
    });
    await device.disableSynchronization();
    await device.setURLBlacklist(['.*']);

    // The root container is fully occluded by feed content; on iOS EarlGrey
    // counts fully-covered elements as not visible, so assert existence.
    await waitFor(element(by.id('release-feed-home')))
      .toExist()
      .withTimeout(20000);
    await waitFor(element(by.id('feed-list')))
      .toBeVisible()
      .withTimeout(15000);
    await waitFor(element(by.id('like-btn-video_0')))
      .toBeVisible()
      .withTimeout(15000);

    // Ensure all dev/benchmark controls and telemetry HUDs are absent in production Release.
    await detoxExpect(element(by.id('perf-telemetry-snapshot'))).not.toExist();
    await detoxExpect(element(by.id('mode-tab-baseline-native'))).not.toExist();
    await detoxExpect(
      element(by.id('mode-tab-optimized-native')),
    ).not.toExist();
    await detoxExpect(
      element(by.id('mode-tab-baseline-webview')),
    ).not.toExist();
    await detoxExpect(
      element(by.id('mode-tab-optimized-webview')),
    ).not.toExist();
    await detoxExpect(element(by.id('nav-push-detail-btn'))).not.toExist();

    await sleep(2500);
    await detoxExpect(
      element(by.text('Video failed to load')),
    ).not.toBeVisible();

    await element(by.id('like-btn-video_0')).tap();
    await sleep(250);
    await element(by.id('follow-btn-video_0')).tap();
    await sleep(250);

    await element(by.id('comments-btn-video_0')).tap();
    await waitFor(element(by.id('comments-close-btn')))
      .toBeVisible()
      .withTimeout(8000);
    await sleep(700); // let the fullScreen slide-in animation settle before tapping
    await element(by.id('comments-close-btn')).tap();
    await waitFor(element(by.id('comments-modal')))
      .not.toExist()
      .withTimeout(8000);
    await sleep(250);

    // Natural creator-row navigation to CreatorDetailScreen and back.
    await element(by.id('creator-row-video_0')).tap();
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
    await sleep(250);

    await element(by.id('feed-list')).swipe('up', 'fast', 0.55, 0.5, 0.72);
    await sleep(1000);
    await element(by.id('feed-list')).swipe('up', 'fast', 0.55, 0.5, 0.72);
    await sleep(1000);
  });
});
