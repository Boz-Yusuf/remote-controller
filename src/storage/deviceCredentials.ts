import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { errorLabel } from '../utils/errorLabel';

/** TV'de izin verilince alınan bilgiler. Güvenli depolamada durur, loglanmaz. */
export type DeviceCredentials = {
  /** TV'nin sertifikasının parmak izi. Sonraki bağlantılarda yalnızca bu sertifika kabul edilir. */
  fingerprint: string;
  /** TV token vermediyse null. */
  token: string | null;
};

/** Kayıt bozuk veya olması gerekirken yok. */
class UnreadableCredentialsError extends Error {
  constructor(readonly code: 'ERR_CREDENTIALS_CORRUPT' | 'ERR_CREDENTIALS_MISSING') {
    super('Cihazın izin kaydı okunamadı');
  }
}

const RETRY_DELAY_MS = 300;

/**
 * Cihaza hiç izin alınmadıysa null döner. Kayıt iki denemede de okunamazsa reddedilir: null dönseydi
 * parmak izi sessizce unutulur, TV'nin yerine geçen başka bir cihaz da kabul edilirdi.
 */
export async function loadCredentials(deviceId: string): Promise<DeviceCredentials | null> {
  try {
    return await readCredentials(deviceId);
  } catch (cause) {
    console.warn('İzin kaydı okunamadı, bir kez daha deneniyor:', errorLabel(cause));
  }
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  return readCredentials(deviceId);
}

export async function storeCredentials(
  deviceId: string,
  credentials: DeviceCredentials,
): Promise<void> {
  await SecureStore.setItemAsync(storageKey(deviceId), JSON.stringify(credentials));
  await markStored(deviceId);
}

export async function deleteCredentials(deviceId: string): Promise<void> {
  await SecureStore.deleteItemAsync(storageKey(deviceId));
  await AsyncStorage.removeItem(markerKey(deviceId));
}

async function readCredentials(deviceId: string): Promise<DeviceCredentials | null> {
  const json = await SecureStore.getItemAsync(storageKey(deviceId));
  if (json === null) {
    // SecureStore çözemediği bazı kayıtları kendisi silip null döndürür.
    if ((await AsyncStorage.getItem(markerKey(deviceId))) === null) return null;
    throw new UnreadableCredentialsError('ERR_CREDENTIALS_MISSING');
  }

  const credentials = parseCredentials(json);
  if (!credentials) throw new UnreadableCredentialsError('ERR_CREDENTIALS_CORRUPT');

  // İşaretten önceki sürümlerde alınmış izinler de işaretlenir. Bağlantı bunu beklemez.
  void markStored(deviceId);
  return credentials;
}

/** Cihazın bir izin kaydı olduğunu normal depoya yazar. Token veya parmak izi içermez. Reddedilmez. */
async function markStored(deviceId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(markerKey(deviceId), '1');
  } catch (cause) {
    // İzin kaydının kendisi sağlam, yalnızca kaybolursa fark edilmez.
    console.warn('İzin işareti yazılamadı:', errorLabel(cause));
  }
}

function storageKey(deviceId: string): string {
  return `credentials.${safeId(deviceId)}`;
}

function markerKey(deviceId: string): string {
  return `hasCredentials.${safeId(deviceId)}`;
}

/** SecureStore anahtarında yalnızca harf, rakam, ".", "-" ve "_" olabilir. Kimlikte ":" bulunuyor. */
function safeId(deviceId: string): string {
  return deviceId.replace(
    /[^A-Za-z0-9.-]/g,
    (character) => `_${character.charCodeAt(0).toString(16)}_`,
  );
}

function parseCredentials(json: string): DeviceCredentials | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;

  const { fingerprint, token } = value as Record<string, unknown>;
  if (typeof fingerprint !== 'string' || !fingerprint) return null;
  if (token !== null && typeof token !== 'string') return null;
  return { fingerprint, token };
}
