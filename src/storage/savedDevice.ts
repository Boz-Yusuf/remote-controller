import AsyncStorage from '@react-native-async-storage/async-storage';

export type SavedDevice = { id: string; name: string; brand: 'samsung'; ip: string };

const STORAGE_KEY = 'savedDevice';

export async function loadSavedDevice(): Promise<SavedDevice | null> {
  const json = await AsyncStorage.getItem(STORAGE_KEY);
  if (json === null) return null;

  const value: unknown = JSON.parse(json);
  if (!isSavedDevice(value)) throw new Error('Cihaz kaydı beklenen biçimde değil');
  return value;
}

export async function storeSavedDevice(device: SavedDevice): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(device));
}

function isSavedDevice(value: unknown): value is SavedDevice {
  if (typeof value !== 'object' || value === null) return false;
  const device = value as Record<string, unknown>;
  return (
    typeof device.id === 'string' &&
    typeof device.name === 'string' &&
    device.brand === 'samsung' &&
    typeof device.ip === 'string'
  );
}
