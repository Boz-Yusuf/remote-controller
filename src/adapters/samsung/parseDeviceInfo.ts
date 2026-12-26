export type SamsungDeviceInfo = { id: string; name: string };

/** `/api/v2/` cevabını okur. Samsung TV değilse veya gerekli bir alan eksikse null döner. */
export function parseDeviceInfo(body: string): SamsungDeviceInfo | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }

  if (!isRecord(value) || !isRecord(value.device)) return null;

  const { type } = value.device;
  const id = readText(value.device.id);
  const name = decodeEntities(readText(value.device.name));

  if (typeof type !== 'string' || !type.toLowerCase().includes('samsung')) return null;
  if (!id || !name) return null;
  return { id, name };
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
