# Video Feed Performance Investigation & Optimization

This repo contains my investigation, refactor, Hybrid WebView cleanup, and automated verification for the short-form mobile video feed task.

## Repo Layout & Quick Start

```text
paramount-video-feed/
├── README.md                              # Technical write-up (this document)
├── baseline/                              # Unmodified Part B & Part C originals for comparison
├── hybrid/video-detail.optimized.html     # Part C HTML optimization with inline notes
└── DemoApp/                               # React Native 0.88.1 + React 19.3 + TypeScript app
    ├── App.tsx / BenchmarkApp.tsx         # Production stack vs. opt-in 4-mode benchmark root
    ├── src/screens/                       # FeedHome, DevBenchmarkHome, VideoFeed, WebView, Baseline*, CreatorDetail
    ├── src/components/                    # Bounded ±1 players, FastImage handoff, ActionBar, lazy CommentsModal
    ├── src/store/ & src/hooks/            # Normalized Zustand store, focus/AppState pause, FastImage preloading
    ├── src/hybrid/ & src/utils/           # WebView HTML builder & gated telemetry (react-native-performance)
    ├── android/.../DemoAppGlideModule.java # Glide limits (24 MiB RAM/pool, 100 MiB disk, PREFER_RGB_565)
    ├── ios/Podfile                        # CocoaPods New Arch setup + Xcode 27 >=15.1 deployment clamp
    ├── e2e/                               # Detox specs (releaseProduction, iosDebug, iosReleaseBg, 4-mode benchmark)
    └── __tests__/                         # Jest + RNTL regression, release-gating, error-boundary & HTML suites
```

```bash
cd DemoApp
npm run typecheck
npm run lint
npm run format:check
npm test
# Production Release APK check (verifies zero test/perf UI on device/emulator):
npm run e2e:build:android && npm run e2e:test:android
# Optional 4-mode Release + BAM Flashlight benchmark (-PdemoBenchmark=true):
npm run e2e:build:android:benchmark && npm run e2e:test:android:benchmark
```

---

## Part A — Technical Comprehension

1. **Where I would investigate first**: I would look into five areas matching the user complaints: `FlatList` virtualization and off-screen memory retention (late-session lag), state ownership and re-render scope (pauses on taps), `<Video>` mounting vs. thumbnail handoff on Android (black transition flashes), navigation/background lifecycle and state persistence (feeling like the feed reloads), and slow-network request prioritization in both native and WebView pages.
2. **Why video feeds lag**: Usually it isn't one bug—it is parent-level state forcing full tree diffs, inline handlers/styles breaking `React.memo`, default `FlatList` windowing (`windowSize={21}`) without `getItemLayout` piling up views/bitmaps, too many mounted `<Video>` players competing for Android `MediaCodec` decoders, and unthrottled video buffering starving cover images.
3. **Why one small tap feels slow**: Because `videos`, `visibleVideoIds`, and `commentVisible` live in `VideoFeedScreen`, tapping Like clones the whole `videos` array via `.map(...)`. That re-renders the screen, allocates fresh inline closures/styles, reconciles every mounted row and `<Video>` wrapper, and even runs an unguarded `useEffect` logger—blocking the JS thread just to flip one label.
4. **What causes black screens between videos**: Unmounting `<Image>` the moment a cell becomes visible (`{isVisible ? <Video /> : <Image />}`) reveals a `#000` gap until the player allocates a decoder and paints frame zero. On Android, default `SurfaceView` punch-through holes can also flash black during rapid vertical paging (`TextureView` prevents this), and mounting too many players can starve hardware decoders.
5. **Why it feels like the page reloads on return**: Local `useState` dies if the screen unmounts, resetting likes, index, and playback timestamps back to start. Without disk caching, torn-down players re-buffer from scratch, and bloated off-screen memory increases the chance Android/iOS kills the app process in the background.
6. **What to measure first**: Always capture a baseline on a **Release (Hermes) build** before optimizing: JS/UI FPS and P95/P99 frame times (`@rozenite/performance-monitor-plugin`, `dumpsys gfxinfo`, Perfetto/Instruments), React render counts on single taps, Time to First Frame (`onReadyForDisplay` via `react-native-performance`), RAM/Graphics footprint at item #5 vs. #100, and WebView LCP/CLS/waterfalls under throttled 3G/4G.

---

## Part B — Source Code Investigation & Optimization

### Investigation

