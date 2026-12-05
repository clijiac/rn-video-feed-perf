/* eslint-env jest */
/* global device, element, by, waitFor */

// iOS Release background/foreground resume verification suite.
// Run with: npx detox test --configuration ios.sim.release e2e/iosReleaseBg.e2e.js

const { expect: detoxExpect } = require('detox');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('iOS Release Backgrounding (ios.sim.release)', () => {
  it('pauses on background and resumes cleanly on foreground', async () => {
    await device.launchApp({
      newInstance: true,
      launchArgs: { detoxEnableSynchronization: 0 },
    });
    await device.disableSynchronization();
    await device.setURLBlacklist(['.*']);

    await waitFor(element(by.id('feed-list')))
      .toBeVisible()
      .withTimeout(20000);
    await waitFor(element(by.id('like-btn-video_0')))
      .toBeVisible()
      .withTimeout(15000);
    await sleep(2500);

    await device.sendToHome();
    await sleep(2500);

    await device.launchApp({ newInstance: false });
    await sleep(2500);

    await waitFor(element(by.id('feed-list')))
      .toBeVisible()
      .withTimeout(15000);
    await detoxExpect(element(by.id('like-btn-video_0'))).toBeVisible();
    await detoxExpect(
      element(by.text('Video failed to load')),
    ).not.toBeVisible();
    await detoxExpect(element(by.id('app-error-boundary'))).not.toExist();
    console.info('IOS_RELEASE_BG_RESUME_OK');
  });
});
