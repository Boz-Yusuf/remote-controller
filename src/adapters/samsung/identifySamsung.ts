import type { FindDeviceResult } from '../findDevice';
import { parseDeviceInfo } from './parseDeviceInfo';

const INFO_PORT = 8001;
const TIMEOUT_MS = 3000;

export async function identifySamsung(ip: string, signal: AbortSignal): Promise<FindDeviceResult> {
  // Süre sınırı, cevabın tamamının okunmasını da kapsar.
  const request = new AbortController();
  const abort = () => request.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  signal.addEventListener('abort', abort);

  try {
    const response = await fetch(`http://${ip}:${INFO_PORT}/api/v2/`, {
      credentials: 'omit',
      // Yönlendirme izlenmez, istek kullanıcının yazdığı adresin dışına çıkmaz.
      redirect: 'manual',
      signal: request.signal,
    });
    const info = response.ok ? parseDeviceInfo(await response.text()) : null;

    if (!info) {
      console.warn('Samsung kontrolü: beklenmeyen cevap, HTTP', response.status);
      return { status: 'unsupported' };
    }
    return { status: 'found', device: { ...info, brand: 'samsung', ip } };
  } catch {
    // Hata metni adresi içerebilir, bu yüzden loglanmaz.
    if (!signal.aborted) {
      console.warn('Samsung kontrolü:', request.signal.aborted ? 'süre doldu' : 'bağlantı kurulamadı');
    }
    return { status: 'unreachable' };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
