export type LocalIpCheck = 'valid' | 'invalid' | 'notLocal';

const OCTET = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${OCTET}\\.${OCTET}\\.${OCTET}\\.${OCTET}$`);

/** Bazı sayısal klavyelerde nokta yerine virgül bulunur. */
export function normalizeIpInput(text: string): string {
  return text.replace(/,/g, '.').trim();
}

/** Yalnızca özel ağ aralıkları yereldir: 10.x, 172.16-31.x, 192.168.x */
export function checkLocalIp(ip: string): LocalIpCheck {
  const match = IPV4.exec(ip);
  if (!match) return 'invalid';

  const first = Number(match[1]);
  const second = Number(match[2]);
  const isLocal =
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168);

  return isLocal ? 'valid' : 'notLocal';
}
