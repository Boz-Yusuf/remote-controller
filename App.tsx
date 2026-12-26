import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import type { ConnectionState } from './src/adapters/TvAdapter';
import { useTvConnection } from './src/adapters/useTvConnection';
import { AddDeviceScreen, type AddDeviceOptions } from './src/screens/AddDeviceScreen';
import { RemoteScreen } from './src/screens/RemoteScreen';
import { deleteCredentials } from './src/storage/deviceCredentials';
import { loadSavedDevice, storeSavedDevice, type SavedDevice } from './src/storage/savedDevice';
import { colors } from './src/theme';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [device, setDevice] = useState<SavedDevice | null>(null);
  const [editingDevice, setEditingDevice] = useState(false);
  const { state, supportedKeys, open, ensureOpen, close, sendKey } = useTvConnection();

  // Kumanda açılınca kayıtlı cihaza bir kez bağlanılır.
  useEffect(() => {
    let active = true;
    loadSavedDevice()
      .then((saved) => {
        if (!active || !saved) return;
        setDevice(saved);
        void open(saved);
      })
      .catch((cause) => console.error('Kayıtlı cihaz okunamadı:', cause))
      .finally(() => setLoading(false));
    return () => {
      active = false;
    };
  }, [open]);

  const closeAddDevice = useCallback(() => {
    setEditingDevice(false);
    // Başka bir cihaz denendiyse veya bağlantı kapatıldıysa kayıtlı cihaza dönülür.
    if (device) ensureOpen(device);
  }, [device, ensureOpen]);

  /** Bağlanır ve ancak TV izin verdiyse cihazı kaydedip kumandayı açar. */
  async function addDevice(
    nextDevice: SavedDevice,
    { resetPermission }: AddDeviceOptions,
  ): Promise<ConnectionState> {
    if (resetPermission) await deleteCredentials(nextDevice.id);

    const result = await open(nextDevice);
    if (result.status !== 'connected') return result;

    try {
      await storeSavedDevice(nextDevice);
    } catch (cause) {
      close();
      throw cause;
    }
    // Tek kayıt tutulduğu için eski cihaz silinmiş olur, izni de silinir.
    if (device && device.id !== nextDevice.id) {
      deleteCredentials(device.id).catch(() => console.error('Eski cihazın izni silinemedi'));
    }
    setDevice(nextDevice);
    setEditingDevice(false);
    return result;
  }

  function renderScreen() {
    if (loading) return null;

    if (!device || editingDevice) {
      return (
        <AddDeviceScreen
          initialIp={device?.ip}
          awaitingApproval={state.status === 'awaitingApproval'}
          onDeviceFound={addDevice}
          onBack={device ? closeAddDevice : undefined}
          onCancelApproval={close}
        />
      );
    }

    return (
      <RemoteScreen
        deviceName={device.name}
        connectionState={state}
        supportedKeys={supportedKeys}
        onKey={sendKey}
        onRetry={() => void open(device)}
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
