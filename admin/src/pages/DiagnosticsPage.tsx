import type { ReactNode } from 'react';
import { useCallback } from 'react';
import { DataTable, type Column } from '../components/ui/DataTable';
import { Disclosure } from '../components/ui/Disclosure';
import { EmptyState } from '../components/ui/EmptyState';
import { DefinitionGrid, Grid } from '../components/ui/Layout';
import { PageHeader } from '../components/ui/PageHeader';
import { SectionCard } from '../components/ui/Panel';
import { StatTile } from '../components/ui/StatTile';
import { StateDisplay } from '../components/ui/StateDisplay';
import { StatusBadge } from '../components/ui/StatusBadge';
import { cn } from '../components/ui/cn';
import { request } from '../lib/api';
import { useShellStatus } from '../shell/AppShell';
import { formatCount, formatRelative, formatSeconds, formatUptime, formatUtc, labelForState } from '../lib/format';
import { isOlderThan } from '../lib/freshness';
import { useAdminResource } from '../lib/useAdminResource';
import type { LoadResult } from '../lib/types';
import { DeniedGate, PanelNotice, SkeletonBlock, isDenied, isStaleSnapshot } from './pageStates';
import { Button } from '../components/ui/Button';
import { tileValue } from './tileValue';
import './desk-pages.css';
import './ops-pages.css';

type WindowKey = '1h' | '24h' | 'processLifetime';
type Counts = Record<WindowKey, number | null>;
interface HistoryEvent { at: string; releaseId: string; mode: string }
interface Sample extends HistoryEvent { state: string | null; checks: Record<string, string | null> }
interface Marker extends HistoryEvent { kind: string }
interface History { capacity: number; sampleIntervalMs: number; processStartedAt: string | null; samples?: Sample[]; markers?: Marker[] }
interface Limiter { limiter: string; family: string; label: string; rejections: Counts }
interface Limits { uptimeSeconds?: number | null; windowCoverageSeconds?: Record<'1h' | '24h', number>; limiters?: Limiter[]; totals?: Counts }
interface Pipeline { pipelineHealth: string; rollupLagSeconds: number | null; lastGameplayActivityAt: string | null; rollup: { loaded: boolean; fresh: boolean | null; empty: boolean | null; pendingWrites: number | null; rejectedEvents: number | null; oldestAt: string | null } }
type TimelineRow = { at: string; event: string; state: string | null; releaseId: string; mode: string; key: string };
type FamilyRow = { family: string; counts: Counts };

const POLL_MS = 60_000;
const loadHistory = (signal: AbortSignal) => request<History>('/admin/ops/health-history', { signal });
const loadLimits = (signal: AbortSignal) => request<Limits>('/admin/ops/rate-limits', { signal });
const loadPipeline = (signal: AbortSignal) => request<Pipeline>('/admin/ops/analytics-pipeline', { signal });
const windows: WindowKey[] = ['1h', '24h', 'processLifetime'];
const WINDOW_SECONDS: Record<'1h' | '24h', number> = { '1h': 3_600, '24h': 86_400 };
const CHECK_NAMES: Record<string, string> = { mode: 'Release mode', stores: 'Stores', backup: 'Backups', analyticsRollup: 'Analytics rollup' };
type CellState = 'ok' | 'warn' | 'fail' | 'unknown';
const CELL_WORDS: Record<CellState, string> = { ok: 'OK', warn: 'Warning', fail: 'Failing', unknown: 'No reading' };

// The server records ok, warn or fail, and null when a check could not be measured.
function cellState(state: string | null | undefined): CellState {
  if (state === 'ok' || state === 'healthy') return 'ok';
  if (state === 'warn' || state === 'degraded') return 'warn';
  if (state === 'fail' || state === 'bad' || state === 'down') return 'fail';
  return 'unknown';
}

const BADGE_STATE: Record<CellState, string> = { ok: 'ok', warn: 'warn', fail: 'bad', unknown: 'unknown' };