| User Complaint | Root Cause in `baseline/VideoFeedScreen.original.tsx` |
|---|---|
| *Laggy / choppy after scrolling* | Default `windowSize={21}` keeps ~10 screens off-screen in each direction with no `getItemLayout`, inline `renderItem`/styles, unstable `${id}-${index}` keys, and unbounded view/bitmap growth. |
| *Tapping Like / Follow / Comments pauses* | All feed items and modal flags live in parent `useState`; `videos.map(...)` re-renders the whole list and mounted `<Video>` layers, plus an unguarded `useEffect(() => console.log(...))` fires on every commit. |
| *Black screen flash on Android* | `{isVisible ? <Video /> : <Image />}` drops the cover immediately with no `poster` / `onReadyForDisplay` handoff, and Android defaults to `SurfaceView` without transparent shutter handling. |
| *Feels like everything reloads on return* | Progress, active index, and mutations vanish on unmount; there is no focus/`AppState` pause lifecycle, and high memory footprint risks OS background eviction. |
| *Slow loads on weak networks* | No upcoming thumbnail preloading, no bounded `±1` player pre-warming, untuned `bufferConfig`, and no error/retry state. |

**Key findings validated during implementation & device runs**:
- **Baseline crash bug**: Passing an inline `onViewableItemsChanged` arrow function throws `Invariant Violation: Changing onViewableItemsChanged on the fly is not supported` on the very first re-render (verified in `VideoFeedBenchmark.test.tsx`).
- **`AppState` cold-start quirk**: Checking `AppState.currentState === 'active'` strictly paused initial playback when native state reported `'unknown'` on cold mount; checking `!== 'background' && !== 'inactive'` fixed it cleanly.
- **Real player constraints caught on Android emulator**: Media3 ExoPlayer rejected `minBufferMs < bufferForPlaybackAfterRebufferMs` until tuned to `2500 / 2000`, and Android System WebView 133 needed progressive MP4 → WebM `<source>` fallback plus `baseUrl: 'https://localhost/'`.

### Prioritization

| Priority | Fix | Why this order |
|---|---|---|
| **P0** | Stabilize `onViewableItemsChanged`, decouple state into normalized Zustand selectors, cap mounted `<Video>` to `±1` (`<= 3`) + `FastImage` `onReadyForDisplay` handoff + `ViewType.TEXTURE`, and tune `FlatList` (`getItemLayout`, `windowSize={5}`) | Fixes an immediate production crash first, cuts interactive `<Video>` re-renders to zero, stops Android black flashes, and caps scarce hardware decoders. |
| **P1** | Replace static `Dimensions.get` with `onLayout`, preserve session state + focus/`AppState` auto-pause, wire Glide RAM caps + `FastImage.preload()`, add `bufferConfig`/retry, and isolate test/perf UI out of Release builds | Prevents snap drift, stops background playback/reloads, bounds image RAM, and keeps production bundles clean. |
| **P2** | Pure `id` `keyExtractor`, empty viewability guard, deterministic mock data, `authorAvatar`, lazy `CommentsModal`, accessibility labels | Hardens edge cases, completes UI chrome, and keeps tests deterministic. |

### Changes

