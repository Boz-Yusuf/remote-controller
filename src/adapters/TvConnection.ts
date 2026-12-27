import type { SavedDevice } from '../storage/savedDevice';
import { errorLabel } from '../utils/errorLabel';
import type { ConnectionError, ConnectionState, RemoteKey, TvAdapter } from './TvAdapter';

/** Bir dizideki denemelerin her birinden önce beklenen süre. */
const RETRY_DELAYS_MS = [0, 1000, 2000, 4000];
/** Dizi bitince, uygulama önde kaldıkça sessiz denemeler arasında beklenen süre. */
const QUIET_RETRY_MS = 10_000;
/** Bağlantı bu kadar açık kaldıysa kopması yeni bir deneme dizisi başlatır. */
const STABLE_CONNECTION_MS = 10_000;
/** Bağlanırken basılan tuş en fazla bu kadar bekletilir. */
const PENDING_KEY_MS = 3000;
/** Gönderilemeyen tuş uyarısının ekranda kalma süresi. */
const KEY_FAILURE_MS = 3000;

/** Bağlanırken basılabilen tuşlar. Geç gitmesi şaşırtacak tuşlar (açma/kapama gibi) eklenmez. */
const holdableKeys: ReadonlySet<RemoteKey> = new Set<RemoteKey>(['volumeUp', 'volumeDown', 'mute']);

/** Yeniden denemenin tek başına çözebileceği hatalar. Diğerlerinde kullanıcının dokunması beklenir. */
const retryableErrors: Record<ConnectionError, boolean> = {
  unreachable: true,
  unknown: true,
  denied: false,
  timeout: false, // yalnızca izin beklenirken olur, yeniden denemek TV'de yeni pencere açar
  certificate: false,
  credentials: false,
  unsupported: false,
};

export type TvConnectionSnapshot = {
  state: ConnectionState;
  /** Şu an basılabilen tuşlar. Diğerleri pasif görünür. */
  enabledKeys: ReadonlySet<RemoteKey>;
  /** Son basılan tuşlardan biri gönderilemedi. Kısa süre sonra kendiliğinden false olur. */
  keyFailed: boolean;
};

export type OpenOptions = {
  /**
   * false ise ilk bağlantı bir kez denenir. Bağlantı bir kez kurulduktan sonra kopmalarda yine
   * kendiliğinden yeniden bağlanılır.
   */
  retry: boolean;
};

type Target = {
  readonly device: SavedDevice;
  readonly adapter: TvAdapter;
  readonly retry: boolean;
  unsubscribe: () => void;
  /** Bağlantı en az bir kez kuruldu. */
  established: boolean;
  /** Süren bir deneme veya bağlantı var. Yokken adaptörden gelen durumlar yok sayılır. */
  active: boolean;
  /** Süren denemede TV'de izin penceresi çıktı. */
  approvalAsked: boolean;
  /** Süren deneme "Bağlanıyor…" göstermez, ekranda son hata ve "Tekrar dene" kalır. */
  quiet: boolean;
  /** Kullanıcı dokunmadan yeniden denenmez. */
  blocked: boolean;
  /** Bu dizide başlatılan deneme sayısı. */
  attempts: number;
  connectedAt: number | null;
};

/**
 * Aynı anda tek bir TV bağlantısı tutar. Kopunca giderek seyrekleşen birkaç deneme yapar, olmazsa
 * uygulama önde kaldıkça ara sıra sessizce dener. Uygulama arka plandayken bağlantıyı kapatır ve
 * öne gelince yeniden bağlanır. Markayı bilmez.
 */
export class TvConnection {
  private target: Target | null = null;
  private foreground = true;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  private pendingKey: { key: RemoteKey; expiresAt: number } | null = null;
  private pendingKeyTimer: ReturnType<typeof setTimeout> | undefined;
  private keyFailedTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly listeners = new Set<() => void>();
  private snapshot: TvConnectionSnapshot = {
    state: { status: 'disconnected' },
    enabledKeys: new Set(),
    keyFailed: false,
  };

