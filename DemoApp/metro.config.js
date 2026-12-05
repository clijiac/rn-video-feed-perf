const { withRozenite } = require('@rozenite/metro');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {};

// ASSUMPTION: Rozenite DevTools plugins (Performance Monitor & Zustand Inspector) are opt-in via
// `WITH_ROZENITE=true` (`npm run startDebug`) so normal `npm start` and release bundles ship with
// zero DevTools panel overhead while remaining one flag away for profiling sessions.
module.exports = withRozenite(
  mergeConfig(getDefaultConfig(__dirname), config),
  {
    enabled: process.env.WITH_ROZENITE === 'true',
    include: [
      '@rozenite/performance-monitor-plugin',
      '@rozenite/zustand-plugin',
    ],
  },
);
