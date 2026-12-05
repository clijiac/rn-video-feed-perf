import { create, type StateCreator } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { createMockVideos } from '../data/mockVideos';
import type { VideoItem, VideoMountState } from '../types/video';

export type VideoLikeSnapshot = {
  liked: boolean;
  likeCount: number;
};

/**
 * ASSUMPTION: Feed UI state lives in a normalized module-level Zustand store (`ids` + `entities`
 * lookup map + active playback cursors) rather than parent component `useState(videos)`:
 * 1. Keeping mutable state in Zustand preserves likes, follows, active page index, and playback
 *    timestamps when the feed unmounts and re-mounts within the same session ("everything reloads
 *    when returning"). Multi-session persistence can wrap this initializer inside Zustand's
 *    `persist()` middleware backed by MMKV/AsyncStorage, keeping `@rozenite/zustand-plugin`'s
 *    `rozenite(...)` outermost (`rozenite(persist(...), { name: 'VideoFeedStore' })`) so DevTools
 *    also observes hydration events.
 * 2. Every subscriber uses a primitive or `useShallow` selector (`ids`, `activeIndex`, per-index
 *    `VideoMountState`, per-id `useVideoLike` / `useVideoFollow`, `commentVideoId`) so tapping Like
 *    or Follow updates only that button and triggers zero `<FlatList>` or `<Video>` re-renders.
 * 3. `rozenite(...)` is enabled in `__DEV__` when `NODE_ENV !== 'test'` so development builds run
 *    with zero-boilerplate action timelines, state diffs, live editing, and time-travel in React
 *    Native DevTools (`npm run startDebug`), while release builds compile to a pass-through and
 *    Jest tests never open DevTools bridge timers/sockets.
 * 4. For large datasets (>200 items), `sanitizeRozeniteFeedState` caps the `entities` snapshot sent
 *    to DevTools to a window around `activeIndex`, staying well below Rozenite's 50k-value budget
 *    while preserving full inspection and live-editing for the default 120-item feed.
 */

const PRELOAD_WINDOW_RADIUS = 1;
const ROZENITE_MAX_ENTITY_SNAPSHOT_COUNT = 200;
const ROZENITE_ENTITY_WINDOW_RADIUS = 25;
const PROGRESS_PERSIST_EPSILON_SECONDS = 0.25;
const IS_ROZENITE_ENABLED =
  typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test';

type VideoFeedDataState = {
  ids: string[];
  entities: Record<string, VideoItem>;
  activeIndex: number;
  commentVideoId: string | null;
  progressById: Record<string, number>;
};

type VideoFeedStoreActions = {
  toggleLike: (id: string) => void;
  toggleFollow: (id: string) => void;
  setActiveIndex: (nextIndex: number) => void;
  savePlaybackProgress: (id: string, seconds: number) => void;
  openComments: (id: string) => void;
  closeComments: () => void;
  resetFeedStore: (videos?: VideoItem[]) => void;
  seedIfChanged: (videos: VideoItem[]) => void;
};

export type VideoFeedStore = VideoFeedDataState & VideoFeedStoreActions;

function buildInitialFeedData(videos: VideoItem[]): VideoFeedDataState {
  const ids: string[] = [];
  const entities: Record<string, VideoItem> = {};
  for (const item of videos) {
    ids.push(item.id);
    entities[item.id] = item;
  }
  return {
    ids,
    entities,
    activeIndex: 0,
    commentVideoId: null,
    progressById: {},
  };
}

