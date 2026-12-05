import { useContext, useEffect, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';

/**
 * ASSUMPTION: Subscribes to React Navigation's `focus`/`blur` events when mounted inside a
 * `NavigationContainer` so pushing `CreatorDetail` pauses the active player immediately without
 * unmounting the feed. When rendered standalone (e.g., isolated unit tests), falls back to `true`.
 */
export function useOptionalNavigationFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [isFocused, setIsFocused] = useState<boolean>(() =>
    navigation ? navigation.isFocused() : true,
  );

  useEffect(() => {
    if (!navigation) {
      setIsFocused(true);
      return undefined;
    }

    setIsFocused(navigation.isFocused());
    const unsubFocus = navigation.addListener('focus', () => {
      setIsFocused(true);
    });
    const unsubBlur = navigation.addListener('blur', () => {
      setIsFocused(false);
    });

    return () => {
      unsubFocus();
      unsubBlur();
    };
  }, [navigation]);

  return isFocused;
}
