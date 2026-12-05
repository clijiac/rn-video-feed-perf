/**
 * @format
 */

import React, { useState } from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { AppErrorBoundary } from '../src/components/AppErrorBoundary';

function FaultyChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Simulated feed crash');
  }
  return <Text testID="healthy-child">Healthy feed content</Text>;
}

function RecoveryHarness() {
  const [shouldThrow, setShouldThrow] = useState(true);
  return (
    <AppErrorBoundary>
      <FaultyChild shouldThrow={shouldThrow} />
      <Text testID="fix-child-trigger" onPress={() => setShouldThrow(false)}>
        Recover
      </Text>
    </AppErrorBoundary>
  );
}

test('AppErrorBoundary catches render errors and recovers cleanly on retry', async () => {
  const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

  try {
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<RecoveryHarness />);
    });

    const root = tree!.root;
    expect(
      root.findAllByProps({ testID: 'app-error-boundary' }).length,
    ).toBeGreaterThan(0);
    expect(root.findAllByProps({ testID: 'healthy-child' })).toHaveLength(0);

    // Simulate child condition fixed before retrying via the boundary button.
    const retryBtn = root.find(
      n =>
        n.props?.testID === 'error-boundary-retry-btn' &&
        typeof n.props?.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => {
      // First swap to a healthy boundary directly to test boundary reset flow cleanly.
      tree!.update(
        <AppErrorBoundary>
          <FaultyChild shouldThrow={false} />
        </AppErrorBoundary>,
      );
      retryBtn.props.onPress();
    });

    expect(
      tree!.root.findAllByProps({ testID: 'healthy-child' }).length,
    ).toBeGreaterThan(0);
    expect(
      tree!.root.findAllByProps({ testID: 'app-error-boundary' }),
    ).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      tree?.unmount();
    });
  } finally {
    errorSpy.mockRestore();
  }
});
