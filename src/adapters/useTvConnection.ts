import { useCallback, useEffect, useRef, useState } from 'react';

import type { SavedDevice } from '../storage/savedDevice';
import { errorLabel } from '../utils/errorLabel';
import { createAdapter } from './createAdapter';
import type { ConnectionState, RemoteKey, TvAdapter } from './TvAdapter';

type OpenConnection = { device: SavedDevice; adapter: TvAdapter; unsubscribe: () => void };

const noKeys: ReadonlySet<RemoteKey> = new Set();
/** Gönderilemeyen tuş uyarısının ekranda kalma süresi. */
const KEY_FAILURE_MS = 3000;

/** Aynı anda tek bir TV bağlantısı tutar. Kopunca kendiliğinden yeniden bağlanmaz. */
export function useTvConnection() {
  const [state, setState] = useState<ConnectionState>({ status: 'disconnected' });
  const [supportedKeys, setSupportedKeys] = useState(noKeys);
  /** Son basılan tuşlardan biri gönderilemedi. Kısa süre sonra kendiliğinden false olur. */
  const [keyFailed, setKeyFailed] = useState(false);
  const keyFailedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const current = useRef<OpenConnection | null>(null);

  /** Bağlantıyı kapatır. Süren `open` çağrısı `disconnected` ile biter. */
  const close = useCallback(() => {
    const connection = current.current;
    if (!connection) return;
    current.current = null;
    clearTimeout(keyFailedTimer.current);
    setKeyFailed(false);
    connection.adapter.disconnect();
    connection.unsubscribe();
  }, []);

  /** Varsa önceki bağlantıyı kapatıp cihaza bağlanır. Deneme bitince son durumu döndürür. */
  const open = useCallback(
    async (device: SavedDevice): Promise<ConnectionState> => {
      close();
      const adapter = createAdapter(device);
      let latest: ConnectionState = { status: 'disconnected' };
      const unsubscribe = adapter.onStateChange((next) => {
        latest = next;
        setState(next);
      });
      current.current = { device, adapter, unsubscribe };
      setSupportedKeys(adapter.supportedKeys);

      await adapter.connect();
      return latest;
    },
    [close],
  );

  /** Bu cihazın bağlantısı zaten açıksa ona dokunmaz. */
  const ensureOpen = useCallback(
    (device: SavedDevice) => {
      if (current.current?.device !== device) void open(device);
    },
    [open],
  );

  const sendKey = useCallback((key: RemoteKey) => {
    const connection = current.current;
    connection?.adapter.sendKey(key).catch((cause) => {
      console.warn('Tuş gönderilemedi:', key, errorLabel(cause));
      if (current.current !== connection) return;
      clearTimeout(keyFailedTimer.current);
      setKeyFailed(true);
      keyFailedTimer.current = setTimeout(() => setKeyFailed(false), KEY_FAILURE_MS);
    });
  }, []);

  useEffect(() => close, [close]);

  return { state, supportedKeys, keyFailed, open, ensureOpen, close, sendKey };
}
