import {
  KeySendError,
  type ConnectionError,
  type ConnectionState,
  type RemoteKey,
  type TvAdapter,
} from '../TvAdapter';

/**
 * Testlerde TV'nin yerine geçer: TV'nin ne yaptığını test söyler. `SamsungAdapter` gibi, deneme
 * sürerken gelen `connect()` çağrısı yeni bir deneme başlatmaz.
 */
export class FakeTvAdapter implements TvAdapter {
  /** Bütün tuşlar desteklenir, böylece bağlanırken pasif kalanları yalnızca `TvConnection` belirler. */
  readonly supportedKeys: ReadonlySet<RemoteKey> = new Set<RemoteKey>([
    'power',
    'volumeUp',
    'volumeDown',
    'mute',
    'up',
    'down',
    'left',
    'right',
    'ok',
    'back',
    'home',
  ]);

  /** Başlatılan deneme sayısı. */
  connectCount = 0;
  /** Süren deneme veya açık bağlantı var. */
  isLive = false;
  /** TV'ye ulaşan tuşlar. */
  readonly sentKeys: RemoteKey[] = [];
  /** true ise bağlıyken de tuş gönderilemez. */
  rejectKeys = false;
  /** Önceki bağlantı kapanmadan yenisinin istendiği durumlar. Her testin sonunda boş olmalıdır. */
  readonly violations: string[] = [];

  private state: ConnectionState = { status: 'disconnected' };
  private readonly listeners = new Set<(state: ConnectionState) => void>();
  private attempt: { promise: Promise<void>; finish: () => void } | null = null;

  connect(): Promise<void> {
    if (this.attempt) {
      this.violations.push('deneme sürerken connect() çağrıldı');
      return this.attempt.promise;
    }
    if (this.isLive) this.violations.push('bağlantı açıkken connect() çağrıldı');

    this.connectCount += 1;
    this.isLive = true;
    let finish = () => {};
    const promise = new Promise<void>((resolve) => {
      finish = resolve;
    });
    this.attempt = { promise, finish };
    this.setState({ status: 'connecting' });
    return promise;
  }

  disconnect(): void {
    this.isLive = false;
    this.finishAttempt();
    this.setState({ status: 'disconnected' });
  }

  async sendKey(key: RemoteKey): Promise<void> {
    if (this.state.status !== 'connected') throw new KeySendError('NOT_CONNECTED');
    if (this.rejectKeys) throw new KeySendError('NOT_SENT');
    this.sentKeys.push(key);
  }

  onStateChange(listener: (state: ConnectionState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  /** TV bağlantıyı onayladı ve deneme bitti. */
  accept(): void {
    this.reportConnected();
    this.finishAttempt();
  }

  /** TV onayladı, ama deneme henüz bitmedi (izin kaydediliyor). */
  reportConnected(): void {
    this.setState({ status: 'connected' });
  }

  /** Bağlantı kurulduktan sonra iznin kaydedilemediği bildirildi. */
  warnPermissionNotSaved(): void {
    this.setState({ status: 'connected', warning: 'permissionNotSaved' });
  }

  /** TV'de izin penceresi çıktı. */
  askApproval(): void {
    this.setState({ status: 'awaitingApproval' });
  }

  /** Deneme hatayla bitti. */
  fail(reason: ConnectionError): void {
    this.isLive = false;
    this.setState({ status: 'error', reason });
    this.finishAttempt();
  }

  /** Açık bağlantı koptu. */
  drop(): void {
    this.isLive = false;
    this.setState({ status: 'disconnected' });
  }

  private finishAttempt(): void {
    const attempt = this.attempt;
    this.attempt = null;
    attempt?.finish();
  }

  private setState(state: ConnectionState): void {
    this.state = state;
    [...this.listeners].forEach((listener) => listener(state));
  }
}
