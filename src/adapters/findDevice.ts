import type { SavedDevice } from '../storage/savedDevice';
import { checkLocalIp } from '../utils/localIp';
import { identifySamsung } from './samsung/identifySamsung';

export type FindDeviceResult =
  | { status: 'found'; device: SavedDevice }
  | { status: 'unreachable' } // cevap gelmedi
  | { status: 'unsupported' }; // cevap geldi ama desteklenen bir TV değil

/** Verilen adresteki cihazı ve markasını bulur. Beklenen hatalarda reddedilmez, sonuç döndürür. */
export async function findDevice(ip: string, signal: AbortSignal): Promise<FindDeviceResult> {
  // Android'de şifresiz http tüm uygulamaya açık, bu yüzden sınırı burada koyuyoruz.
  if (checkLocalIp(ip) !== 'valid') throw new Error('Adres yerel ağda değil');

  return identifySamsung(ip, signal);
}
