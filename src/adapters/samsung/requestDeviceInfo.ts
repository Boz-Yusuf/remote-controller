const INFO_PORT = 8001;

export type DeviceInfoResponse = { ok: boolean; status: number; body: string };

/** TV'nin `/api/v2/` cevabını ister, izin gerekmez. Cevap gelmezse null döner, reddedilmez. */
export async function requestDeviceInfo(
  ip: string,
  { timeoutMs, signal }: { timeoutMs: number; signal: AbortSignal },
): Promise<DeviceInfoResponse | null> {
  if (signal.aborted) return null;
  // Süre sınırı, cevabın tamamının okunmasını da kapsar.
  const request = new AbortController();
  const abort = () => request.abort();
  const timer = setTimeout(abort, timeoutMs);
  signal.addEventListener('abort', abort);

  try {
    const response = await fetch(`http://${ip}:${INFO_PORT}/api/v2/`, {
      credentials: 'omit',
      // Yönlendirme izlenmez, istek kullanıcının yazdığı adresin dışına çıkmaz.
      redirect: 'manual',
      signal: request.signal,
    });
    return {
      ok: response.ok,
      status: response.status,
      body: response.ok ? await response.text() : '',
    };
  } catch {
    // Hata metni adresi içerebilir, bu yüzden loglanmaz.
    if (!signal.aborted) {
      console.warn('Samsung kontrolü:', request.signal.aborted ? 'süre doldu' : 'bağlantı kurulamadı');
    }
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
