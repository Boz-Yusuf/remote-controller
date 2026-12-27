import type { RemoteKey } from '../TvAdapter';

/** Yalnızca uygulamada açılmış tuşlar. Burada olmayan tuş kumandada pasif görünür. */
export const keyCodes: Partial<Record<RemoteKey, string>> = {
  volumeUp: 'KEY_VOLUP',
  volumeDown: 'KEY_VOLDOWN',
  mute: 'KEY_MUTE',
  // Aşağıdaki kodlar topluluk bilgisine dayanır, gerçek monitörde henüz denenmedi.
  up: 'KEY_UP',
  down: 'KEY_DOWN',
  left: 'KEY_LEFT',
  right: 'KEY_RIGHT',
  ok: 'KEY_ENTER',
  back: 'KEY_RETURN',
  home: 'KEY_HOME',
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

/** `event` loglanabilir, mesajın kendisi token içerebildiği için loglanmaz. */
export type SamsungMessage = { event: string } & (
  | { type: 'ready'; token: string | null }
  | { type: 'denied' }
  | { type: 'timeout' }
  /** Bağlantıyı etkilemeyen mesaj. */
  | { type: 'other' }
);

const SAFE_EVENT_NAME = /^[\w.-]{1,64}$/;

export function parseMessage(text: string): SamsungMessage {
  let message: { event?: unknown; data?: { token?: unknown } | null } | null;
  try {
    message = JSON.parse(text);
  } catch {
    return { type: 'other', event: '(JSON değil)' };
  }

  const event = readEventName(message?.event);
  switch (event) {
    case 'ms.channel.connect':
      return { type: 'ready', event, token: readToken(message?.data?.token) };
    case 'ms.channel.unauthorized':
      return { type: 'denied', event };
    case 'ms.channel.timeOut':
      return { type: 'timeout', event };
    default:
      return { type: 'other', event };
  }
}

function readEventName(value: unknown): string {
  if (typeof value !== 'string') return '(adsız)';
  return SAFE_EVENT_NAME.test(value) ? value : '(geçersiz ad)';
}

function readToken(value: unknown): string | null {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value ? value : null;
}
