import { NativeModule, requireOptionalNativeModule } from 'expo';

export type TvSocketCloseReason =
  | 'closed'        // TV bağlantıyı kapattı
  | 'lost'          // açık bağlantı koptu
  | 'unreachable'   // bağlantı kurulamadı
  | 'certificate'   // sertifika beklenen parmak iziyle uyuşmadı
  | 'unknown';

/** Kapanmanın ayrıntısı. Adres veya token içermez, loglanabilir. */
export type TvSocketCloseDetails = {
  /** Hata sınıfının adı. */
  cause: string | null;
  /** TV'nin gönderdiği WebSocket kapatma kodu. */
  closeCode: number | null;
  /** TV WebSocket'e geçmeyi kabul etmediyse HTTP durum kodu. */
  httpStatus: number | null;
};

type TvSocketEvents = {
  onOpen(event: { id: number; fingerprint: string }): void;
  onMessage(event: { id: number; text: string }): void;
  onClose(event: { id: number; reason: TvSocketCloseReason } & TvSocketCloseDetails): void;
  onNetworkAvailable(): void;
};

declare class TvSocketModule extends NativeModule<TvSocketEvents> {
  connect(url: string, fingerprint: string | null): number;
  send(id: number, text: string): boolean;
  close(id: number): void;
}

// iOS sürümü henüz yok, orada null döner.
const nativeModule = requireOptionalNativeModule<TvSocketModule>('TvSocket');

export const isTvSocketSupported = nativeModule !== null;

/**
 * Telefon yerel bir ağa (Wi-Fi) geçince bildirir. Dinleyici eklendiğinde zaten yerel bir ağ varsa
 * onu da bildirir. Desteklenmeyen platformda hiç bildirmez.
 */
export function addNetworkListener(listener: () => void): () => void {
  const subscription = nativeModule?.addListener('onNetworkAvailable', listener);
  return () => subscription?.remove();
}

export type TvSocketOptions = {
  /** `wss://` ile başlar. Token içerebilir, loglanmaz. */
  url: string;
  /** Kayıtlı sertifika parmak izi. null ise sertifika kabul edilir ve `onOpen` ile bildirilir. */
  fingerprint: string | null;
  onOpen: (fingerprint: string) => void;
  onMessage: (text: string) => void;
  /** En fazla bir kez çağrılır. */
  onClose: (reason: TvSocketCloseReason, details: TvSocketCloseDetails) => void;
};

export type TvSocket = {
  /** Mesaj gönderim sırasına alındıysa true döner. */
  send: (text: string) => boolean;
  /** Bundan sonra hiçbir olay bildirilmez. TV cevap vermezse soket kısa süre sonra zorla kesilir. */
  close: () => void;
};

/** Desteklenmeyen platformda hata fırlatır, önce `isTvSocketSupported` kontrol edilir. */
export function openTvSocket(options: TvSocketOptions): TvSocket {
  if (!nativeModule) throw new Error('TvSocket bu platformda yok');
  const native = nativeModule;

  // Olaylar JS'e sırayla gelir, bu yüzden connect() dönmeden hiçbiri işlenmez.
  const id = native.connect(options.url, options.fingerprint);
  const subscriptions = [
    native.addListener('onOpen', (event) => {
      if (event.id === id) options.onOpen(event.fingerprint);
    }),
    native.addListener('onMessage', (event) => {
      if (event.id === id) options.onMessage(event.text);
    }),
    native.addListener('onClose', (event) => {
      if (event.id !== id) return;
      unsubscribe();
      options.onClose(event.reason, event);
    }),
  ];

  function unsubscribe() {
    subscriptions.forEach((subscription) => subscription.remove());
  }

  return {
    send: (text) => native.send(id, text),
    close: () => {
      unsubscribe();
      native.close(id);
    },
  };
}
