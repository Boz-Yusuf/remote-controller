import { registerDevMenuItems } from 'expo-dev-menu';

import { loadCredentials, storeCredentials } from '../storage/deviceCredentials';
import type { SavedDevice } from '../storage/savedDevice';
import { createAdapter } from './createAdapter';
import type { RemoteKey } from './TvAdapter';

// GEÇİCİ: adaptörü gerçek monitörde denemek için. Ekranlar gerçek akışa bağlanınca silinir.

const TAG = '[adaptör denemesi]';

/** Kayıtlı cihaza bağlanır ve geliştirici menüsüne deneme komutlarını ekler. */
export function startAdapterTest(device: SavedDevice): () => void {
  const adapter = createAdapter(device);
  let startedAt = Date.now();

  const unsubscribe = adapter.onStateChange((state) => {
    const reason = state.status === 'error' ? state.reason : '';
    console.log(TAG, `+${((Date.now() - startedAt) / 1000).toFixed(1)} sn`, state.status, reason);
  });

  function connect() {
    startedAt = Date.now();
    void adapter.connect();
  }

  function press(key: RemoteKey) {
    adapter.sendKey(key).then(
      () => console.log(TAG, 'tuş gönderildi:', key),
      (cause: Error) => console.warn(TAG, 'tuş gönderilemedi:', key, cause.message),
    );
  }

  /** Kayıtlı token'ı değiştirir, sonra yeniden bağlanır. */
  async function reconnectWithToken(token: string | null) {
    adapter.disconnect();
    const saved = await loadCredentials(device.id);
    if (saved) await storeCredentials(device.id, { ...saved, token });
    else console.warn(TAG, 'kayıtlı izin yok');
    connect();
  }

  const items: [string, () => void][] = [
    ['TV: bağlan', connect],
    ['TV: bağlantıyı kes', () => adapter.disconnect()],
    ['TV: sesi aç', () => press('volumeUp')],
    ['TV: sesi kıs', () => press('volumeDown')],
    ['TV: sessiz', () => press('mute')],
    ["TV: token'ı boz ve bağlan", () => void reconnectWithToken('12345678')],
    ["TV: token'sız bağlan (izin iste)", () => void reconnectWithToken(null)],
  ];
  registerDevMenuItems(
    items.map(([name, callback]) => ({ name, callback, shouldCollapse: true })),
  ).catch(() => console.warn(TAG, 'geliştirici menüsüne eklenemedi'));

  connect();
  return () => {
    unsubscribe();
    adapter.disconnect();
  };
}
