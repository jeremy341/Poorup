import type { ReactNode } from 'react';
import { Tab, Tabs } from '../components/ui/Tabs';
import { StateDisplay } from '../components/ui/StateDisplay';
import { Skeleton, SkeletonTiles } from '../components/ui/Skeleton';
import { formatCount } from '../lib/format';
import type { AnalyticsBalance, DataState, RangeKey } from '../lib/types';

// Match health and Economy read the same rollup envelope. Their shared pieces live here so the two pages
// cannot drift apart on wording, suppression or the tab strip.
export interface Measure {
  value?: number | null;
  numerator?: number;
  denominator?: number;
  observations?: number;
  sampleSize?: number;
  suppressed?: boolean;
  suppressionReason?: string;
  // Optional: the server's own definition of the rate. The literal fallbacks in the pages apply only without one.
  definition?: string;
}

export function readFirstBreakdown<T>(data: AnalyticsBalance): T | undefined {
  const first: unknown = data.breakdowns?.[0];
  return first && typeof first === 'object' ? first as T : undefined;
}

export function asCount(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

// A rate with no eligible events is undefined (empty), not a measured 0%. A rate the server withheld is
// suppressed, not zero. Anything absent is unobserved.
export function measureState(measure: Measure | undefined): DataState {
  if (!measure) return 'unobserved';
  if (measure.suppressed) return 'suppressed';
  const value = asCount(measure.value);
  if (value === undefined) return measure.denominator === 0 ? 'empty' : 'unobserved';
  return 'zero';
}

export function measureFootnote(measure: Measure | undefined): string | undefined {
  if (!measure) return undefined;
  if (measure.suppressed) return `Withheld for privacy (${measure.suppressionReason ?? 'minimum cohort'}).`;
  const numerator = asCount(measure.numerator);
  const denominator = asCount(measure.denominator ?? measure.observations);
  if (denominator === 0) return 'No eligible matches in this window, so the rate is undefined rather than 0%.';
  if (numerator !== undefined && denominator !== undefined) {
    return `${formatCount(numerator)} / ${formatCount(denominator)} using the recorded denominator.`;
  }
  return undefined;
}

// The server's definition wins. The literal is only what the desk says when the server says nothing.
export function definitionFor(measure: Measure | undefined, fallback: string): string {
  return measure?.definition ?? fallback;
}

export function AnalyticsTabs({ range }: { range: RangeKey }) {
  return (
    <Tabs label="Analytics sections">
      <Tab to={`/analytics/match-health?range=${range}`}>Match health</Tab>
      <Tab to={`/analytics/economy?range=${range}`}>Economy</Tab>
    </Tabs>
  );
}

// Rollup-level notices, one line each. A suppression count is shown here only when the page has no privacy
// panel of its own; otherwise the count lives in that panel and is said once.
export function RollupNotices({ data, suppressionInPanel = false }: { data: AnalyticsBalance; suppressionInPanel?: boolean }) {
  const quality = data.dataQuality;
  const suppression = data.suppression;
  const minimum = asCount(suppression?.minimumCohort);
  // One suppression notice carries both counts, so a withheld cohort and a withheld panel are not said twice.
  const suppressedPanels = asCount(suppression?.suppressedPanels) ?? 0;
  const cohorts = asCount(quality?.suppressionCount) ?? 0;
  const withheld: string[] = [];
  if (cohorts > 0) withheld.push(`${formatCount(cohorts)} ${cohorts === 1 ? 'low-count cohort' : 'low-count cohorts'}`);
  if (suppressedPanels > 0) withheld.push(`${formatCount(suppressedPanels)} ${suppressedPanels === 1 ? 'panel' : 'panels'}`);
  return (
    <>
      {quality?.empty ? <StateDisplay compact state="empty" detail="No matches recorded yet." /> : null}
      {quality?.stale ? <StateDisplay compact state="stale" detail="The last recorded window is quiet. Live counters outside analytics may still be current." /> : null}
      {asCount(quality?.pendingWrites) ? (
        <StateDisplay compact state="partial" detail={`${formatCount(quality?.pendingWrites)} rollup writes are pending, so these figures may be incomplete.`} />
      ) : null}
      {!suppressionInPanel && withheld.length > 0 ? (
        <StateDisplay compact state="suppressed" detail={`${withheld.join(' and ')} withheld${minimum === undefined ? '' : ` (minimum cohort ${formatCount(minimum)})`}.`} />
      ) : null}
    </>
  );
}

const TILE_GRID: Record<number, string> = { 2: 'tile-grid', 4: 'tile-grid--four', 5: 'tile-grid--five', 6: 'tile-grid--six' };

// Skeleton blocks at the footprint of a loaded analytics page: a chart block, then one row per tile group.
export function AnalyticsFootprint({ groups }: { groups: number[] }) {
  return (
    <div className="section-block" aria-hidden="true">
      <Skeleton className="skeleton--panel" style={{ minHeight: 140 }} />
      {groups.map((count, index) => <SkeletonTiles key={index} className={TILE_GRID[count]} count={count} />)}
    </div>
  );
}

// A section: a title, a muted note aligned to the right, and content 12px below.
export function DeskSection({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="section-block" aria-labelledby={id}>
      <div className="section-head">
        <h2 className="section-title" id={id}>{title}</h2>
        {note ? <p className="section-description">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}
