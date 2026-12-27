import type { FindDeviceResult } from '../findDevice';
import { parseDeviceInfo } from './parseDeviceInfo';
import { requestDeviceInfo } from './requestDeviceInfo';

const TIMEOUT_MS = 3000;

export async function identifySamsung(ip: string, signal: AbortSignal): Promise<FindDeviceResult> {
  const response = await requestDeviceInfo(ip, { timeoutMs: TIMEOUT_MS, signal });
  if (!response) return { status: 'unreachable' };

  const info = response.ok ? parseDeviceInfo(response.body) : null;
  if (!info) {
    console.warn('Samsung kontrolü: beklenmeyen cevap, HTTP', response.status);
    return { status: 'unsupported' };
  }
  return { status: 'found', device: { ...info, brand: 'samsung', ip } };
}
