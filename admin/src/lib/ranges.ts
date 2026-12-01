import type { RangeKey } from './types';

// The one list of analytics windows. Every page with a range control reads and writes these keys and labels.
export const RANGE_OPTIONS: ReadonlyArray<{ key: RangeKey; label: string }> = [
  { key: 'hour', label: '1H' },
  { key: 'day', label: '24H' },
  { key: 'week', label: '7D' },
  { key: 'month', label: '30D' },
];

const RANGE_KEYS = new Set<string>(RANGE_OPTIONS.map(option => option.key));

// Values are checked against the allowlist, so a retired or hand-edited range is never forwarded to the API.
export function readRange(raw: string | null | undefined): RangeKey {
  return raw !== null && raw !== undefined && RANGE_KEYS.has(raw) ? raw as RangeKey : 'day';
}
