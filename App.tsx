import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import type { ConnectionState } from './src/adapters/TvAdapter';
import { useTvConnection } from './src/adapters/useTvConnection';
import { AddDeviceScreen, type AddDeviceOptions } from './src/screens/AddDeviceScreen';
import { RemoteScreen } from './src/screens/RemoteScreen';
import { deleteCredentials } from './src/storage/deviceCredentials';
import { loadSavedDevice, storeSavedDevice, type SavedDevice } from './src/storage/savedDevice';
import { colors } from './src/theme';
import { errorLabel } from './src/utils/errorLabel';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [device, setDevice] = useState<SavedDevice | null>(null);
  const [editingDevice, setEditingDevice] = useState(false);
  const { state, enabledKeys, keyFailed, open, ensureOpen, retry, close, sendKey } =
    useTvConnection();

  // Kumanda açılınca kayıtlı cihaza bağlanılır. Sonraki kopmaları bağlantının kendisi yönetir.
  useEffect(() => {
    let active = true;
    loadSavedDevice()
      .then((saved) => {
        if (!active || !saved) return;
        setDevice(saved);
        void open(saved);
      })
      .catch((cause) => console.error('Kayıtlı cihaz okunamadı:', errorLabel(cause)))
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
    if (resetPermission) {
      // Kendiliğinden bağlanan eski bağlantı, izin silinirken TV'de ayrı bir pencere açmasın.
      close();
      await deleteCredentials(nextDevice.id);
    }

    const result = await open(nextDevice, { retry: false });
    if (result.status !== 'connected') return result;

    try {
      await storeSavedDevice(nextDevice);
    } catch (cause) {
      close();
      throw cause;
    }
    // Tek kayıt tutulduğu için eski cihaz silinmiş olur, izni de silinir.
    if (device && device.id !== nextDevice.id) {
      deleteCredentials(device.id).catch((cause) =>
        console.error('Eski cihazın izni silinemedi:', errorLabel(cause)),
      );
    }
    setDevice(nextDevice);
    setEditingDevice(false);
    return result;
  }

  /** Kullanıcı onayladıktan sonra çağrılır. */
  async function resetPermission(target: SavedDevice) {
    try {
      await deleteCredentials(target.id);
    } catch (cause) {
      console.error('Kayıtlı izin silinemedi:', errorLabel(cause));
      Alert.alert('Kayıtlı izin silinemedi', 'Uygulamayı kapatıp açtıktan sonra tekrar dene.');
      return;
    }
    await open(target);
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
        enabledKeys={enabledKeys}
        keyFailed={keyFailed}
        onKey={sendKey}
        onRetry={() => retry(device)}
        onResetPermission={() => void resetPermission(device)}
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
