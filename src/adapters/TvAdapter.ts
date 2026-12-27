export type RemoteKey =
  | 'power' | 'volumeUp' | 'volumeDown' | 'mute'
  | 'up' | 'down' | 'left' | 'right' | 'ok'
  | 'back' | 'home';

export type ConnectionError =
  | 'unreachable'   // cihaza ulaşılamadı
  | 'denied'        // kullanıcı TV'de izin vermedi
  | 'timeout'       // izin penceresi veya bağlantı zaman aşımına uğradı
  | 'certificate'   // sertifika kabul edilmedi veya değişti
  | 'credentials'   // telefondaki izin kaydı okunamadı
  | 'unsupported'   // bu platformda henüz desteklenmiyor
  | 'unknown';

/** Bağlantıyı engellemeyen ama kullanıcının bilmesi gereken sorun. */
export type ConnectionWarning = 'permissionNotSaved'; // sonraki açılışta yeniden izin istenir

export type ConnectionState =
  | { status: 'disconnected' }
  | { status: 'connecting' }
  | { status: 'awaitingApproval' }
  | { status: 'connected'; warning?: ConnectionWarning }
  | { status: 'error'; reason: ConnectionError };

export class KeySendError extends Error {
  constructor(readonly code: 'UNSUPPORTED_KEY' | 'NOT_CONNECTED' | 'NOT_SENT') {
    super('Tuş gönderilemedi');
  }
}

export interface TvAdapter {
  /** Bu adaptörün gönderebildiği tuşlar. Diğerleri kumandada pasif görünür. */
  readonly supportedKeys: ReadonlySet<RemoteKey>;
  /** Deneme bitince tamamlanır. Reddedilmez, sonuç `onStateChange` ile bildirilir. */
  connect(): Promise<void>;
  disconnect(): void;
  /** TV bağlı değilse veya tuş gönderilemezse `KeySendError` ile reddedilir. */
  sendKey(key: RemoteKey): Promise<void>;
  /** Dinleyici eklenince şimdiki durumla hemen çağrılır. */
  onStateChange(listener: (state: ConnectionState) => void): () => void;
}
