import type { ReactNode } from 'react';
import type { ViewState } from '../components/ui/StateDisplay';

// The numeral slot of a tile. A value the server did not record, withheld or undefined is written out as a
// word in the same size as the unit line, never as a bar or a zero. The word is the state, so no colour is needed.
export function missingValue(word: string): ReactNode {
  return <span className="stat-missing">{word}</span>;
}

export function tileValue(raw: number | null | undefined, formatted: string, word = 'Not recorded'): ReactNode {
  return raw === null || raw === undefined || !Number.isFinite(raw) ? missingValue(word) : formatted;
}

// The word for a measure that has no number: withheld, undefined (no eligible events) or not recorded.
export function measureWord(measure: { suppressed?: boolean; denominator?: number } | undefined): string {
  if (measure?.suppressed) return 'Suppressed';
  if (measure?.denominator === 0) return 'Undefined';
  return 'Not recorded';
}

// Denied, malformed and unavailable reads are different failures; each keeps its own state word. A failure
// with data we already hold is stale, never a clean reading.
export function failureState(kind: string | undefined, hasData: boolean): ViewState {
  if (kind === 'denied') return 'denied';
  if (kind === 'malformed') return 'malformed';
  return hasData ? 'stale' : 'unavailable';
}