- **Normalized Zustand Store (`DemoApp/src/store/videoFeedStore.ts`)**: Replaced parent `useState(videos)` with `ids`, `entities`, `activeIndex`, `commentVideoId`, and `progressById` plus `useShallow`/primitive selectors, keeping `ids` identity stable across Like/Follow/Comment taps. Wrapped cleanly with conditional `@rozenite/zustand-plugin` (`__DEV__ && NODE_ENV !== 'test'`, sanitized snapshots >200 items).
- **Bounded Player Window & Glide Caps (`VideoPlayerLayer.tsx`, `DemoAppGlideModule.java`, `useThumbnailPrefetch.ts`)**: Mounts `<Video>` only within `|index - activeIndex| <= 1` (max 3 total, 1 playing). Replaced RN `<Image>` with `@d11/react-native-fast-image` (`FastImage` cover stays visible until `onReadyForDisplay`), set `ViewType.TEXTURE` + `shutterColor="transparent"`, preloads next 3 posters via `FastImage.preload()`, clears RAM on `memoryWarning`, and caps Android Glide to **24 MiB RAM / 24 MiB bitmap pool / 100 MiB disk / `PREFER_RGB_565`**.
- **Screen Architecture, Navigation & Production Release Gating (`DemoApp/src/screens/`, `App.tsx`, `BenchmarkApp.tsx`, `perfTelemetry.ts`)**: Consolidated screens under `src/screens/` and wired React Navigation v7 (`FeedHome` ↔ `CreatorDetail`) with focus-based pause (`useOptionalNavigationFocused`). In standard Production Release (`__DEV__ === false`), `App.tsx` ships ONLY `FeedHomeScreen` → `VideoFeedScreen` (with `creator-row-${id}` profile navigation) while dead-code eliminating `DevBenchmarkHomeScreen`, baseline comparisons, `PerfTelemetryOverlay`, and Rozenite plugins—and turning `perfTelemetry.ts` (`react-native-performance` + `PerformanceObserver`) into a zero-overhead no-op. Opt-in 4-mode Release benchmarks run via `-PdemoBenchmark=true` (`index.benchmark.js`).
- **WebView HTML Parity & Real Media (`WebViewVideoFeedScreen.tsx`, `WebViewPlayerLayer.tsx`, `buildVideoDetailHtml.ts`, `mockVideos.ts`)**: Mirrors the native feed with `±1` `<WebView>` mounting, Part C HTML optimizations, an `injectJavaScript`/`postMessage` playback bridge, and 8 verified public HTTPS MP4/WebM/cover pairs cycled deterministically across 120 items.

### Verification

- **Static checks & Jest (Node with mocked native media/navigation views)**: `npm run typecheck` (0 errors), `npm run lint` (0 errors, 0 warnings), `npm run format:check` (clean), and `npx jest --verbose` (**5/5 suites, 16/16 tests passed**):
  - `BENCHMARK_INTERACTION_VIDEO_RENDERS before=8 after=0` (`VideoFeedBenchmark.test.tsx`), immutable `onViewableItemsChanged`, `<= 3` mounted `<Video>`/`<WebView>`, `onReadyForDisplay` cover retention, focus/`AppState` pause + `12.5s` progress restoration, Part C HTML checks (`HybridHtml.test.ts`), `AppRelease.test.tsx` (`__DEV__=false` hides all test/perf UI and DevTools), and `AppErrorBoundary.test.tsx` (render-crash recovery).
- **Production Release APK on Android 16 Emulator (`emulator-5554`, `android.att.release` via `e2e/releaseProduction.e2e.js`)**: **1/1 passed**. Confirmed `release-feed-home` and active playback work with `'Video failed to load'` hidden, **all test tabs / `nav-push-detail-btn` / `perf-telemetry-snapshot` absent (`not.toExist()`)**, and Like/Follow/Comments/`creator-row-video_0` navigation/swipes passing cleanly.
- **iOS Simulator on macOS (Xcode 27.2 / 27B52, `iPhone 18 Pro` / iOS 27.2)**: Built and verified on macOS (`RCT_NEW_ARCH_ENABLED=1` via CocoaPods `1.16.2`, 99 pods installed; all JS gates clean). `ios/Podfile` `post_install` clamps pod `IPHONEOS_DEPLOYMENT_TARGET >= 15.1` because `SDWebImage-SDWebImage`'s resource-bundle target still declared `9.0`, which Xcode 27.2 rejects:
  - **Debug (`ios.sim.debug`, `e2e/iosDebug.e2e.js` — 1/1 passed)**: Verified the 4-mode pill, `Detail`, and HUD fit cleanly below the Dynamic Island; `Opt Native` played without black flashes or `Video failed to load` (`JS 60fps`, `TTFF 2139ms`); `Feed` renders held constant (`2 -> 2`) across Like/Follow/Comments taps; `Detail` -> `creator-detail-screen` -> back preserved state cleanly; and `Opt Web` played inline inside the 9:16 frame (`JS 60fps`, `ttffAvgMs=1601ms`) across 4 swipes.
  - **Release (`ios.sim.release`, `e2e/releaseProduction.e2e.js` + `e2e/iosReleaseBg.e2e.js` — 1/1 each passed)**: Confirmed zero test tabs / `Detail` button / `perf-telemetry-snapshot` (`not.toExist()`), clean inline playback, working Like/Follow/Comments + `creator-row-video_0` navigation, and smooth background/foreground resume with no error boundary. In `e2e/releaseProduction.e2e.js`, `release-feed-home` checks `toExist()` (EarlGrey treats an occluded root wrapper as non-visible) alongside short transition-settle pauses around `fullScreen` modals and stack navigation.
  - **Scope not run on iOS**: Physical-device Xcode Instruments profiling and the optional `AppDelegate.swift` `SDImageCache` cap (no abnormal cover memory retention observed on simulator).
