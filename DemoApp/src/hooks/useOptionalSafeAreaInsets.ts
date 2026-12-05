import { useContext } from 'react';
import {
  SafeAreaInsetsContext,
  type EdgeInsets,
} from 'react-native-safe-area-context';

const ZERO_INSETS: EdgeInsets = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

/**
 * ASSUMPTION: Reading `SafeAreaInsetsContext` directly keeps modals (which mount in native portals
 * outside `SafeAreaView`) and overlays safe under iOS Dynamic Island / notch / home indicator,
 * while falling back cleanly to zero insets when components render standalone in unit tests
 * without a `<SafeAreaProvider>` wrapper.
 */
export function useOptionalSafeAreaInsets(): EdgeInsets {
  return useContext(SafeAreaInsetsContext) ?? ZERO_INSETS;
}
