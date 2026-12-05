import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

type AppErrorBoundaryProps = {
  children: React.ReactNode;
};

type AppErrorBoundaryState = {
  hasError: boolean;
  errorMessage: string;
};

/**
 * ASSUMPTION: Uncaught render or native-bridge errors inside a video feed row or WebView layer
 * should show a recoverable fallback instead of crashing to a blank screen. Keeping this boundary
 * above `NavigationContainer` isolates route/feed crashes cleanly across both Production Release
 * and benchmark entrypoints.
 */
export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Unexpected rendering error';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.error('[AppErrorBoundary]', error, info.componentStack);
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <SafeAreaInsetsContext.Consumer>
        {insets => (
          <View
            testID="app-error-boundary"
            style={[
              styles.container,
              {
                paddingTop: (insets?.top ?? 0) + 24,
                paddingBottom: (insets?.bottom ?? 0) + 24,
                paddingLeft: (insets?.left ?? 0) + 24,
                paddingRight: (insets?.right ?? 0) + 24,
              },
            ]}
          >
            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.subtitle} numberOfLines={3}>
              {this.state.errorMessage}
            </Text>
            <Pressable
              testID="error-boundary-retry-btn"
              onPress={this.handleReset}
              accessibilityRole="button"
              accessibilityLabel="Reload Feed"
              style={styles.button}
            >
              <Text style={styles.buttonText}>Reload Feed</Text>
            </Pressable>
          </View>
        )}
      </SafeAreaInsetsContext.Consumer>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  title: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 13,
    textAlign: 'center',
  },
  button: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#2563eb',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
});
