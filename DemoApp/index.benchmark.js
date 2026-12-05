/**
 * Opt-in Release benchmark entry point enabled by `-PdemoBenchmark=true`.
 *
 * @format
 */

import { AppRegistry } from 'react-native';
import BenchmarkApp from './BenchmarkApp';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => BenchmarkApp);
