import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { startAdapterTest } from './src/adapters/devAdapterTest';
import type { ConnectionState, RemoteKey } from './src/adapters/TvAdapter';
import { AddDeviceScreen } from './src/screens/AddDeviceScreen';
import { RemoteScreen } from './src/screens/RemoteScreen';
import { loadSavedDevice, storeSavedDevice, type SavedDevice } from './src/storage/savedDevice';
import { colors } from './src/theme';

// Bağlantı kodu yazılana kadar sabit.
const connectionState: ConnectionState = { status: 'disconnected' };

function handleKey(key: RemoteKey) {
  console.log('Tuş:', key);
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [device, setDevice] = useState<SavedDevice | null>(null);
  const [editingDevice, setEditingDevice] = useState(false);

  useEffect(() => {
    loadSavedDevice()
      .then(setDevice)
      .catch((cause) => console.error('Kayıtlı cihaz okunamadı:', cause))
      .finally(() => setLoading(false));
  }, []);

  // GEÇİCİ: adaptör denemesi, ekranlar gerçek akışa bağlanınca silinir.
  useEffect(() => {
    if (__DEV__ && device) return startAdapterTest(device);
  }, [device]);

  const closeAddDevice = useCallback(() => setEditingDevice(false), []);

  async function handleDeviceFound(nextDevice: SavedDevice) {
    await storeSavedDevice(nextDevice);
    setDevice(nextDevice);
    setEditingDevice(false);
  }

  function renderScreen() {
    if (loading) return null;

    if (!device || editingDevice) {
      return (
        <AddDeviceScreen
          initialIp={device?.ip}
          onDeviceFound={handleDeviceFound}
          onBack={device ? closeAddDevice : undefined}
        />
      );
    }

    return (
      <RemoteScreen
        deviceName={device.name}
        connectionState={connectionState}
        onKey={handleKey}
        onPressDevice={() => setEditingDevice(true)}
      />
    );
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <View style={styles.root}>{renderScreen()}</View>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
