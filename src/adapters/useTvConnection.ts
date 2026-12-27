import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { addNetworkListener } from '../../modules/tv-socket';
import { createAdapter } from './createAdapter';
import { TvConnection } from './TvConnection';

/** Bağlantıyı ekrana, uygulamanın önde olup olmadığına ve telefonun ağına bağlar. */
export function useTvConnection() {
  const [connection] = useState(() => new TvConnection(createAdapter));
  const snapshot = useSyncExternalStore(connection.subscribe, connection.getSnapshot);

  useEffect(() => {
    // iOS'taki 'inactive' geçicidir (bildirim paneli gibi), bağlantıya dokunulmaz.
    const applyAppState = (appState: string | null | undefined) => {
      if (appState === 'active') connection.resume();
      else if (appState === 'background') connection.suspend();
    };
    applyAppState(AppState.currentState);
    const subscription = AppState.addEventListener('change', applyAppState);
    const removeNetworkListener = addNetworkListener(connection.networkAvailable);
    return () => {
      removeNetworkListener();
      subscription.remove();
      connection.close();
    };
  }, [connection]);

  const { open, ensureOpen, retry, close, sendKey } = connection;
  return { ...snapshot, open, ensureOpen, retry, close, sendKey };
}
