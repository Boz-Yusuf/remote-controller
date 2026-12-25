import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import type { ConnectionState, RemoteKey } from './src/adapters/TvAdapter';
import { RemoteScreen } from './src/screens/RemoteScreen';

// Bağlantı kodu yazılana kadar sabit. Diğer durumları görmek için status değerini değiştir.
const connectionState: ConnectionState = { status: 'connected' };

function handleKey(key: RemoteKey) {
  console.log('Tuş:', key);
}

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <RemoteScreen
        deviceName="Samsung Monitör"
        connectionState={connectionState}
        onKey={handleKey}
      />
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}