- **4-Mode Real Emulator Benchmark (Detox + `dumpsys` + BAM Flashlight, Release Hermes + Fabric on `emulator-5554`)**: Reproducible via `npm run e2e:build:android:benchmark && npm run e2e:test:android:benchmark` (full raw tables in [`perf-benchmark-report.md`](DemoApp/e2e/artifacts/perf-benchmark-report.md); interactive Flashlight HTML reports generate locally into gitignored `DemoApp/e2e/artifacts/flashlight-html/` on demand; Android 16 required rebuilding `BAMPerfProfiler-*` in `e2e/bin/` with NDK 28 `-Wl,--hash-style=both -Wl,-z,max-page-size=16384`):

| Mode | Render FPS (`gfxinfo`) | P50 / P95 (ms) | Feed Renders | Like / Follow / Comments (ms) | PSS Before -> After (MB) | Flashlight FPS / Avg CPU |
|---|---:|---:|---:|---:|---:|---|
| `Orig Native (Part B)` | 31.9 fps | 25 / 77 | 18 | 877 / 785 / 1191 | 147.8 -> 140.2 | 55.3 fps / 94.1% |
| `Opt Native (Refactored)` | **43.7 fps** | **18 / 42** | **8** | **770 / 733 / 1152** | 149.4 -> 187.3 | 55.3 fps / **82.5%** |
| `Orig WebView (Part B+C)` | 35.0 fps | 26 / 48 | 18 | 710 / 719 / 1124 | 179.5 -> 163.2 | 55.9 fps / 88.7% |
| `Opt WebView (Part C)` | 29.7 fps | 31 / 65 | **8** | 1459 / 723 / 1137 | 184.6 -> 211.7 | 51.6 fps / 136.1% |

*Takeaways & caveats*: On-device, `Opt Native` cut feed renders by **56%** (`18 -> 8`), lifted Render FPS by **+37%** (`31.9 -> 43.7 fps`), halved P95 frame times (`77 -> 42 ms`), lowered Flashlight CPU (`94.1% -> 82.5%`), and completed a `CreatorDetail` navigation round-trip in **1643 ms**. As expected on a virtualized emulator GPU, keeping `±1` players warm (`TextureView`, GPU Tex `57.2 MB`) plus Glide preloaded covers (`Bitmap 91.3 MB`) trades higher RAM/draw commands compared to `SurfaceView` without pre-mounting.

### Trade-offs

- **`FlatList` vs. `FlashList`**: For uniform full-screen pages with `getItemLayout`, `FlatList` + `±1` player capping avoids cell-recycling state bugs (`recyclingKey`); heterogeneous grids should move to `FlashList`.
- **`@d11/react-native-fast-image` + Glide vs. `expo-image`**: Gives strict Android RAM/bitmap-pool caps and `memoryWarning` eviction today; `expo-image` is worth considering later if blurhash/ThumbHash placeholders are needed.
- **Android `ViewType.TEXTURE` vs. `SurfaceView`**: Eliminates black shutter flashes at the cost of a GPU texture copy; DRM playback (`SURFACE_SECURE`) would require `SurfaceView` + a synchronized fade overlay.
- **Progressive MP4s vs. ABR + Disk Cache**: Next production step is HLS/DASH adaptive streaming with a local disk cache so weak networks don't stall or re-download loops. Note also: E2E/native builds were verified on Android on Windows; iOS Simulator Debug + Release builds and Detox e2e were verified on macOS (Xcode 27.2, iPhone 18 Pro / iOS 27.2), while physical-device Xcode Instruments runs remain unverified.

---

## Part C — Hybrid / WebView Resource Optimization

Implemented in [`hybrid/video-detail.optimized.html`](hybrid/video-detail.optimized.html) vs. [`baseline/video-detail.original.html`](baseline/video-detail.original.html):

