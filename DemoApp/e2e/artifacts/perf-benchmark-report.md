# Detox Android Emulator 4-Mode Performance Report

Generated at: 2026-12-04T13:48:43.818Z

## Timeline & Interaction Latency (ms)

| Mode | Switch -> Visible | Like Tap | Follow Tap | Comments Open/Close | Scroll Burst (6 swipes) | Total Scenario |
|---|---:|---:|---:|---:|---:|---:|
| Orig Native (Part B) | 428 | 877 | 785 | 1191 | 9466 | 13320 |
| Opt Native (Refactored) | 423 | 770 | 733 | 1152 | 10214 | 15524 |
| Orig WebView (Part B+C) | 621 | 710 | 719 | 1124 | 12936 | 16492 |
| Opt WebView (Part C) | 645 | 1459 | 723 | 1137 | 12003 | 16323 |

## FPS, Frame Percentiles & React Renders

| Mode | JS FPS (Max Stall) | Render FPS | Total / Janky Frames | P50 / P90 / P95 / P99 (ms) | Slow UI / Draw | Feed / Media Renders | TTFF Avg / P95 (count) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Orig Native (Part B) | 55 fps (128.6 ms) | 31.9 fps | 285 / 79 (27.72%) | 25 / 53 / 77 / 121 | 43 / 63 | 18 / 24 | 902 / 1619 ms (3) |
| Opt Native (Refactored) | 57 fps (202.9 ms) | 43.7 fps | 400 / 164 (41%) | 18 / 34 / 42 / 101 | 30 / 140 | 8 / 33 | 1713 / 2592 ms (4) |
| Orig WebView (Part B+C) | 55 fps (370.3 ms) | 35 fps | 817 / 125 (15.3%) | 26 / 38 / 48 / 85 | 35 / 116 | 18 / 24 | 1221 / 2846 ms (5) |
| Opt WebView (Part C) | 51 fps (169 ms) | 29.7 fps | 736 / 225 (30.57%) | 31 / 53 / 65 / 117 | 85 / 203 | 8 / 33 | 1932 / 2888 ms (2) |

## Memory Usage (`dumpsys meminfo`: Before -> After Scroll Burst)

| Mode | Total PSS (MB) | Delta PSS (MB) | Native Heap (MB) | Java Heap (MB) | Bitmap (MB) | GPU Tex (MB) | Views (Before -> After) | WebViews (Before -> After) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Orig Native (Part B) | 147.8 -> 140.2 | -7.6 | 35.8 -> 39.4 | 14.1 -> 18.3 | 15.6 -> 23.3 | 5.3 | 196 -> 427 | 0 -> 0 |
| Opt Native (Refactored) | 149.4 -> 187.3 | 37.9 | 56.3 -> 87.7 | 28.2 -> 16.5 | 102.8 -> 91.3 | 57.2 | 179 -> 329 | 0 -> 0 |
| Orig WebView (Part B+C) | 179.5 -> 163.2 | -16.3 | 66.1 -> 50.7 | 27.8 -> 13.9 | 158.2 -> 29.9 | 6.3 | 242 -> 216 | 1 -> 1 |
| Opt WebView (Part C) | 184.6 -> 211.7 | 27.1 | 66.6 -> 99.8 | 29.7 -> 11.6 | 158.2 -> 108.8 | 52.8 | 176 -> 167 | 2 -> 3 |

## BAM Flashlight Profiler Summary (`@perf-profiler/e2e`)

| Mode | Flashlight Avg FPS | Avg CPU | Avg RAM | Samples | Profiled Duration |
|---|---:|---:|---:|---:|---:|
| Orig Native (Part B) | 55.3 fps | 94.1% | 1229.5 MB | 27 | 13208 ms |
| Opt Native (Refactored) | 55.3 fps | 82.5% | 1360.8 MB | 31 | 15443 ms |
| Orig WebView (Part B+C) | 55.9 fps | 88.7% | 1480.1 MB | 33 | 16414 ms |
| Opt WebView (Part C) | 51.6 fps | 136.1% | 1624.7 MB | 33 | 16221 ms |
