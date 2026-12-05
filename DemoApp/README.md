# DemoApp — Video Feed Investigation Prototype

React Native 0.88.1 (React 19.3, Fabric New Architecture, Hermes) implementation accompanying the investigation report in [`../README.md`](../README.md).

## Install & Verify (Windows / macOS / CI)

```bash
cd DemoApp
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
```

## Android Verification

```bash
# 1. Production Release APK (optimized feed only; zero test tabs or telemetry HUDs)
npm run e2e:build:android
npm run e2e:test:android

# 2. Opt-in 4-mode Release + BAM Flashlight benchmark (-PdemoBenchmark=true)
npm run e2e:build:android:benchmark
npm run e2e:test:android:benchmark
```

## macOS / iOS Setup & Verification

```bash
cd DemoApp
npm ci
bundle install
cd ios && RCT_NEW_ARCH_ENABLED=1 bundle exec pod install && cd ..

# Debug (4-mode comparison switcher + telemetry HUD + DevTools hooks):
npm run ios

# Production Release (optimized feed only, zero test/perf UI):
npx react-native run-ios --mode Release

# Automated Detox iOS Simulator suites (iPhone 18 Pro configured in .detoxrc.js):
npx detox build --configuration ios.sim.release
npx detox test --configuration ios.sim.release e2e/releaseProduction.e2e.js
npx detox test --configuration ios.sim.release e2e/iosReleaseBg.e2e.js
npx detox build --configuration ios.sim.debug
npx detox test --configuration ios.sim.debug e2e/iosDebug.e2e.js
```
