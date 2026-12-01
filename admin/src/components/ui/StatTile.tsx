import type { ReactNode } from 'react';
import type { DataState } from '../../lib/types';
import { cn } from './cn';

interface StatTileProps {
  id: string;
  label: string;
  value: ReactNode;
  unit?: string;
  state?: DataState;
  sampleSize?: number;
  definition?: string;
  footnote?: string;
  comparison?: { value: number; delta: number; period: string };
  className?: string;
  // Pages that write the missing state into the numeral slot turn the corner flag off, so it is not said twice.
  flag?: boolean;
}

// Pages format values before they reach a tile, so a missing value arrives as null, undefined or the
// dash the formatters print. All three mean "not recorded", never a measured zero.
function isUnrecorded(value: ReactNode): boolean {
  return value === null || value === undefined || value === '—';
}

// Every tile has the same three rows: label, value and a sub-block that always renders, so tiles in a
// row line up and an empty tile never collapses. The sample count sits at the top right.
export function StatTile({
  id, label, value, unit, state, sampleSize, definition, footnote, comparison, className, flag = true,
}: StatTileProps) {
  const resolved: DataState = state ?? (isUnrecorded(value) ? 'unobserved' : 'zero');
  const lines = [
    comparison ? `${comparison.delta >= 0 ? '+' : ''}${comparison.delta} vs ${comparison.period} (${comparison.value})` : null,
    definition ?? null,
    footnote ?? null,
  ].filter((line): line is string => Boolean(line));
  const showSample = typeof sampleSize === 'number' && resolved !== 'unobserved' && resolved !== 'stale' && resolved !== 'unavailable';
  return (
    <article className={cn('stat-tile', className)} data-testid="stat-tile" data-metric={id} data-state={resolved}>
      <div className="stat-top">
        <p className="stat-label">{label}</p>
        {flag && resolved === 'unobserved' ? <span className="stat-flag">not recorded</span> : null}
        {resolved === 'stale' ? <span className="stat-flag stat-flag--warn">stale</span> : null}
        {resolved === 'unavailable' ? <span className="stat-flag stat-flag--bad">unavailable</span> : null}
        {showSample ? <span className="stat-flag">{sampleSize} samples</span> : null}
      </div>
      <p className="stat-value">
        {value ?? '—'}
        {unit ? <span className="stat-unit">{unit}</span> : null}
      </p>
      <div className="stat-sub">
        {lines.length ? lines.map(line => <span className="stat-line" key={line}>{line}</span>) : <span className="stat-line">&nbsp;</span>}
      </div>
    </article>
  );
}
