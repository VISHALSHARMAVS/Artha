export function resolveBusinessPhoneId(incoming: unknown, configured: string | null, additional: string): string | null {
  const allowed = new Set([configured, ...additional.split(',')].filter((value): value is string => typeof value === 'string' && /^\d+$/.test(value.trim())).map(value => value.trim()));
  if (incoming === undefined || incoming === null || incoming === '') return configured && allowed.has(configured) ? configured : null;
  return typeof incoming === 'string' && allowed.has(incoming) ? incoming : null;
}

export function retryableMetaFailure(httpStatus?: number, metaCode?: number): boolean {
  return httpStatus === undefined || httpStatus === 429 || httpStatus >= 500 || [4, 17, 130429, 131056].includes(metaCode ?? -1);
}
