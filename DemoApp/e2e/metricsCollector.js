const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function runAdb(adbId, args) {
  return execFileSync('adb', ['-s', adbId, ...args], {
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
}

function parseIntMatch(text, regex) {
  const match = text.match(regex);
  return match ? Number.parseInt(match[1], 10) : 0;
}

function parseFloatMatch(text, regex) {
  const match = text.match(regex);
  return match ? Number.parseFloat(match[1]) : 0;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function kbToMb(kb) {
  return round1(kb / 1024);
}

function resetGfxInfo(adbId, pkg = 'com.demoapp') {
  runAdb(adbId, ['shell', 'dumpsys', 'gfxinfo', pkg, 'reset']);
}

function collectGfxInfo(adbId, pkg = 'com.demoapp') {
  const raw = runAdb(adbId, ['shell', 'dumpsys', 'gfxinfo', pkg, 'framestats']);

  const totalFrames = parseIntMatch(raw, /Total frames rendered:\s*(\d+)/);
  const jankyMatch = raw.match(/Janky frames:\s*(\d+)\s*\(([\d.]+)%\)/);
  const jankyFrames = jankyMatch ? Number.parseInt(jankyMatch[1], 10) : 0;
  const jankyPercent = jankyMatch ? Number.parseFloat(jankyMatch[2]) : 0;

  const p50Ms = parseIntMatch(raw, /^50th percentile:\s*(\d+)ms/m);
  const p90Ms = parseIntMatch(raw, /^90th percentile:\s*(\d+)ms/m);
  const p95Ms = parseIntMatch(raw, /^95th percentile:\s*(\d+)ms/m);
  const p99Ms = parseIntMatch(raw, /^99th percentile:\s*(\d+)ms/m);

  const gpuP50Ms = parseIntMatch(raw, /^50th gpu percentile:\s*(\d+)ms/m);
  const gpuP90Ms = parseIntMatch(raw, /^90th gpu percentile:\s*(\d+)ms/m);
  const gpuP95Ms = parseIntMatch(raw, /^95th gpu percentile:\s*(\d+)ms/m);
  const gpuP99Ms = parseIntMatch(raw, /^99th gpu percentile:\s*(\d+)ms/m);

  const missedVsync = parseIntMatch(raw, /Number Missed Vsync:\s*(\d+)/);
  const slowUiThread = parseIntMatch(raw, /Number Slow UI thread:\s*(\d+)/);
  const slowBitmapUploads = parseIntMatch(
    raw,
    /Number Slow bitmap uploads:\s*(\d+)/,
  );
  const slowDrawCommands = parseIntMatch(
    raw,
    /Number Slow issue draw commands:\s*(\d+)/,
  );

  let gpuTextureMb = 0;
  const textureMatch = raw.match(
    /Image:\s*\r?\n\s*Texture:\s*([\d.]+)\s*(MB|KB|bytes)/i,
  );
  if (textureMatch) {
    const val = Number.parseFloat(textureMatch[1]);
    const unit = textureMatch[2].toUpperCase();
    if (unit === 'MB') {
      gpuTextureMb = round1(val);
    } else if (unit === 'KB') {
      gpuTextureMb = round1(val / 1024);
    } else {
      gpuTextureMb = round1(val / (1024 * 1024));
    }
  }

  let histTotalFrames = 0;
  let histTotalMs = 0;
  const histMatch = raw.match(/^HISTOGRAM:\s*(.+)$/m);
  if (histMatch) {
    const bucketRegex = /(\d+)ms=(\d+)/g;
    let bucket = bucketRegex.exec(histMatch[1]);
    while (bucket !== null) {
      const ms = Number.parseInt(bucket[1], 10);
      const count = Number.parseInt(bucket[2], 10);
      if (count > 0) {
        histTotalFrames += count;
        histTotalMs += ms * count;
      }
      bucket = bucketRegex.exec(histMatch[1]);
    }
  }

  const weightedAvgFrameMs =
    histTotalFrames > 0 ? round1(histTotalMs / histTotalFrames) : p50Ms || 16.7;
  const effectiveRenderFps = Math.min(
    60,
    round1(1000 / Math.max(16.67, weightedAvgFrameMs)),
  );

  return {
    totalFrames,
    jankyFrames,
    jankyPercent,
    weightedAvgFrameMs,
    effectiveRenderFps,
    p50Ms,
    p90Ms,
    p95Ms,
    p99Ms,
    gpuP50Ms,
    gpuP90Ms,
    gpuP95Ms,
    gpuP99Ms,
    missedVsync,
    slowUiThread,
    slowBitmapUploads,
    slowDrawCommands,
    gpuTextureMb,
  };
}

function collectMemInfo(adbId, pkg = 'com.demoapp') {
  const raw = runAdb(adbId, ['shell', 'dumpsys', 'meminfo', pkg]);

  const javaHeapKb = parseIntMatch(raw, /Java Heap:\s*(\d+)/);
  const nativeHeapKb = parseIntMatch(raw, /Native Heap:\s*(\d+)/);
  const graphicsKb = parseIntMatch(raw, /Graphics:\s*(\d+)/);
  const totalPssKb = parseIntMatch(raw, /TOTAL PSS:\s*(\d+)/);
  const totalRssKb = parseIntMatch(raw, /TOTAL RSS:\s*(\d+)/);
  const bitmapKb = parseIntMatch(
    raw,
    /Bitmap \(malloced\):\s*\d+\s+(\d+)/,
  );
  const viewsCount = parseIntMatch(raw, /\bViews:\s*(\d+)/);
  const webViewsCount = parseIntMatch(raw, /\bWebViews:\s*(\d+)/);

  return {
    totalPssMb: kbToMb(totalPssKb),
    totalRssMb: kbToMb(totalRssKb),
    nativeHeapMb: kbToMb(nativeHeapKb),
    javaHeapMb: kbToMb(javaHeapKb),
    graphicsMb: kbToMb(graphicsKb),
    bitmapMb: kbToMb(bitmapKb),
    viewsCount,
    webViewsCount,
    avgSampleAvailable: parseFloatMatch(raw, /TOTAL PSS:\s*(\d+)/) > 0,
  };
}

function summarizeFlashlightResult(iterationResult) {
  if (!iterationResult || !Array.isArray(iterationResult.measures)) {
    return null;
  }
  const measures = iterationResult.measures;
  if (measures.length === 0) {
    return {
      avgFps: 0,
      avgCpuPercent: 0,
      avgRamMb: 0,
      sampleCount: 0,
      durationMs: iterationResult.time || 0,
    };
  }

  let fpsSum = 0;
  let fpsCount = 0;
  let cpuSum = 0;
  let ramSum = 0;
  let ramCount = 0;

  for (const m of measures) {
    if (typeof m.fps === 'number' && Number.isFinite(m.fps)) {
      fpsSum += m.fps;
      fpsCount += 1;
    }
    if (m.cpu && m.cpu.perName) {
      for (const val of Object.values(m.cpu.perName)) {
        if (typeof val === 'number' && Number.isFinite(val)) {
          cpuSum += val;
        }
      }
    }
    if (typeof m.ram === 'number' && Number.isFinite(m.ram)) {
      ramSum += m.ram;
      ramCount += 1;
    }
  }

  return {
    avgFps: fpsCount > 0 ? round1(fpsSum / fpsCount) : 0,
    avgCpuPercent: round1(cpuSum / measures.length),
    avgRamMb: ramCount > 0 ? round1(ramSum / ramCount) : 0,
    sampleCount: measures.length,
    durationMs: Math.round(iterationResult.time || 0),
  };
}

function formatReportMarkdown(results) {
  const header = [
    '# Detox Android Emulator 4-Mode Performance Report',
    '',
    `Generated at: ${new Date().toISOString()}`,
    '',
    '## Timeline & Interaction Latency (ms)',
    '',
    '| Mode | Switch -> Visible | Like Tap | Follow Tap | Comments Open/Close | Scroll Burst (6 swipes) | Total Scenario |',
    '|---|---:|---:|---:|---:|---:|---:|',
  ];

  const timelineRows = results.map(
    r =>
      `| ${r.label} | ${r.timeline.modeSwitchToVisibleMs} | ${r.timeline.likeActionLatencyMs} | ${r.timeline.followActionLatencyMs} | ${r.timeline.commentsRoundTripMs} | ${r.timeline.scrollBurstDurationMs} | ${r.timeline.totalScenarioMs} |`,
  );

  const fpsSection = [
    '',
    '## FPS, Frame Percentiles & React Renders',
    '',
    '| Mode | JS FPS (Max Stall) | Render FPS | Total / Janky Frames | P50 / P90 / P95 / P99 (ms) | Slow UI / Draw | Feed / Media Renders | TTFF Avg / P95 (count) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...results.map(
      r =>
        `| ${r.label} | ${r.inApp.jsFps} fps (${r.inApp.maxJsFrameMs} ms) | ${r.gfx.effectiveRenderFps} fps | ${r.gfx.totalFrames} / ${r.gfx.jankyFrames} (${r.gfx.jankyPercent}%) | ${r.gfx.p50Ms} / ${r.gfx.p90Ms} / ${r.gfx.p95Ms} / ${r.gfx.p99Ms} | ${r.gfx.slowUiThread} / ${r.gfx.slowDrawCommands} | ${r.inApp.feedRenders} / ${r.inApp.mediaRenders} | ${r.inApp.ttffAvgMs} / ${r.inApp.ttffP95Ms} ms (${r.inApp.ttffCount}) |`,
    ),
  ];

  const memSection = [
    '',
    '## Memory Usage (`dumpsys meminfo`: Before -> After Scroll Burst)',
    '',
    '| Mode | Total PSS (MB) | Delta PSS (MB) | Native Heap (MB) | Java Heap (MB) | Bitmap (MB) | GPU Tex (MB) | Views (Before -> After) | WebViews (Before -> After) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...results.map(
      r =>
        `| ${r.label} | ${r.memBefore.totalPssMb} -> ${r.memAfter.totalPssMb} | ${round1(r.memAfter.totalPssMb - r.memBefore.totalPssMb)} | ${r.memBefore.nativeHeapMb} -> ${r.memAfter.nativeHeapMb} | ${r.memBefore.javaHeapMb} -> ${r.memAfter.javaHeapMb} | ${r.memBefore.bitmapMb} -> ${r.memAfter.bitmapMb} | ${r.gfx.gpuTextureMb} | ${r.memBefore.viewsCount} -> ${r.memAfter.viewsCount} | ${r.memBefore.webViewsCount} -> ${r.memAfter.webViewsCount} |`,
    ),
    '',
  ];

  const flashlightRows = results
    .filter(r => r.flashlight)
    .map(
      r =>
        `| ${r.label} | ${r.flashlight.avgFps} fps | ${r.flashlight.avgCpuPercent}% | ${r.flashlight.avgRamMb} MB | ${r.flashlight.sampleCount} | ${r.flashlight.durationMs} ms |`,
    );

  const flashlightSection =
    flashlightRows.length > 0
      ? [
          '## BAM Flashlight Profiler Summary (`@perf-profiler/e2e`)',
          '',
          '| Mode | Flashlight Avg FPS | Avg CPU | Avg RAM | Samples | Profiled Duration |',
          '|---|---:|---:|---:|---:|---:|',
          ...flashlightRows,
          '',
        ]
      : [];

  return [
    ...header,
    ...timelineRows,
    ...fpsSection,
    ...memSection,
    ...flashlightSection,
  ].join('\n');
}

function writeBenchmarkReports(results, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'perf-benchmark-report.json');
  const mdPath = path.join(outDir, 'perf-benchmark-report.md');
  const markdown = formatReportMarkdown(results);

  fs.writeFileSync(
    jsonPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2),
    'utf8',
  );
  fs.writeFileSync(mdPath, markdown, 'utf8');
  return { jsonPath, mdPath, markdown };
}

module.exports = {
  resetGfxInfo,
  collectGfxInfo,
  collectMemInfo,
  summarizeFlashlightResult,
  writeBenchmarkReports,
};
