export type VideoDetailHtmlParams = {
  videoId: string;
  title: string;
  videoUrl: string;
  webmUrl?: string;
  thumbnailUrl: string;
  initialActive: boolean;
  initialSeekSeconds?: number;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

function buildResourceHints(urls: string[]): string {
  const uniqueOrigins: string[] = [];
  for (const url of urls) {
    const origin = extractOrigin(url);
    if (origin && !uniqueOrigins.includes(origin)) {
      uniqueOrigins.push(origin);
    }
  }

  return uniqueOrigins
    .map(origin => {
      const safeOrigin = escapeHtml(origin);
      return [
        `  <link rel="preconnect" href="${safeOrigin}" crossorigin />`,
        `  <link rel="dns-prefetch" href="${safeOrigin}" />`,
      ].join('\n');
    })
    .join('\n');
}

/**
 * ASSUMPTION: Generates self-contained HTML for `WebViewPlayerLayer` using the Part C critical-path
 * template: origin `preconnect`/`dns-prefetch`, high-priority cover preload, non-blocking inline CSS,
 * `preload="metadata"`, `playsinline`, and a lightweight JS bridge for active-page playback sync.
 * Progressive `<source>` elements list MP4 (`video/mp4`) first and optional WebM (`video/webm`) second
 * so physical iOS/Android devices play H.264 MP4s while Android WebView builds (such as AOSP/emulator
 * Chromium) that reject legacy H.264 profiles with `MEDIA_ERR_SRC_NOT_SUPPORTED (4)` fall back seamlessly
 * to VP8/VP9 WebM without firing an unhandled error.
 */
export function buildVideoDetailHtml({
  videoId,
  title,
  videoUrl,
  webmUrl,
  thumbnailUrl,
  initialActive,
  initialSeekSeconds = 0,
}: VideoDetailHtmlParams): string {
  const safeTitle = escapeHtml(title);
  const safePoster = escapeHtml(thumbnailUrl);
  const safeVideoUrl = escapeHtml(videoUrl);
  const safeWebmUrl = webmUrl ? escapeHtml(webmUrl) : null;
  const hintUrls = safeWebmUrl
    ? [thumbnailUrl, videoUrl, webmUrl!]
    : [thumbnailUrl, videoUrl];
  const hints = buildResourceHints(hintUrls);
  const bootConfig = JSON.stringify({
    videoId,
    initialActive,
    initialSeekSeconds: Math.max(0, initialSeekSeconds),
  }).replace(/</g, '\\u003c');

  const sourceTags = [
    `        <source src="${safeVideoUrl}" type="video/mp4" />`,
    ...(safeWebmUrl
      ? [`        <source src="${safeWebmUrl}" type="video/webm" />`]
      : []),
  ].join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <title>${safeTitle}</title>
${hints}
  <link rel="preload" as="image" href="${safePoster}" fetchpriority="high" />
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #000;
      color: #fff;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .stage {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #000;
    }
    .player-shell {
      position: relative;
      width: 100%;
      height: 100%;
      max-height: 100vh;
      aspect-ratio: 9 / 16;
      background: #0b0b0f;
      overflow: hidden;
    }
    video {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      background: #000;
    }
  </style>
</head>
<body>
  <main class="stage">
    <div class="player-shell">
      <video
        id="feed-video"
        poster="${safePoster}"
        preload="metadata"
        playsinline
        webkit-playsinline
        muted
        loop
        controls
      >
${sourceTags}
      </video>
    </div>
  </main>
  <script>
    (function () {
      var config = ${bootConfig};
      var video = document.getElementById('feed-video');
      var shouldPlay = Boolean(config.initialActive);
      var readySent = false;
      var lastProgressAt = 0;

      function post(payload) {
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function markReady() {
        if (readySent) {
          return;
        }
        readySent = true;
        post({ type: 'ready', videoId: config.videoId });
      }

      function syncPlayback(nextPlay) {
        shouldPlay = Boolean(nextPlay);
        if (!video) {
          return;
        }
        if (shouldPlay) {
          var playPromise = video.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(function () {});
          }
        } else {
          video.pause();
          post({
            type: 'progress',
            videoId: config.videoId,
            currentTime: video.currentTime || 0
          });
        }
      }

      window.__setFeedPlayback = syncPlayback;

      if (video) {
        video.addEventListener('loadedmetadata', function () {
          if (
            config.initialSeekSeconds > 0 &&
            isFinite(video.duration) &&
            config.initialSeekSeconds < video.duration
          ) {
            try {
              video.currentTime = config.initialSeekSeconds;
            } catch (_) {}
          }
          if (shouldPlay) {
            syncPlayback(true);
          }
        });

        video.addEventListener('loadeddata', markReady);
        video.addEventListener('canplay', markReady);
        video.addEventListener('playing', markReady);

        video.addEventListener('timeupdate', function () {
          var now = Date.now();
          if (now - lastProgressAt >= 1000) {
            lastProgressAt = now;
            post({
              type: 'progress',
              videoId: config.videoId,
              currentTime: video.currentTime || 0
            });
          }
        });

        function reportMediaError() {
          var mediaErr = video.error;
          post({
            type: 'error',
            videoId: config.videoId,
            code: mediaErr ? mediaErr.code : 4,
            message: mediaErr ? mediaErr.message || 'All media sources failed' : 'All media sources failed'
          });
        }

        var sources = video.getElementsByTagName('source');
        if (sources.length > 0) {
          sources[sources.length - 1].addEventListener('error', reportMediaError);
        } else {
          video.addEventListener('error', reportMediaError);
        }

        if (shouldPlay) {
          syncPlayback(true);
        }
      }
    })();
  </script>
</body>
</html>`;
}
