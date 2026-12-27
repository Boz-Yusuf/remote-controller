import {
  isTvSocketSupported,
  openTvSocket,
  type TvSocket,
  type TvSocketCloseDetails,
  type TvSocketCloseReason,
} from '../../../modules/tv-socket';
import {
  loadCredentials,
  storeCredentials,
  type DeviceCredentials,
} from '../../storage/deviceCredentials';
import type { SavedDevice } from '../../storage/savedDevice';
import { errorLabel } from '../../utils/errorLabel';
import { checkLocalIp } from '../../utils/localIp';
import {
  KeySendError,
  type ConnectionError,
  type ConnectionState,
  type RemoteKey,
  type TvAdapter,
} from '../TvAdapter';
import {
  createKeyMessage,
  keyCodes,
  parseMessage,
  supportedKeys,
  type SamsungMessage,
} from './messages';
import { isInStandby } from './parseDeviceInfo';
import { requestDeviceInfo } from './requestDeviceInfo';

const CONTROL_PORT = 8002;
/** TV'nin izin penceresinde görünür. Değişirse TV yeniden izin ister. */
const APP_NAME = 'Kumanda';
/** TV kendi zaman aşımını bildirmezse beklemeyi bu süre bitirir. */
const APPROVAL_TIMEOUT_MS = 60_000;
/**
 * Token geçerliyken TV'nin cevabı ölçümde yaklaşık 1,5 saniye sürdü. Geçersiz token'da ise TV hata
 * göndermeden izin penceresini açıyor. Bu süre dolunca, TV açıksa pencere çıkmış sayılır.
 */
const TOKEN_GRACE_MS = 3000;
/** Token'a bu sürede cevap gelmezse TV'nin açık olup olmadığı ilk kez sorulur. */
const FIRST_POWER_CHECK_MS = 500;
/** TV'nin açık olup olmadığı sorulunca cevabın bekleneceği süre. */
const POWER_CHECK_TIMEOUT_MS = 1500;

type OpenResult =
  | { status: 'ready'; socket: TvSocket; credentials: DeviceCredentials; openedAt: number }
  /** TV, kullanıcıya sormadan token'ı geri çevirdi. */
  | { status: 'tokenRejected' }
  | { status: 'error'; reason: ConnectionError }
  | { status: 'cancelled' };

export class SamsungAdapter implements TvAdapter {
  readonly supportedKeys = supportedKeys;

  private state: ConnectionState = { status: 'disconnected' };
  private readonly listeners = new Set<(state: ConnectionState) => void>();
  private socket: TvSocket | null = null;
  private attempt: Promise<void> | null = null;
  /** Süren denemeyi iptal eder. */
  private cancelAttempt: (() => void) | null = null;
  /**
   * TV'nin son kabul ettiği izin. Bellekte de tutulur: telefona kaydedilemese veya kayıt henüz
   * bitmemiş olsa bile yeniden bağlanınca TV'de yeni bir izin penceresi açılmaz.
   */
  private credentials: DeviceCredentials | null = null;
  /** Güvenli depolamada olduğu bilinen izin. */
  private storedCredentials: DeviceCredentials | null = null;

  constructor(private readonly device: Pick<SavedDevice, 'id' | 'ip'>) {}

  connect(): Promise<void> {
    if (this.state.status === 'connected') return Promise.resolve();
    if (this.attempt) return this.attempt;

    const controller = new AbortController();
    this.cancelAttempt = () => controller.abort();

    const attempt = this.runAttempt(controller.signal)
      .catch((cause) => {
        if (controller.signal.aborted) return;
        console.error('Samsung bağlantısı: beklenmeyen hata', errorLabel(cause));
        this.setState({ status: 'error', reason: 'unknown' });
      })
      .finally(() => {
        // İptal edilip yeniden başlatıldıysa yeni denemenin kaydı silinmez.
        if (this.attempt === attempt) {
          this.attempt = null;
          this.cancelAttempt = null;
        }
      });
    this.attempt = attempt;
    return attempt;
  }

  disconnect(): void {
    this.cancelAttempt?.();
    this.cancelAttempt = null;
    this.attempt = null;
    this.socket?.close();
    this.socket = null;
    this.setState({ status: 'disconnected' });
  }

