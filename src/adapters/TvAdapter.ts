export type RemoteKey =
  | 'power' | 'volumeUp' | 'volumeDown' | 'mute'
  | 'up' | 'down' | 'left' | 'right' | 'ok'
  | 'back' | 'home';

export type ConnectionError =
  | 'unreachable'   // cihaza ulaşılamadı
  | 'denied'        // kullanıcı TV'de izin vermedi
  | 'timeout'       // izin penceresi veya bağlantı zaman aşımına uğradı
  | 'certificate'   // sertifika kabul edilmedi veya değişti
  | 'unsupported'   // bu platformda henüz desteklenmiyor
  | 'unknown';

export type ConnectionState =
  | { status: 'disconnected' }
  | { status: 'connecting' }
  | { status: 'awaitingApproval' }
  | { status: 'connected' }
  | { status: 'error'; reason: ConnectionError };

export interface TvAdapter {
  /** Bu adaptörün gönderebildiği tuşlar. Diğerleri kumandada pasif görünür. */
  readonly supportedKeys: ReadonlySet<RemoteKey>;
  /** Deneme bitince tamamlanır. Reddedilmez, sonuç `onStateChange` ile bildirilir. */
  connect(): Promise<void>;
  disconnect(): void;
  /** TV bağlı değilse veya tuş gönderilemezse reddedilir. */
  sendKey(key: RemoteKey): Promise<void>;
  /** Dinleyici eklenince şimdiki durumla hemen çağrılır. */
  onStateChange(listener: (state: ConnectionState) => void): () => void;
}
