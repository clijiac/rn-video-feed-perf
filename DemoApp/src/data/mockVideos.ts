import type { VideoItem } from '../types/video';

export type SampleMediaEntry = {
  videoUrl: string;
  webmUrl: string;
  thumbnailUrl: string;
  authorName: string;
  titlePrefix: string;
};

/**
 * ASSUMPTION: The baseline points at placeholder `example.com` media and covers that cannot load
 * on device. To test real decoder, network, and Glide/WebView behavior cleanly without private CDNs,
 * we cycle 8 verified publicly accessible progressive MP4/WebM streams and cover/PNG avatar URLs.
 * Production feeds should serve adaptive HLS/DASH ABR manifests from a managed CDN.
 */
export const VERIFIED_SAMPLE_MEDIA: readonly SampleMediaEntry[] = [
  {
    videoUrl: 'https://media.w3.org/2010/05/sintel/trailer.mp4',
    webmUrl:
      'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm',
    thumbnailUrl: 'https://media.w3.org/2010/05/sintel/poster.png',
    authorName: 'Blender Sintel',
    titlePrefix: 'Sintel Trailer Clip',
  },
  {
    videoUrl: 'https://media.w3.org/2010/05/bunny/trailer.mp4',
    webmUrl:
      'https://test-videos.co.uk/vids/bigbuckbunny/webm/vp8/360/Big_Buck_Bunny_360_10s_1MB.webm',
    thumbnailUrl: 'https://media.w3.org/2010/05/bunny/poster.png',
    authorName: 'Big Buck Bunny',
    titlePrefix: 'Bunny Meadow Reel',
  },
  {
    videoUrl:
      'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
    webmUrl:
      'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1469474968028-56623f02e42e?w=720&h=1280&fit=crop&q=80',
    authorName: 'MDN Nature',
    titlePrefix: 'Blooming Flower Macro',
  },
  {
    videoUrl: 'https://vjs.zencdn.net/v/oceans.mp4',
    webmUrl: 'https://vjs.zencdn.net/v/oceans.webm',
    thumbnailUrl: 'https://vjs.zencdn.net/v/oceans.png',
    authorName: 'Deep Ocean Cam',
    titlePrefix: 'Oceans Blue Dive',
  },
  {
    videoUrl:
      'https://cdn.plyr.io/static/demo/View_From_A_Blue_Moon_Trailer-576p.mp4',
    webmUrl: 'https://vjs.zencdn.net/v/oceans.webm',
    thumbnailUrl:
      'https://cdn.plyr.io/static/demo/View_From_A_Blue_Moon_Trailer-HD.jpg',
    authorName: 'Ocean Film Lab',
    titlePrefix: 'View From A Blue Moon',
  },
  {
    videoUrl:
      'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4',
    webmUrl:
      'https://test-videos.co.uk/vids/bigbuckbunny/webm/vp8/360/Big_Buck_Bunny_360_10s_1MB.webm',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=720&h=1280&fit=crop&q=80',
    authorName: 'Forest Animation',
    titlePrefix: 'Forest Morning Short',
  },
  {
    videoUrl:
      'https://test-videos.co.uk/vids/jellyfish/mp4/h264/360/Jellyfish_360_10s_1MB.mp4',
    webmUrl:
      'https://test-videos.co.uk/vids/jellyfish/webm/vp8/360/Jellyfish_360_10s_1MB.webm',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=720&h=1280&fit=crop&q=80',
    authorName: 'Marine Studio',
    titlePrefix: 'Drifting Jellyfish',
  },
  {
    videoUrl:
      'https://test-videos.co.uk/vids/sintel/mp4/h264/360/Sintel_360_10s_1MB.mp4',
    webmUrl:
      'https://test-videos.co.uk/vids/bigbuckbunny/webm/vp9/360/Big_Buck_Bunny_360_10s_1MB.webm',
    thumbnailUrl:
      'https://images.unsplash.com/photo-1472214103451-9374bd1c798e?w=720&h=1280&fit=crop&q=80',
    authorName: 'Skyline Archive',
    titlePrefix: 'Sintel Short Cut',
  },
];

/**
 * ASSUMPTION: Replacing `Math.floor(Math.random() * 5000)` from the baseline with a
 * deterministic hash produces consistent initial counts across mounts, automated benchmarks,
 * and state-preservation checks while cycling verified playable HTTPS URLs across 120 rows.
 */
export function createMockVideos(count = 120): VideoItem[] {
  return Array.from({ length: count }, (_, index) => {
    const sample = VERIFIED_SAMPLE_MEDIA[index % VERIFIED_SAMPLE_MEDIA.length];
    return {
      id: `video_${index}`,
      authorName: `${sample.authorName} #${index}`,
      authorAvatar: `https://placehold.co/80x80/2563eb/ffffff/png?text=C${
        index % 10
      }`,
      videoUrl: sample.videoUrl,
      webmUrl: sample.webmUrl,
      thumbnailUrl: sample.thumbnailUrl,
      title: `${sample.titlePrefix} (${index})`,
      liked: false,
      likeCount: (index * 137 + 42) % 5000,
      followed: false,
    };
  });
}