1. **Is optimization needed?** Yes. The baseline omits `<!DOCTYPE html>` and `<meta name="viewport">` (causing ~980px desktop layout and zoom reflow), skips connection warm-up to media CDNs, gives no priority to the hero cover, lacks intrinsic dimensions (causing CLS), and uses bare `<video src>` without `poster`, `playsinline`, or `preload="metadata"`.
2. **What changed?** Added HTML5 doctype + mobile viewport, scoped `preconnect` (`crossorigin`) + `dns-prefetch` strictly to the 2 active origins (`cdn.example.com`, `media.example.com`), `<link rel="preload" as="image" ... fetchpriority="high">` plus `fetchpriority="high"`/`decoding="async"` on `<img>`, critical inline 9:16 CSS with `width="720" height="1280"` (0 CLS), and `<video poster="..." preload="metadata" playsinline controls>`.
3. **Why these choices?** `preload="metadata"` avoids greedy MP4 pre-buffering that starves the cover image on 3G (`preload="none"` is an easy switch for strict data-saver pages). Limiting hints to 2 origins avoids wasted sockets. On the native wrapper side, iOS `WKWebView` needs `allowsInlineMediaPlayback` enabled and Android `WebView` benefits from disk caching and shared WebView warmup.

---

## Performance Evaluation Plan

1. **Problems to measure**: Frame drops over 50+ vertical swipes and rapid taps; transition delay and black-screen flashes on mid/low-end Android; linear memory growth and background eviction; slow-3G thumbnail LCP, CLS, and pre-play byte contention in WebView.
2. **Metrics**: JS/UI FPS, Janky frames %, P50/P95/P99 frame times (ms); per-action React render counts; TTFF (`onReadyForDisplay`), black-frame duration, rebuffer count, peak mounted players; JS + Native/Graphics RAM at item #5 vs. #50 vs. #100; WebView LCP, CLS, DNS/TLS timing, and pre-play bytes.
3. **Tooling**: Jest + `VideoFeedBenchmark.test.tsx` as CI regression gate; `react-native-performance` + `@rozenite/performance-monitor-plugin` in dev/profile builds; Detox + BAM Flashlight (`@perf-profiler/e2e`), `dumpsys gfxinfo`/`meminfo`, Perfetto, and Android Studio Profiler on Release builds; Xcode Instruments on iOS; Chrome DevTools / Safari Web Inspector under Slow 3G for WebView.
4. **Before vs. After setup**: Cold-boot identical physical test devices running Release builds of the baseline and refactored code. Run the exact same scripted flow (50 swipes → 10 likes → 10 follows → 5 comment opens → 30s background → return) **5 times per build** and compare **P50 and P95/P99**.
5. **Success bar**: `0` unintended `<Video>` re-renders on taps, concurrent mounted players `<= 3`, P95 UI frame time `< 16.6 ms` with `>= 50%` lower jank %, `0 ms` transition black-flash with lower median TTFF, flat native RAM after ~5 items with preserved state on return, and WebView `CLS = 0` with faster cover LCP.

---

## Personal Engineering Reflection

**Chosen Optimization**: *Normalized Zustand Store (`useShallow` / primitive selectors) + Bounded `±1` Video Window with Persistent FastImage/Glide Handoff.*

1. **What problem did it solve?** It hit three linked user complaints at once: UI stalls on Like/Follow/Comments (`8 -> 0` `<Video>` re-renders), scroll choppiness and decoder exhaustion as feed depth grew, and Android transition black flashes / state resets on return.
2. **Why choose this solution?** The baseline wasn't slow because of helper utilities—it failed because one parent `useState` array coupled `FlatList`, heavy `<Video>` components, and modals together. Normalized external state + selector subscriptions shrink blast radius to O(1) while playing cleanly with DevTools, and a `±1` window + `onReadyForDisplay` cover handoff directly reflects mobile decoder and `FlatList` lifecycles.
3. **What alternatives were rejected?** `React.Context` (broadcasts every mutation to all consumers), `React.memo` alone over parent `videos.map(...)` (breaks whenever parent array/closures change and ignores decoders/persistence), mounting 1 or `>= 5` players (1 causes cold-start delay on every swipe; `>= 5` exhausts low-end Android hardware decoders), and jumping straight to `FlashList` before fixing state ownership and media mounting.
4. **What trade-offs does it bring?** Contributors have to respect normalized selector boundaries instead of tossing everything into local state; keeping `±1` players warm holds up to 2 paused decoders plus our 24 MiB Glide cache in memory; `TextureView` trades a small GPU copy for glitch-free transitions; and session-scoped Zustand needs MMKV `persist()` + multi-account reset hooks before cross-restart persistence ships.