function StateBadge({ state }: { state: string | null | undefined }) {
  const cell = cellState(state);
  return <StatusBadge state={BADGE_STATE[cell]} label={CELL_WORDS[cell]} />;
}

function byTime<T extends { at: string }>(rows: T[]): T[] {
  return [...rows].sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
}

function timeline(history: History): TimelineRow[] {
  return byTime([
    ...(history.samples ?? []).map((sample, index) => ({ ...sample, event: 'Sample', key: `sample-${index}` })),
    ...(history.markers ?? []).map((marker, index) => ({ ...marker, event: marker.kind.replaceAll('-', ' '), state: null, key: `marker-${index}` })),
  ]);
}

function recorded(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

// Counts are summed per family. A family with any unrecorded limiter is unrecorded as a whole, never a partial zero.
function sumCounts(rows: Limiter[], window: WindowKey): number | null {
  let total = 0;
  for (const row of rows) {
    const count = recorded(row.rejections?.[window]);
    if (count === null) return null;
    total += count;
  }
  return total;
}

function families(limiters: Limiter[]): FamilyRow[] {
  const grouped = new Map<string, Limiter[]>();
  for (const row of limiters) grouped.set(row.family, [...(grouped.get(row.family) ?? []), row]);
  return [...grouped].map(([family, rows]) => ({
    family,
    counts: { '1h': sumCounts(rows, '1h'), '24h': sumCounts(rows, '24h'), processLifetime: sumCounts(rows, 'processLifetime') },
  }));
}

// A measured zero is a number. A value the server did not report says so in words, so it never reads as zero.
function reading(value: number | null | undefined): ReactNode {
  const number = recorded(value);
  if (number === null) return <span className="reading-missing">Not recorded</span>;
  return <span className="reading-value">{formatCount(number)}</span>;
}

function coverageNote(seconds: number | undefined, window: '1h' | '24h'): ReactNode {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return <span className="reading-missing">Not recorded</span>;
  const partial = seconds < WINDOW_SECONDS[window];
  return partial
    ? <StatusBadge state="partial" label={`Partial: ${formatSeconds(seconds)} of ${window}`} />
    : <span className="reading-value">Full {window} window</span>;
}

const historyColumns: Column<TimelineRow>[] = [
  { key: 'at', header: 'Time (UTC)', render: row => formatUtc(row.at) },
  { key: 'event', header: 'Event', render: row => row.event },
  { key: 'state', header: 'Readiness', render: row => row.event === 'Sample' ? <StateBadge state={row.state} /> : <span className="reading-missing">No reading</span> },
  { key: 'release', header: 'Release', render: row => row.releaseId },
  { key: 'mode', header: 'Mode', render: row => row.mode },
];

function countColumns<T>(read: (row: T, window: WindowKey) => number | null | undefined): Column<T>[] {
  return windows.map(window => ({
    key: window,
    header: window === 'processLifetime' ? 'Since start' : window,
    align: 'right' as const,
    sortValue: (row: T) => recorded(read(row, window)),
    render: (row: T) => reading(read(row, window)),
  }));
}

const familyColumns: Column<FamilyRow>[] = [
  { key: 'family', header: 'Family', sortValue: row => row.family, render: row => row.family },
  ...countColumns<FamilyRow>((row, window) => row.counts[window]),
];
const limiterColumns: Column<Limiter>[] = [
  { key: 'label', header: 'Limiter', sortValue: row => row.label, render: row => <><span className="cell-primary">{row.label}</span><span className="cell-sub">{row.family}</span></> },
  ...countColumns<Limiter>((row, window) => row.rejections?.[window]),
];

interface StripRow { id: string; name: string; states: CellState[] }

function stripRows(samples: Sample[]): StripRow[] {
  const ids = [...new Set(samples.flatMap(sample => Object.keys(sample.checks ?? {})))];
  return [
    { id: 'overall', name: 'Overall', states: samples.map(sample => cellState(sample.state)) },
    ...ids.map(id => ({ id, name: CHECK_NAMES[id] ?? labelForState(id), states: samples.map(sample => cellState(sample.checks?.[id])) })),
  ];
}

function stripSummary(states: CellState[]): string {
  const latest = CELL_WORDS[states[states.length - 1] ?? 'unknown'];
  const trouble = states.filter(state => state === 'warn' || state === 'fail').length;
  return `Latest ${latest}, ${trouble ? `${trouble} of ${states.length} not OK` : `no problems in ${states.length}`}`;
}

// One cell per sample, oldest first. Each row also states its reading in words.
function ReadinessStrip({ samples }: { samples: Sample[] }) {
  if (!samples.length) return null;
  const ordered = byTime(samples);
  return (
    <div className="state-strip">
      {stripRows(ordered).map(row => (
        <div className="state-row" key={row.id}>
          <span className="state-row-name">{row.name}</span>
          <span className="state-cells" aria-hidden="true">
            {row.states.map((state, index) => <span key={`${row.id}-${ordered[index]?.at ?? index}`} className={`state-cell state-cell--${state}`} />)}
          </span>
          <span className="state-row-summary">{stripSummary(row.states)}</span>
        </div>
      ))}
      <p className="ops-note">{formatUtc(ordered[0]?.at)} to {formatUtc(ordered[ordered.length - 1]?.at)}, oldest first.</p>
      <ul className="state-legend">
        {(Object.keys(CELL_WORDS) as CellState[]).map(state => (
          <li key={state}><span className={`state-cell state-cell--${state}`} aria-hidden="true" />{CELL_WORDS[state]}</li>
        ))}
      </ul>
    </div>
  );
}

function ReadinessCard({ history }: { history: ReturnType<typeof useAdminResource<History>> }) {
  const data = history.result.data;
  const valid = data && Array.isArray(data.samples) && Array.isArray(data.markers);
  const rows = valid ? timeline(data) : [];
  return (
    <SectionCard title="Readiness timeline" busy={history.refreshing}
      description="Samples and markers kept by this process. A restart clears them; gaps are not filled in.">
      <PanelNotice result={history.result} refresh={history.refresh} />
      {!data ? <SkeletonBlock rows={4} /> : null}
      {data && !valid ? <StateDisplay state="malformed" /> : null}
      {valid && !rows.length ? (
        <EmptyState title="No samples or markers recorded yet" description="The first sample appears after one sample interval." />
      ) : null}
      {valid && rows.length ? (
        <>
          <ReadinessStrip samples={data.samples ?? []} />
          <Disclosure summary="Samples and markers" meta={`Rows: ${formatCount(rows.length)}, holds ${formatCount(data.capacity)} samples`} defaultOpen={rows.length <= 12}>
            <DataTable caption="Readiness timeline" dense rows={rows} columns={historyColumns} rowKey={row => row.key} />
          </Disclosure>
        </>
      ) : null}
    </SectionCard>
  );
}

function RateLimitCard({ limits }: { limits: ReturnType<typeof useAdminResource<Limits>> }) {
  const data = limits.result.data;
  const coverage = data?.windowCoverageSeconds;
  const limiters = Array.isArray(data?.limiters) ? data.limiters : null;
  return (
    <SectionCard title="Rate-limit rejections" busy={limits.refreshing}
      description="Refused requests only. Accepted requests are not counted, so there is no rate.">
      <PanelNotice result={limits.result} refresh={limits.refresh} />
      {!data ? <SkeletonBlock rows={3} /> : null}
      {data && !limiters ? <StateDisplay state="malformed" /> : null}
      {limiters ? (
        <>
          <DefinitionGrid items={[
            { term: 'Coverage, 1h', value: coverageNote(coverage?.['1h'], '1h') },
            { term: 'Coverage, 24h', value: coverageNote(coverage?.['24h'], '24h') },
          ]} />
          <DataTable caption="Rejections by family" dense rows={families(limiters)} columns={familyColumns} rowKey={row => row.family}
            emptyState={<EmptyState title="No limiter reported" description="The server did not list any rate limiter." />} />
          {limiters.length ? (
            <Disclosure summary="By limiter" meta={`${formatCount(limiters.length)} limiters`}>
              <DataTable caption="Rejections by limiter" dense rows={limiters} columns={limiterColumns} rowKey={row => `${row.limiter}:${row.family}`} />
            </Disclosure>
          ) : null}
        </>
      ) : null}
    </SectionCard>
  );
}

function yesNo(value: boolean | null | undefined): string | null {
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : null;
}

function freshnessBadge(fresh: boolean | null) {
  if (fresh === true) return <StatusBadge state="fresh" label="Fresh" />;
  if (fresh === false) return <StatusBadge state="stale" label="Stale" />;
  return <StatusBadge state="unknown" label="Not reported" />;
}

function PipelineFacts({ pipeline }: { pipeline: Pipeline }) {
  const { rollup } = pipeline;
  const partial = rollup.loaded && [rollup.pendingWrites, rollup.rejectedEvents, pipeline.rollupLagSeconds].some(value => value === null || value === undefined);
  return (
    <div className="pipeline-groups">
      <section className="subsection">
        <h3 className="subsection-title">Pipeline health</h3>
        <div><StatusBadge state={pipeline.pipelineHealth} /></div>
        <p className="subsection-note">Whether it is running. Lag says how current the data is.</p>
      </section>
      <section className="subsection">
        <h3 className="subsection-title">Rollup freshness and lag</h3>
        {partial ? <div><StatusBadge state="partial" label="Partial: some counters not recorded" /></div> : null}
        <DefinitionGrid layout="rows" items={[
          { term: 'Rollup loaded', value: yesNo(rollup.loaded) },
          { term: 'Freshness', value: freshnessBadge(rollup.fresh) },
          { term: 'Rollup lag', value: recorded(pipeline.rollupLagSeconds) === null ? null : <span className="reading-value">{formatSeconds(pipeline.rollupLagSeconds)}</span> },
          { term: 'Pending writes', value: reading(rollup.pendingWrites) },
          { term: 'Rejected events', value: reading(rollup.rejectedEvents) },
          { term: 'Holds data', value: typeof rollup.empty === 'boolean' ? (rollup.empty ? 'No' : 'Yes') : null },
        ]} />
      </section>
      <section className="subsection">
        <h3 className="subsection-title">Gameplay activity</h3>
        <DefinitionGrid layout="rows" items={[
          {
            term: 'Last gameplay activity',
            value: pipeline.lastGameplayActivityAt ? formatUtc(pipeline.lastGameplayActivityAt) : <span className="reading-missing">No activity recorded</span>,
            detail: pipeline.lastGameplayActivityAt ? formatRelative(pipeline.lastGameplayActivityAt) : undefined,
          },
          { term: 'Oldest rollup bucket', value: rollup.oldestAt ? formatUtc(rollup.oldestAt) : null },
        ]} />
      </section>
    </div>
  );
}

function Summary({ history, limits, pipeline }: { history?: History; limits?: Limits; pipeline?: Pipeline }) {
  const latest = history?.samples ? byTime(history.samples).at(-1) : undefined;
  const hour = recorded(limits?.totals?.['1h']) ?? (limits?.limiters ? sumCounts(limits.limiters, '1h') : null);
  const lag = recorded(pipeline?.rollupLagSeconds);
  const rejected = recorded(pipeline?.rollup?.rejectedEvents);
  return (
    <div className="tile-grid--four">
      <StatTile id="latest-readiness" label="Latest readiness sample" flag={false}
        value={latest ? CELL_WORDS[cellState(latest.state)] : tileValue(null, '')}
        state={latest ? 'zero' : 'unobserved'} footnote={latest ? formatUtc(latest.at) : undefined} />
      <StatTile id="rate-rejections-hour" label="Rejections, last hour" flag={false}
        value={tileValue(hour, formatCount(hour))} state={hour === null ? 'unobserved' : 'zero'} footnote="All rate limiters." />
      <StatTile id="rollup-lag" label="Rollup lag" flag={false}
        value={tileValue(lag, formatSeconds(lag))} state={lag === null ? 'unobserved' : 'zero'} footnote="Since the newest gameplay bucket." />
      <StatTile id="rejected-events" label="Rejected events" flag={false}
        value={tileValue(rejected, formatCount(rejected))} state={rejected === null ? 'unobserved' : 'zero'} footnote="Refused by the analytics rollup." />
    </div>
  );
}

function HeaderMeta({ history, limits }: { history?: History; limits?: Limits }) {
  return (
    <>
      <span className="reading-missing">Counts since start reset when the server restarts</span>
      {history?.processStartedAt ? <span className="verdict-meta">Process started {formatUtc(history.processStartedAt)}</span> : null}
      {recorded(limits?.uptimeSeconds) !== null ? <span className="verdict-meta">Uptime {formatUptime(limits?.uptimeSeconds)}</span> : null}
      {history?.sampleIntervalMs ? <span className="verdict-meta">Sampled every {formatSeconds(history.sampleIntervalMs / 1000)}</span> : null}
    </>
  );
}

export function DiagnosticsPage() {
  const history = useAdminResource(loadHistory, POLL_MS);
  const limits = useAdminResource(loadLimits, POLL_MS);
  const pipeline = useAdminResource(loadPipeline, POLL_MS);
  const historyData = history.result.data;
  const limitData = limits.result.data;
  const pipelineData = pipeline.result.data;
  const refreshHistory = history.refresh;
  const refreshLimits = limits.refresh;
  const refreshPipeline = pipeline.refresh;
  const refresh = useCallback(() => {
    refreshHistory();
    refreshLimits();
    refreshPipeline();
  }, [refreshHistory, refreshLimits, refreshPipeline]);
  const timestamps = [history.updatedAt, limits.updatedAt, pipeline.updatedAt];
  const oldest = timestamps.every(Boolean) ? [...timestamps].sort()[0] ?? null : null;
  const results: LoadResult<unknown>[] = [history.result, limits.result, pipeline.result];
  const stale = results.some(result => isStaleSnapshot(result)) || isOlderThan(oldest, POLL_MS * 2);
  useShellStatus({ iso: oldest, refreshing: history.refreshing || limits.refreshing || pipeline.refreshing, stale, refresh });

  const denied = results.some(result => isDenied(result));
  const header = <PageHeader title="Diagnostics" description="Readiness, rate limits and the analytics pipeline."
    meta={denied ? undefined : <HeaderMeta history={historyData} limits={limitData} />} />;
  if (denied) {
    return <div className="page-stack">{header}<DeniedGate refresh={refresh} /></div>;
  }

  // One notice for the whole page: which reads failed, and that the values below are the last good readings.
  const staleReads = results.filter(result => isStaleSnapshot(result));
  const staleMessages = [...new Set(results.map(result => (result.status === 'failure' ? result.error.message : '')).filter(Boolean))];
  return (
    <div className={cn('page-stack', stale && 'is-stale')}>
      {header}
      {staleReads.length ? (
        <StateDisplay
          state="stale"
          title="Showing the last successful read"
          detail={`${staleReads.length} of ${results.length} reads failed. Values below are the last good readings.${staleMessages.length ? ` ${staleMessages.join(' ')}` : ''}`}
          action={<Button variant="secondary" size="small" onClick={refresh}>Retry</Button>}
        />
      ) : null}
      <Summary history={historyData} limits={limitData} pipeline={pipelineData} />
      <ReadinessCard history={history} />
      <Grid layout="main-aside" align="start">
        <RateLimitCard limits={limits} />
        <SectionCard title="Analytics pipeline" busy={pipeline.refreshing}>
          <PanelNotice result={pipeline.result} refresh={pipeline.refresh} />
          {pipelineData?.rollup ? <PipelineFacts pipeline={pipelineData} /> : <SkeletonBlock rows={5} />}
        </SectionCard>
      </Grid>
    </div>
  );
}