  async sendKey(key: RemoteKey): Promise<void> {
    const keyCode = keyCodes[key];
    if (!keyCode) throw new KeySendError('UNSUPPORTED_KEY');
    if (this.state.status !== 'connected' || !this.socket) throw new KeySendError('NOT_CONNECTED');
    if (!this.socket.send(createKeyMessage(keyCode))) throw new KeySendError('NOT_SENT');
  }

  onStateChange(listener: (state: ConnectionState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private async runAttempt(signal: AbortSignal): Promise<void> {
    const startedAt = Date.now();
    this.setState({ status: 'connecting' });

    if (!isTvSocketSupported) {
      this.setState({ status: 'error', reason: 'unsupported' });
      return;
    }
    // Kendinden imzalı sertifika yalnızca yerel ağdaki cihaz için kabul edilir.
    if (checkLocalIp(this.device.ip) !== 'valid') throw new Error('Adres yerel ağda değil');

    let saved = this.credentials;
    if (!saved) {
      try {
        saved = await loadCredentials(this.device.id);
      } catch (cause) {
        if (signal.aborted) return;
        // Kayıt burada silinmez: TV'nin yeniden tanınmasına kullanıcı karar verir.
        console.error('Samsung bağlantısı: izin kaydı okunamadı', errorLabel(cause));
        this.setState({ status: 'error', reason: 'credentials' });
        return;
      }
      if (signal.aborted) return;
      this.storedCredentials = saved;
    }

    let result = await this.open(saved, signal);
    if (result.status === 'tokenRejected') {
      console.warn('Samsung bağlantısı: token geçersiz, yeniden izin isteniyor');
      // Parmak izi korunur: token değişse de cihaz aynı cihaz olmalıdır.
      result = await this.open(saved && { ...saved, token: null }, signal);
    }

    if (signal.aborted) {
      if (result.status === 'ready') result.socket.close();
      return;
    }

    switch (result.status) {
      case 'ready':
        this.socket = result.socket;
        this.credentials = {
          fingerprint: result.credentials.fingerprint,
          // TV yeni token göndermediyse eldeki silinmez.
          token: result.credentials.token ?? saved?.token ?? null,
        };
        this.setState({ status: 'connected' });
        console.log(
          `Samsung bağlantısı hazır: ${Date.now() - startedAt} ms, soketin açılması ${result.openedAt - startedAt} ms`,
        );
        if (!(await this.saveCredentials(this.credentials))) {
          // Kaydedilirken bağlantı kopmuş veya kapatılmış olabilir.
          if (this.socket === result.socket) {
            this.setState({ status: 'connected', warning: 'permissionNotSaved' });
          }
        }
        return;
      case 'error':
        console.warn('Samsung bağlantısı kurulamadı:', result.reason);
        this.setState({ status: 'error', reason: result.reason });
    }
  }

  /** Soketi açar ve TV kanalı onaylayana kadar bekler. Hazır değilse soketi kapatır. */
  private open(saved: DeviceCredentials | null, signal: AbortSignal): Promise<OpenResult> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve({ status: 'cancelled' });
        return;
      }

      const token = saved?.token ?? null;
      let fingerprint: string | null = null;
      let openedAt = 0;
      let awaitingApproval = false;
      let settled = false;
      /** Beklerken TV en az bir kez kapalı göründü. */
      let seenOff = false;
      let powerCheckTimer: ReturnType<typeof setTimeout> | undefined;
      let graceTimer: ReturnType<typeof setTimeout> | undefined;
      let approvalTimer: ReturnType<typeof setTimeout> | undefined;

      const settle = (result: OpenResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(powerCheckTimer);
        clearTimeout(graceTimer);
        clearTimeout(approvalTimer);
        signal.removeEventListener('abort', cancel);
        if (result.status !== 'ready') socket.close();
        resolve(result);
      };
      const fail = (reason: ConnectionError) => settle({ status: 'error', reason });
      const cancel = () => settle({ status: 'cancelled' });

      const showApproval = () => {
        awaitingApproval = true;
        this.setState({ status: 'awaitingApproval' });
      };

      /**
       * TV token'a cevap vermedi. Kapanan TV yaklaşık 20 saniye daha soket kabul ediyor ama kanalı
       * açmayabiliyor, bu durum izin penceresi sanılırsa yeniden denenmezdi. Bu arada açılan TV de eski
       * sokete cevap vermeyebilir, bu yüzden bekleme boyunca bir kez kapalı görünmesi yeter.
       */
      const checkSilentTv = async () => {
        await checkPower();
        if (settled) return;
        if (!seenOff) {
          showApproval();
          return;
        }
        console.warn('Samsung bağlantısı: TV kapalı görünüyor');
        fail('unreachable');
      };

      /** TV beklemedeyse veya cevap vermiyorsa `seenOff` işaretlenir. Bağlantıyı kesmez. */
      const checkPower = async () => {
        const response = await requestDeviceInfo(this.device.ip, {
          timeoutMs: POWER_CHECK_TIMEOUT_MS,
          signal,
        });
        if (!response || isInStandby(response.body)) seenOff = true;
      };

      const socket = openTvSocket({
        url: channelUrl(this.device.ip, token),
        fingerprint: saved?.fingerprint ?? null,

        onOpen: (openedFingerprint) => {
          fingerprint = openedFingerprint;
          openedAt = Date.now();
          approvalTimer = setTimeout(() => fail('timeout'), APPROVAL_TIMEOUT_MS);
          if (token) {
            powerCheckTimer = setTimeout(() => void checkPower(), FIRST_POWER_CHECK_MS);
            graceTimer = setTimeout(() => void checkSilentTv(), TOKEN_GRACE_MS);
          } else {
            showApproval();
          }
        },

        onMessage: (text) => {
          const message = parseMessage(text);
          if (settled) {
            this.handleConnectedMessage(socket, message);
            return;
          }
          if (!fingerprint) return;

          switch (message.type) {
            case 'ready':
              settle({
                status: 'ready',
                socket,
                credentials: { fingerprint, token: message.token ?? token },
                openedAt,
              });
              break;
            case 'denied':
              if (token && !awaitingApproval) settle({ status: 'tokenRejected' });
              else fail('denied');
              break;
            case 'timeout':
              fail('timeout');
              break;
            case 'other':
              console.log('Samsung mesajı:', message.event);
          }
        },

        onClose: (reason, details) => {
          console.warn('Samsung soketi kapandı:', reason, describeClose(details));
          // Kapanma token'ın geçersiz olduğunu göstermez: TV o durumda izin penceresini açıyor.
          if (settled) this.handleConnectionLost(socket);
          else fail(connectionErrors[reason]);
        },
      });

      signal.addEventListener('abort', cancel);
    });
  }

  /** Bağlantı hazır olduktan sonra gelen mesaj. Tuşlara cevap beklenmez. */
  private handleConnectedMessage(socket: TvSocket, message: SamsungMessage) {
    if (this.socket !== socket) return;
    if (message.type !== 'denied') {
      console.log('Samsung mesajı:', message.event);
      return;
    }
    console.warn('Samsung bağlantısı: TV izni geri aldı');
    this.socket = null;
    socket.close();
    this.setState({ status: 'error', reason: 'denied' });
  }

  private handleConnectionLost(socket: TvSocket) {
    if (this.socket !== socket) return;
    this.socket = null;
    this.setState({ status: 'disconnected' });
  }

  /** Kaydedilemezse false döner. Bağlantı yine kullanılabilir, sonraki açılışta yeniden izin istenir. */
  private async saveCredentials(credentials: DeviceCredentials): Promise<boolean> {
    const stored = this.storedCredentials;
    if (stored?.token === credentials.token && stored.fingerprint === credentials.fingerprint) {
      return true;
    }
    try {
      await storeCredentials(this.device.id, credentials);
      this.storedCredentials = credentials;
      return true;
    } catch (cause) {
      console.error('İzin kaydedilemedi:', errorLabel(cause));
      return false;
    }
  }

  private setState(state: ConnectionState) {
    this.state = state;
    this.listeners.forEach((listener) => listener(state));
  }
}

const connectionErrors: Record<TvSocketCloseReason, ConnectionError> = {
  unreachable: 'unreachable',
  lost: 'unreachable',
  certificate: 'certificate',
  closed: 'unknown',
  unknown: 'unknown',
};

/** Token içerebilir, loglanmaz. */
function channelUrl(ip: string, token: string | null): string {
  const url = `wss://${ip}:${CONTROL_PORT}/api/v2/channels/samsung.remote.control?name=${btoa(APP_NAME)}`;
  return token ? `${url}&token=${encodeURIComponent(token)}` : url;
}

function describeClose({ cause, closeCode, httpStatus }: TvSocketCloseDetails): string {
  return [cause, closeCode && `kod ${closeCode}`, httpStatus && `HTTP ${httpStatus}`]
    .filter(Boolean)
    .join(', ');
}
