export type BaselineVideoHtmlParams = {
  title: string;
  videoUrl: string;
  thumbnailUrl: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * ASSUMPTION: Mirrors `baseline/video-detail.original.html` verbatim in structure so side-by-side
 * profiling captures the real unoptimized Part C baseline inside Android WebView:
 * - No `<!DOCTYPE html>` (quirks mode) and no `<meta name="viewport">`
 * - No `<link rel="preconnect">` or `<link rel="dns-prefetch">`
 * - No `<link rel="preload" as="image" fetchpriority="high">`
 * - No responsive CSS dimensions / `aspect-ratio` lock (unbounded image + video layout)
 * - No `poster`, no `preload="metadata"` (defaults to aggressive eager `auto` buffering), no `playsinline`
 * Adding `autoplay muted loop controls` lets the live Android WebView attempt playback/decoding
 * during automated scrolling so memory and frame-time costs match real unoptimized playback.
 */
export function buildBaselineVideoHtml({
  title,
  videoUrl,
  thumbnailUrl,
}: BaselineVideoHtmlParams): string {
  const safeTitle = escapeHtml(title);
  const safeCover = escapeHtml(thumbnailUrl);
  const safeVideo = escapeHtml(videoUrl);

  return `<html>
  <head>
    <title>${safeTitle}</title>
  </head>
  <body>
    <img src="${safeCover}" />
    <video src="${safeVideo}" autoplay muted loop controls></video>
  </body>
</html>`;
}
