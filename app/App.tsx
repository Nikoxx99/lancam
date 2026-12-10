import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { StreamScreen } from './src/StreamScreen';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <StreamScreen />
    </SafeAreaProvider>
  );
}
