import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

/**
 * ASSUMPTION: Native runtimes (Android cold start and Jest/RNTL harnesses) can initially report
 * `AppState.currentState` as `'unknown'` or unset before the first resume event. Treating any state
 * other than `'background'` / `'inactive'` as active at mount avoids stalling frame-one playback,
 * while subsequent `'change'` events still pause immediately on backgrounding or interruptions.
 */
export function useAppStateActive(): boolean {
  const [isActive, setIsActive] = useState<boolean>(
    () =>
      AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive',
  );

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        setIsActive(nextState === 'active');
      },
    );

    return () => {
      subscription?.remove?.();
    };
  }, []);

  return isActive;
}
