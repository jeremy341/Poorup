import { useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router';
import type { ReactNode } from 'react';
import { Tab, Tabs } from '../components/ui/Tabs';
import { StateDisplay } from '../components/ui/StateDisplay';
import { Skeleton, SkeletonTiles } from '../components/ui/Skeleton';
import { formatCount, formatSeconds, formatUtc } from '../lib/format';
import type { AnalyticsBalance, ApiFailure, DataState, RangeKey, RateMeasure } from '../lib/types';
import { SectionCard } from '../components/ui/Panel';
import { DefinitionGrid } from '../components/ui/Layout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Database } from 'lucide-react';

import { api } from '../lib/api';
import { readRange } from '../lib/ranges';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';

function paramsWithRange(params: URLSearchParams, range: RangeKey): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set('range', range);
  return next;
}

export function useAnalyticsRollup(tab: 'match-health' | 'economy') {
  const [params, setParams] = useSearchParams();
  const rawRange = params.get('range');
  const range = readRange(rawRange);
  useEffect(() => {
    // Keep a hand-edited or retired range from lingering in the URL.
    if (rawRange !== null && rawRange !== range) {
      setParams(previous => paramsWithRange(previous, range), { replace: true });
    }
  }, [rawRange, range, setParams]);

  const select = (next: RangeKey) => setParams(previous => paramsWithRange(previous, next));
  const load = useCallback((signal: AbortSignal) => api.balance(tab, range, signal), [tab, range]);
  const balance = useAdminResource(load, 60_000);
  const data = balance.result.data;
  const failure = balance.result.status === 'failure' ? balance.result.error : null;
  const stale = failure !== null || data?.dataQuality?.stale === true;
  useShellStatus({ iso: balance.updatedAt, refreshing: balance.refreshing, stale, refresh: balance.refresh });

  return { range, select, balance, data, failure, stale };
}

import { failureCopy } from '../lib/failure';
import { failureState } from './tileValue';

export function RollupTimestamp({ value }: { value: string | undefined }) {
  return value ? <span className="verdict-meta">Rollup generated {formatUtc(value)}</span> : null;
}

export function RollupLoadState({ status, failure, hasSnapshot, label, groups }: {
  status: 'loading' | 'success' | 'failure'; failure: ApiFailure | null; hasSnapshot: boolean; label: string; groups: number[];
}) {
  if (status === 'loading' && !hasSnapshot) {
    return <><StateDisplay state="loading" /><AnalyticsFootprint groups={groups} /></>;
  }
  if (!failure) return null;
  const copy = failureCopy(failure, label);
  return (
    <StateDisplay state={failureState(failure.kind, hasSnapshot)} {...copy}
      detail={hasSnapshot ? 'Showing the last good snapshot while the live refresh is failing.' : copy.detail} />
  );
}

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
function withheldCount(count: number | undefined, singular: string): string {
  if (!count || count <= 0) return '';
  return `${formatCount(count)} ${singular}${count === 1 ? '' : 's'}`;
}

function withholdCopy(data: AnalyticsBalance): string {
  const minimum = asCount(data.suppression?.minimumCohort);
  const withheld = [
    withheldCount(asCount(data.dataQuality?.suppressionCount), 'low-count cohort'),
    withheldCount(asCount(data.suppression?.suppressedPanels), 'panel'),
  ].filter(Boolean);
  if (!withheld.length) return '';
  const cohort = minimum === undefined ? '' : ` (minimum cohort ${formatCount(minimum)})`;
  return `${withheld.join(' and ')} withheld${cohort}.`;
}

export function RollupNotices({ data, suppressionInPanel = false }: { data: AnalyticsBalance; suppressionInPanel?: boolean }) {
  const quality = data.dataQuality;
  const withheld = suppressionInPanel ? '' : withholdCopy(data);
  const pendingWrites = asCount(quality?.pendingWrites);
  return (
    <>
      {quality?.empty ? <StateDisplay compact state="empty" detail="No matches recorded yet." /> : null}
      {quality?.stale ? <StateDisplay compact state="stale" detail="The last recorded window is quiet. Live counters outside analytics may still be current." /> : null}
      {pendingWrites ? (
        <StateDisplay compact state="partial" detail={`${formatCount(pendingWrites)} rollup writes are pending, so these figures may be incomplete.`} />
      ) : null}
      {withheld ? (
        <StateDisplay compact state="suppressed" detail={withheld} />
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

// A second tab of the same rollup, for a table below the headline numbers. It never drives the shell status:
// the page's own tab does. `rows` is empty unless the server sent a `rows` list.
export function useAnalyticsRows<Row>(tab: 'rulesets' | 'events', range: RangeKey): { rows: Row[]; status: 'loading' | 'success' | 'failure' } {
  const load = useCallback((signal: AbortSignal) => api.balance(tab, range, signal), [tab, range]);
  const { result } = useAdminResource(load, 60_000);
  const rows = result.data ? readFirstBreakdown<{ rows?: unknown }>(result.data)?.rows : undefined;
  return { rows: Array.isArray(rows) ? rows as Row[] : [], status: result.status };
}

// A table cell for a server rate: withheld, undefined and missing stay distinct words, never 0.
export function measureCell(measure: RateMeasure | undefined, format: (value: number) => string): string {
  if (measure?.suppressed) return 'Suppressed';
  const value = asCount(measure?.value);
  if (value !== undefined) return format(value);
  return measure?.denominator === 0 ? 'Undefined' : 'Not recorded';
}

// The server's account of the rollup behind the page. A field it did not send reads "Not recorded".
export function DataQualityCard({ data, extra = [] }: { data: AnalyticsBalance; extra?: ReadonlyArray<{ term: string; value: ReactNode }> }) {
  const quality = data.dataQuality;
  const count = (value: number | undefined) => asCount(value) === undefined ? undefined : formatCount(value);
  const state = quality?.stale ? 'stale' : quality?.empty ? 'unknown' : quality?.fresh ? 'fresh' : 'unknown';
  const label = quality?.stale ? 'Stale' : quality?.empty ? 'Empty' : quality?.fresh ? 'Fresh' : 'Not reported';
  return (
    <SectionCard title="Data quality" icon={Database} actions={<StatusBadge state={state} label={label} />}>
      <DefinitionGrid layout="rows" items={[
        { term: 'Rollup lag', value: asCount(quality?.lagSeconds) === undefined ? undefined : formatSeconds(quality?.lagSeconds) },
        { term: 'Pending writes', value: count(quality?.pendingWrites) },
        { term: 'Rejected events', value: count(quality?.rejectedEvents) },
        { term: 'Schema version', value: count(quality?.schemaVersion) },
        ...extra,
      ]} />
    </SectionCard>
  );
}
