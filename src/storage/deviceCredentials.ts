import * as SecureStore from 'expo-secure-store';

/** TV'de izin verilince alınan bilgiler. Güvenli depolamada durur, loglanmaz. */
export type DeviceCredentials = {
  /** TV'nin sertifikasının parmak izi. Sonraki bağlantılarda yalnızca bu sertifika kabul edilir. */
  fingerprint: string;
  /** TV token vermediyse null. */
  token: string | null;
};

/** Kayıt yoksa veya bozuksa null döner, yani TV'de yeniden izin istenir. */
export async function loadCredentials(deviceId: string): Promise<DeviceCredentials | null> {
  const json = await SecureStore.getItemAsync(storageKey(deviceId));
  if (json === null) return null;

  const credentials = parseCredentials(json);
  if (!credentials) console.warn('Cihazın izin kaydı bozuk, yeniden izin istenecek');
  return credentials;
}

export async function storeCredentials(
  deviceId: string,
  credentials: DeviceCredentials,
): Promise<void> {
  await SecureStore.setItemAsync(storageKey(deviceId), JSON.stringify(credentials));
}

export async function deleteCredentials(deviceId: string): Promise<void> {
  await SecureStore.deleteItemAsync(storageKey(deviceId));
}

/** SecureStore anahtarında yalnızca harf, rakam, ".", "-" ve "_" olabilir. Kimlikte ":" bulunuyor. */
function storageKey(deviceId: string): string {
  const safeId = deviceId.replace(
    /[^A-Za-z0-9.-]/g,
    (character) => `_${character.charCodeAt(0).toString(16)}_`,
  );
  return `credentials.${safeId}`;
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