  constructor(private readonly createAdapter: (device: SavedDevice) => TvAdapter) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): TvConnectionSnapshot => this.snapshot;

  /**
   * Varsa önceki bağlantıyı kapatıp cihaza bağlanır. İlk deneme bitince son durumu döndürür.
   * Bağlantı kurulup hemen koptuysa da `connected` döner, yeniden bağlanma arkada sürer.
   */
  readonly open = async (
    device: SavedDevice,
    { retry }: OpenOptions = { retry: true },
  ): Promise<ConnectionState> => {
    this.close();
    const adapter = this.createAdapter(device);
    const target: Target = {
      device,
      adapter,
      retry,
      unsubscribe: () => {},
      established: false,
      active: false,
      approvalAsked: false,
      quiet: false,
      blocked: false,
      attempts: 0,
      connectedAt: null,
    };
    this.target = target;
    target.unsubscribe = adapter.onStateChange((state) => this.handleState(target, state));

    // Arka planda bağlanılmaz. `retry` açıksa uygulama öne gelince bağlanılır.
    if (this.foreground) await this.startSeries(target);

    if (this.target !== target) return { status: 'disconnected' };
    return target.established ? { status: 'connected' } : this.snapshot.state;
  };

  /** Bu cihazın bağlantısı zaten açıksa ona dokunmaz. */
  readonly ensureOpen = (device: SavedDevice): void => {
    if (this.target?.device !== device) void this.open(device);
  };

  /** Kullanıcı istediğinde yeniden dener. */
  readonly retry = (device: SavedDevice): void => {
    // Adaptör korunur: kaydedilememiş izin yalnızca onun belleğindedir.
    if (this.target?.device === device) void this.startSeries(this.target);
    else void this.open(device);
  };

  /** Bağlantıyı kapatır. Süren `open` çağrısı `disconnected` ile biter. */
  readonly close = (): void => {
    const target = this.target;
    if (!target) return;
    this.target = null;
    this.stop(target);
    target.unsubscribe();
    this.clearPendingKey();
    clearTimeout(this.keyFailedTimer);
    this.publish({ state: { status: 'disconnected' }, keyFailed: false });
  };

  /** Uygulama arka plana geçti: bağlantı kapanır, bekleyen denemeler ve tuş iptal edilir. */
  readonly suspend = (): void => {
    if (!this.foreground) return;
    this.foreground = false;
    this.clearPendingKey();

    const target = this.target;
    if (!target) return;
    const { status } = this.snapshot.state;
    this.stop(target);

    if (status === 'awaitingApproval') {
      // Dönünce kendiliğinden bağlanılırsa TV'de izin penceresi yeniden açılırdı.
      target.blocked = true;
      this.publish({ state: { status: 'error', reason: 'timeout' } });
    } else if (status !== 'error') {
      this.publish({ state: { status: 'disconnected' } });
    }
  };

  /** Uygulama öne geldi: eski sokete güvenilmez, yeni bağlantı açılır. */
  readonly resume = (): void => {
    if (this.foreground) return;
    this.foreground = true;

    const target = this.target;
    if (target && !target.blocked && canRetry(target)) void this.startSeries(target);
  };

  /** Telefon yerel ağa bağlandı: denemeler bitmişse veya bekliyorsa dizi hemen baştan başlar. */
  readonly networkAvailable = (): void => {
    const target = this.target;
    if (!this.foreground || !target || target.blocked || !canRetry(target)) return;

    if (!target.active) {
      void this.startSeries(target);
    } else if (target.connectedAt === null) {
      // Süren deneme bozulmaz. Başarısız olursa dizi baştan başlar.
      target.attempts = 0;
    }
  };

  readonly sendKey = (key: RemoteKey): void => {
    if (this.snapshot.state.status === 'connecting' && this.snapshot.enabledKeys.has(key)) {
      this.holdKey(key);
    } else {
      this.sendNow(key);
    }
  };

  private startSeries(target: Target): Promise<void> {
    target.attempts = 0;
    return this.startAttempt(target);
  }

  private startAttempt(target: Target, { quiet } = { quiet: false }): Promise<void> {
    // Önceki deneme veya soket kalmışsa kapanır, adaptör hep baştan bağlanır.
    this.stop(target);
    target.attempts += 1;
    target.approvalAsked = false;
    target.quiet = quiet;
    target.blocked = false;
    target.active = true;
    return target.adapter.connect();
  }

  private stop(target: Target): void {
    clearTimeout(this.retryTimer);
    target.active = false;
    target.connectedAt = null;
    target.adapter.disconnect();
  }

  private handleState(target: Target, state: ConnectionState): void {
    if (this.target !== target || !target.active) return;

    switch (state.status) {
      case 'connecting':
        if (!target.quiet) this.publish({ state });
        return;
      case 'awaitingApproval':
        target.approvalAsked = true;
        this.publish({ state });
        return;
      case 'connected':
        // Uyarı eklenince aynı bağlantı için bir kez daha bildirilir.
        if (target.connectedAt === null) {
          target.connectedAt = Date.now();
          target.established = true;
          target.approvalAsked = false;
        }
        this.publish({ state });
        this.flushPendingKey();
        return;
      case 'disconnected':
      case 'error':
        this.handleFailure(target, state);
    }
  }

  /** Deneme başarısız oldu veya açık bağlantı koptu. */
  private handleFailure(
    target: Target,
    state: Extract<ConnectionState, { status: 'disconnected' | 'error' }>,
  ): void {
    // Hemen kopan bağlantı diziyi baştan başlatmaz, yoksa denemeler hiç bitmezdi.
    if (target.connectedAt !== null && Date.now() - target.connectedAt >= STABLE_CONNECTION_MS) {
      target.attempts = 0;
    }
    target.active = false;
    target.connectedAt = null;
    target.blocked =
      target.approvalAsked || (state.status === 'error' && !retryableErrors[state.reason]);

    const delay = RETRY_DELAYS_MS[target.attempts];
    const retryAllowed = !target.blocked && canRetry(target);
    if (!retryAllowed || delay === undefined) {
      if (this.pendingKey) console.warn('Bekleyen tuş atıldı: bağlanılamadı');
      this.clearPendingKey();
      this.publish({ state });
      if (retryAllowed) {
        this.retryTimer = setTimeout(
          () => void this.startAttempt(target, { quiet: true }),
          QUIET_RETRY_MS,
        );
      }
      return;
    }

    console.log(
      `Yeniden bağlanılacak: ${delay} ms sonra, deneme ${target.attempts + 1}/${RETRY_DELAYS_MS.length}`,
    );
    this.publish({ state: { status: 'connecting' } });
    // Süre 0 olsa da adaptörün bu bildirimi bitirmesi beklenir.
    this.retryTimer = setTimeout(() => void this.startAttempt(target), delay);
  }

  private sendNow(key: RemoteKey): void {
    const target = this.target;
    target?.adapter.sendKey(key).catch((cause) => {
      console.warn('Tuş gönderilemedi:', key, errorLabel(cause));
      if (this.target === target) this.showKeyFailed();
    });
  }

  /** Yalnızca son basılan tuş tutulur, öncekinin yerine geçer. */
  private holdKey(key: RemoteKey): void {
    this.clearPendingKey();
    this.pendingKey = { key, expiresAt: Date.now() + PENDING_KEY_MS };
    this.pendingKeyTimer = setTimeout(() => this.expirePendingKey(), PENDING_KEY_MS);
  }

  private flushPendingKey(): void {
    if (!this.pendingKey) return;
    const { key, expiresAt } = this.pendingKey;
    // Zamanlayıcı gecikmiş olabilir, süreye burada da bakılır.
    if (Date.now() >= expiresAt) {
      this.expirePendingKey();
      return;
    }
    this.clearPendingKey();
    this.sendNow(key);
  }

  private expirePendingKey(): void {
    console.warn('Bekleyen tuş atıldı: süre doldu');
    this.clearPendingKey();
    this.showKeyFailed();
  }

  private clearPendingKey(): void {
    clearTimeout(this.pendingKeyTimer);
    this.pendingKey = null;
  }

  private showKeyFailed(): void {
    clearTimeout(this.keyFailedTimer);
    this.publish({ keyFailed: true });
    this.keyFailedTimer = setTimeout(() => this.publish({ keyFailed: false }), KEY_FAILURE_MS);
  }

  private publish(change: Partial<Pick<TvConnectionSnapshot, 'state' | 'keyFailed'>>): void {
    const next = { ...this.snapshot, ...change };
    this.snapshot = { ...next, enabledKeys: this.enabledKeysFor(next.state) };
    this.listeners.forEach((listener) => listener());
  }

  private enabledKeysFor({ status }: ConnectionState): ReadonlySet<RemoteKey> {
    const supported = this.target?.adapter.supportedKeys;
    if (supported && status === 'connected') return supported;
    if (supported && status === 'connecting') {
      return new Set([...supported].filter((key) => holdableKeys.has(key)));
    }
    return new Set();
  }
}

function canRetry(target: Target): boolean {
  return target.retry || target.established;
}
