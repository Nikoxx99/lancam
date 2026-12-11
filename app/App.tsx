import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LanguageProvider } from './src/language';
import { StreamScreen } from './src/StreamScreen';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <LanguageProvider>
        <StreamScreen />
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
