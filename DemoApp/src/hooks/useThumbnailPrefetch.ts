import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import FastImage, { type Source } from '@d11/react-native-fast-image';
import { feedActions } from '../store/videoFeedStore';

const DEFAULT_PREFETCH_AHEAD = 3;

/**
 * ASSUMPTION: Uses `@d11/react-native-fast-image` (`FastImage.preload`) backed by Android Glide
 * (and iOS SDWebImage) for prioritized cover warm-up without starving active video decoding.
 * On Android, `DemoAppGlideModule.java` enforces strict native cache ceilings (24 MiB RAM cache,
 * 24 MiB bitmap pool, 100 MiB disk cache, `PREFER_RGB_565`), and this hook also clears Glide/SDWebImage
 * RAM bitmaps immediately whenever the OS dispatches a `memoryWarning` event.
 */
export function useThumbnailPrefetch(
  videoIds: string[],
  activeIndex: number,
  aheadCount = DEFAULT_PREFETCH_AHEAD,
): void {
  const prefetchedUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const subscription = AppState.addEventListener('memoryWarning', () => {
      if (typeof FastImage.clearMemoryCache === 'function') {
        FastImage.clearMemoryCache().catch(() => {});
      }
    });

    return () => {
      subscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (typeof FastImage.preload !== 'function') {
      return;
    }

    const start = Math.max(0, activeIndex + 1);
    const end = Math.min(videoIds.length - 1, activeIndex + aheadCount);
    const batch: Source[] = [];

    for (let i = start; i <= end; i++) {
      const id = videoIds[i];
      const item = id ? feedActions.getVideoSnapshot(id) : undefined;
      const url = item?.thumbnailUrl;
      if (!url || prefetchedUrlsRef.current.has(url)) {
        continue;
      }

      prefetchedUrlsRef.current.add(url);
      batch.push({
        uri: url,
        priority: FastImage.priority.normal,
        cache: FastImage.cacheControl.immutable,
      });
    }

    if (batch.length > 0) {
      FastImage.preload(batch);
    }
  }, [videoIds, activeIndex, aheadCount]);
}
