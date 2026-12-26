import { useCallback, useEffect, useRef, useState } from 'react';

import type { SavedDevice } from '../storage/savedDevice';
import { createAdapter } from './createAdapter';
import type { ConnectionState, RemoteKey, TvAdapter } from './TvAdapter';

type OpenConnection = { device: SavedDevice; adapter: TvAdapter; unsubscribe: () => void };

const noKeys: ReadonlySet<RemoteKey> = new Set();

/** Aynı anda tek bir TV bağlantısı tutar. Kopunca kendiliğinden yeniden bağlanmaz. */
export function useTvConnection() {
  const [state, setState] = useState<ConnectionState>({ status: 'disconnected' });
  const [supportedKeys, setSupportedKeys] = useState(noKeys);
  const current = useRef<OpenConnection | null>(null);

  /** Bağlantıyı kapatır. Süren `open` çağrısı `disconnected` ile biter. */
  const close = useCallback(() => {
    const connection = current.current;
    if (!connection) return;
    current.current = null;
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
    current.current?.adapter.sendKey(key).catch((cause) => {
      console.warn('Tuş gönderilemedi:', key, cause instanceof Error ? cause.message : '');
    });
  }, []);

  useEffect(() => close, [close]);

  return { state, supportedKeys, open, ensureOpen, close, sendKey };
}
