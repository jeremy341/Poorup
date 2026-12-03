// Shared bounds and UTC bucketing used by persisted analytics rollups.
export function finite(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
export function boundedNumber(value: unknown, max = 1_000_000_000): number {
  return Math.max(-max, Math.min(max, finite(value)));
}
export function boundedLimit(value: unknown, fallback: number, max: number): number {
  return Math.max(1, Math.min(max, Math.floor(finite(value, fallback))));
}
export function cleanDimension(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  const cleaned = String(value).trim().replace(/[|\u0000-\u001f]/gu, '').slice(0, 80);
  return cleaned === '__proto__' ? fallback : cleaned || fallback;
}
export function integerDimension(value: unknown, fallback = 0): number {
  return Math.max(0, Math.min(1_000_000, Math.floor(finite(value, fallback))));
}
export function parseDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date;
}
export function timestamp(now: () => unknown, value = now()): string {
  const date = parseDate(value);
  return date ? date.toISOString() : new Date(0).toISOString();
}
export function bucketFor(value: unknown): string {
  const date = new Date((parseDate(value) || new Date(0)).getTime());
  date.setUTCMinutes(0, 0, 0);
  return date.toISOString();
}
export function bucketTime(key: unknown): number {
  const date = parseDate(key);
  return date ? date.getTime() : 0;
}
