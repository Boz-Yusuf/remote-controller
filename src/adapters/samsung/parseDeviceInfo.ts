export type SamsungDeviceInfo = { id: string; name: string };

/** `/api/v2/` cevabını okur. Samsung TV değilse veya gerekli bir alan eksikse null döner. */
export function parseDeviceInfo(body: string): SamsungDeviceInfo | null {
  const device = readDevice(body);
  if (!device) return null;

  const { type } = device;
  const id = readText(device.id);
  const name = decodeEntities(readText(device.name));

  if (typeof type !== 'string' || !type.toLowerCase().includes('samsung')) return null;
  if (!id || !name) return null;
  return { id, name };
}

/** TV kapalı olduğunu söylüyorsa true döner. Bu bilgiyi vermeyen TV açık sayılır. */
export function isInStandby(body: string): boolean {
  return readText(readDevice(body)?.PowerState).toLowerCase() === 'standby';
}

function readDevice(body: string): Record<string, unknown> | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  return isRecord(value) && isRecord(value.device) ? value.device : null;
}

const entities: Record<string, string> = {
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
};

/** Monitör adı HTML kaçışlı gönderiyor: `43&quot; Smart Monitor`. */
function decodeEntities(text: string): string {
  return text.replace(/&(?:quot|apos|#39|lt|gt|amp);/g, (entity) => entities[entity] ?? entity);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
