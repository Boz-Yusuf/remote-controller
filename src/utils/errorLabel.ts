const SAFE_CODE = /^[\w.-]{1,64}$/;

/**
 * Hatanın loglanabilir özeti: adı ve varsa kodu. Hata metni token, adres veya cihaz kimliği
 * içerebildiği için loglanmaz.
 */
export function errorLabel(cause: unknown): string {
  if (!(cause instanceof Error)) return typeof cause;
  const { code } = cause as { code?: unknown };
  return typeof code === 'string' && SAFE_CODE.test(code) ? `${cause.name} (${code})` : cause.name;
}