function computeMountState(
  index: number,
  activeIndex: number,
): VideoMountState {
  if (index === activeIndex) {
    return 'active';
  }
  if (Math.abs(index - activeIndex) <= PRELOAD_WINDOW_RADIUS) {
    return 'preloaded';
  }
  return 'unmounted';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Keeps DevTools state payloads bounded if an injected feed exceeds 200 items, preventing
 * serialization spikes across the Rozenite DevTools bridge while keeping the default 120-item
 * feed completely inspectable and editable.
 */
export function sanitizeRozeniteFeedState(rawState: unknown): unknown {
  if (!isPlainRecord(rawState)) {
    return rawState;
  }
  const { ids, entities, activeIndex } = rawState;
  if (
    !Array.isArray(ids) ||
    !isPlainRecord(entities) ||
    ids.length <= ROZENITE_MAX_ENTITY_SNAPSHOT_COUNT
  ) {
    return rawState;
  }

  const center =
    typeof activeIndex === 'number' && Number.isFinite(activeIndex)
      ? Math.max(0, Math.min(ids.length - 1, Math.trunc(activeIndex)))
      : 0;
  const start = Math.max(0, center - ROZENITE_ENTITY_WINDOW_RADIUS);
  const end = Math.min(ids.length, center + ROZENITE_ENTITY_WINDOW_RADIUS + 1);
  const trimmedEntities: Record<string, unknown> = {};

  for (let i = start; i < end; i++) {
    const id = ids[i];
    if (typeof id === 'string' && id in entities) {
      trimmedEntities[id] = entities[id];
    }
  }

  return {
    ...rawState,
    entities: trimmedEntities,
  };
}

const createFeedStoreInitializer: StateCreator<VideoFeedStore> = (
  set,
  get,
) => ({
  ...buildInitialFeedData(createMockVideos()),

  toggleLike: (id: string) => {
    const current = get().entities[id];
    if (!current) {
      return;
    }
    const nextLiked = !current.liked;
    const nextCount = nextLiked
      ? current.likeCount + 1
      : Math.max(0, current.likeCount - 1);

    set(state => ({
      entities: {
        ...state.entities,
        [id]: {
          ...current,
          liked: nextLiked,
          likeCount: nextCount,
        },
      },
    }));
  },

  toggleFollow: (id: string) => {
    const current = get().entities[id];
    if (!current) {
      return;
    }
    set(state => ({
      entities: {
        ...state.entities,
        [id]: {
          ...current,
          followed: !current.followed,
        },
      },
    }));
  },

  setActiveIndex: (nextIndex: number) => {
    const { ids, activeIndex } = get();
    if (nextIndex < 0 || nextIndex >= ids.length || nextIndex === activeIndex) {
      return;
    }
    set({ activeIndex: nextIndex });
  },

  savePlaybackProgress: (id: string, seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) {
      return;
    }
    // ASSUMPTION: Deduplicating progress writes smaller than 0.25s avoids flooding Rozenite's
    // bounded transition history with redundant ticks while keeping accurate resume timestamps.
    const prev = get().progressById[id];
    if (
      prev !== undefined &&
      Math.abs(seconds - prev) < PROGRESS_PERSIST_EPSILON_SECONDS
    ) {
      return;
    }
    set(state => ({
      progressById: {
        ...state.progressById,
        [id]: seconds,
      },
    }));
  },

  openComments: (id: string) => {
    if (get().commentVideoId === id) {
      return;
    }
    set({ commentVideoId: id });
  },

  closeComments: () => {
    if (get().commentVideoId === null) {
      return;
    }
    set({ commentVideoId: null });
  },

  resetFeedStore: (videos: VideoItem[] = createMockVideos()) => {
    set(buildInitialFeedData(videos));
  },

  seedIfChanged: (videos: VideoItem[]) => {
    const { ids, resetFeedStore } = get();
    // Only reset if caller explicitly supplies a different dataset reference/length.
    if (videos.length === ids.length && videos[0]?.id === ids[0]) {
      return;
    }
    resetFeedStore(videos);
  },
});

type RozeniteZustandModule = typeof import('@rozenite/zustand-plugin');

const wrappedInitializer: StateCreator<VideoFeedStore> = IS_ROZENITE_ENABLED
  ? ((require('@rozenite/zustand-plugin') as RozeniteZustandModule).rozenite(
      createFeedStoreInitializer,
      {
        name: 'VideoFeedStore',
        enabled: true,
        maxAge: 100,
        trace: false,
        stateSanitizer: sanitizeRozeniteFeedState,
      },
    ) as unknown as StateCreator<VideoFeedStore>)
  : createFeedStoreInitializer;

export const useVideoFeedStore = create<VideoFeedStore>()(wrappedInitializer);

/**
 * Imperative facade delegating dynamically through `useVideoFeedStore.getState()` so Rozenite's
 * action wrapping, Fast Refresh replacements, and time-travel updates always invoke live store actions.
 */
export const feedActions = {
  toggleLike: (id: string): void => useVideoFeedStore.getState().toggleLike(id),
  toggleFollow: (id: string): void =>
    useVideoFeedStore.getState().toggleFollow(id),
  setActiveIndex: (nextIndex: number): void =>
    useVideoFeedStore.getState().setActiveIndex(nextIndex),
  savePlaybackProgress: (id: string, seconds: number): void =>
    useVideoFeedStore.getState().savePlaybackProgress(id, seconds),
  getPlaybackProgress: (id: string): number =>
    useVideoFeedStore.getState().progressById[id] ?? 0,
  getVideoSnapshot: (id: string): VideoItem | undefined =>
    useVideoFeedStore.getState().entities[id],
  getActiveIndexSnapshot: (): number =>
    useVideoFeedStore.getState().activeIndex,
  openComments: (id: string): void =>
    useVideoFeedStore.getState().openComments(id),
  closeComments: (): void => useVideoFeedStore.getState().closeComments(),
  resetFeedStore: (videos?: VideoItem[]): void =>
    useVideoFeedStore.getState().resetFeedStore(videos),
  seedIfChanged: (videos: VideoItem[]): void =>
    useVideoFeedStore.getState().seedIfChanged(videos),
};

export function useFeedIds(): string[] {
  return useVideoFeedStore(state => state.ids);
}

export function useActiveIndex(): number {
  return useVideoFeedStore(state => state.activeIndex);
}

export function useVideoMountState(index: number): VideoMountState {
  return useVideoFeedStore(state =>
    computeMountState(index, state.activeIndex),
  );
}

export function useVideoLike(id: string): VideoLikeSnapshot {
  return useVideoFeedStore(
    useShallow(state => {
      const item = state.entities[id];
      return {
        liked: item?.liked ?? false,
        likeCount: item?.likeCount ?? 0,
      };
    }),
  );
}

export function useVideoFollow(id: string): boolean {
  return useVideoFeedStore(state => state.entities[id]?.followed ?? false);
}

export function useCommentVideoId(): string | null {
  return useVideoFeedStore(state => state.commentVideoId);
}
