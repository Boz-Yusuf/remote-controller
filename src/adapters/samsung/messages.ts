import type { RemoteKey } from '../TvAdapter';

/** Yalnızca uygulamada açılmış tuşlar. Diğer kodlar gerçek cihazda denendikçe eklenir. */
export const keyCodes: Partial<Record<RemoteKey, string>> = {
  volumeUp: 'KEY_VOLUP',
  volumeDown: 'KEY_VOLDOWN',
  mute: 'KEY_MUTE',
};

export const supportedKeys: ReadonlySet<RemoteKey> = new Set(
  Object.keys(keyCodes) as RemoteKey[],
);

export function createKeyMessage(keyCode: string): string {
  return JSON.stringify({
    method: 'ms.remote.control',
    params: {
      Cmd: 'Click',
      DataOfCmd: keyCode,
      Option: 'false',
      TypeOfRemote: 'SendRemoteKey',
    },
  });
}

export type SamsungMessage =
  | { type: 'ready'; token: string | null }
  | { type: 'denied' }
  | { type: 'timeout' }
  /** Bağlantıyı etkilemeyen mesaj. `event` loglanabilir, mesajın kendisi loglanmaz. */
  | { type: 'other'; event: string };

export function parseMessage(text: string): SamsungMessage {
  let message: { event?: unknown; data?: { token?: unknown } | null } | null;
  try {
    message = JSON.parse(text);
  } catch {
    return { type: 'other', event: '(JSON değil)' };
  }

  const event = message?.event;
  switch (event) {
    case 'ms.channel.connect':
      return { type: 'ready', token: readToken(message?.data?.token) };
    case 'ms.channel.unauthorized':
      return { type: 'denied' };
    case 'ms.channel.timeOut':
      return { type: 'timeout' };
    default:
      return { type: 'other', event: typeof event === 'string' ? event : '(adsız)' };
  }
}

function readToken(value: unknown): string | null {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value ? value : null;
}
