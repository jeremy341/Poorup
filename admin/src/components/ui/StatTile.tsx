import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { DataState } from '../../lib/types';
import { cn } from './cn';
import { Metric } from './Metric';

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
  // Optional sparkline slot and glyph, passed to Metric.
  spark?: ReactNode;
  icon?: LucideIcon;
}

// Pages format values before they reach a tile, so a missing value arrives as null, undefined or the
// dash the formatters print. All three mean "not recorded", never a measured zero.
function isUnrecorded(value: ReactNode): boolean {
  return value === null || value === undefined || value === '—';
}

function comparisonCopy(comparison: NonNullable<StatTileProps['comparison']>): string {
  const sign = comparison.delta >= 0 ? '+' : '';
  return `${sign}${comparison.delta} vs ${comparison.period} (${comparison.value})`;
}

function StatFlags({ state, flag, sampleSize }: { state: DataState; flag: boolean; sampleSize?: number }) {
  if (state === 'unobserved') return flag ? <span className="stat-flag">not recorded</span> : null;
  if (state === 'stale') return <span className="stat-flag stat-flag--warn">stale</span>;
  if (state === 'unavailable') return <span className="stat-flag stat-flag--bad">unavailable</span>;
  return typeof sampleSize === 'number' ? <span className="stat-flag">{sampleSize} samples</span> : null;
}

function StatDetails({ comparison, definition, footnote }: Pick<StatTileProps, 'comparison' | 'definition' | 'footnote'>) {
  const lines = [
    comparison ? comparisonCopy(comparison) : null,
    definition ?? null,
    footnote ?? null,
  ].filter((line): line is string => Boolean(line));
  return (
    <>
      {lines.length ? lines.map(line => <span className="stat-line" key={line}>{line}</span>) : <span className="stat-line">&nbsp;</span>}
    </>
  );
}

// Every tile has the same three rows: label, value and a sub-block that always renders, so tiles in a
// row line up and an empty tile never collapses. The sample count sits at the top right.
export function StatTile({
  id, label, value, unit, state, sampleSize, definition, footnote, comparison, className, flag = true, spark, icon,
}: StatTileProps) {
  const resolved: DataState = state ?? (isUnrecorded(value) ? 'unobserved' : 'zero');
  return (
    <Metric
      className={cn(resolved === 'unobserved' && 'stat-tile--empty', className)}
      data-testid="stat-tile"
      data-metric={id}
      data-state={resolved}
      label={label}
      value={value ?? '—'}
      unit={unit}
      icon={icon}
      spark={spark}
      tone={resolved === 'unavailable' ? 'bad' : resolved === 'stale' ? 'warn' : 'default'}
      flag={<StatFlags state={resolved} flag={flag} sampleSize={sampleSize} />}
      detail={<StatDetails comparison={comparison} definition={definition} footnote={footnote} />}
    />
  );
}
