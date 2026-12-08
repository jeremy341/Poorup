import type { ReactNode } from 'react';
import { useCallback } from 'react';
import { DataTable, type Column } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { StateDisplay } from '../components/ui/StateDisplay';
import { StatusBadge } from '../components/ui/StatusBadge';
import { cn } from '../components/ui/cn';
import { request } from '../lib/api';
import { useShellStatus } from '../shell/AppShell';
import { formatCount, formatRelative, formatSeconds, formatUtc } from '../lib/format';
import { isOlderThan } from '../lib/freshness';
import { useAdminResource } from '../lib/useAdminResource';
import type { LoadResult } from '../lib/types';
import { DeniedGate, PanelNotice, SkeletonBlock, isDenied, isStaleSnapshot } from './pageStates';
import { Button } from '../components/ui/Button';
import './desk-pages.css';

type WindowKey = '1h' | '24h' | 'processLifetime';
type Counts = Record<WindowKey, number | null>;
interface HistoryEvent { at: string; releaseId: string; mode: string }
interface Sample extends HistoryEvent { state: string; checks: Record<string, string> }
interface Marker extends HistoryEvent { kind: string }
interface History { capacity: number; sampleIntervalMs: number; processStartedAt: string | null; samples?: Sample[]; markers?: Marker[] }
interface Limits { windowCoverageSeconds?: Record<'1h' | '24h', number>; limiters?: { limiter: string; family: string; label: string; rejections: Counts }[] }
interface Pipeline { pipelineHealth: string; rollupLagSeconds: number | null; lastGameplayActivityAt: string | null; rollup: { loaded: boolean; fresh: boolean | null; empty: boolean | null; pendingWrites: number | null; rejectedEvents: number | null; oldestAt: string | null } }
type TimelineRow = { at: string; event: string; state: string | null; releaseId: string; mode: string; key: string };
type FamilyRow = { family: string; counts: Counts };

const POLL_MS = 60_000;
const loadHistory = (signal: AbortSignal) => request<History>('/admin/ops/health-history', { signal });
const loadLimits = (signal: AbortSignal) => request<Limits>('/admin/ops/rate-limits', { signal });
const loadPipeline = (signal: AbortSignal) => request<Pipeline>('/admin/ops/analytics-pipeline', { signal });
const windows: WindowKey[] = ['1h', '24h', 'processLifetime'];
const WINDOW_SECONDS: Record<'1h' | '24h', number> = { '1h': 3_600, '24h': 86_400 };

function timeline(history: History): TimelineRow[] {
  return [
    ...(history.samples ?? []).map((sample, index) => ({ ...sample, event: 'Sample', key: `sample-${index}` })),
    ...(history.markers ?? []).map((marker, index) => ({ ...marker, event: marker.kind.replaceAll('-', ' '), state: null, key: `marker-${index}` })),
  ].sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
}

// Counts are summed per family. A family with any unrecorded limiter is unrecorded as a whole, never a partial zero.
function families(limits: Limits): FamilyRow[] {
  const grouped = new Map<string, FamilyRow>();
  for (const row of limits.limiters ?? []) {
    const group = grouped.get(row.family) ?? { family: row.family, counts: { '1h': 0, '24h': 0, processLifetime: 0 } };
    for (const window of windows) {
      const count = row.rejections?.[window];
      group.counts[window] = typeof count === 'number' && Number.isFinite(count) && group.counts[window] !== null ? group.counts[window]! + count : null;
    }
    grouped.set(row.family, group);
  }
  return [...grouped.values()];
}

// A measured zero is a number. A value the server did not report says so in words, so it never reads as zero.
function reading(value: number | null | undefined): ReactNode {
  if (typeof value !== 'number' || !Number.isFinite(value)) return <span className="reading-missing">Not recorded</span>;
  return <span className="reading-value">{formatCount(value)}</span>;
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
  { key: 'state', header: 'Readiness', render: row => row.state ? <StatusBadge state={row.state} /> : <span className="reading-missing">No reading</span> },
  { key: 'release', header: 'Release', render: row => row.releaseId },
  { key: 'mode', header: 'Mode', render: row => row.mode },
];
const limitColumns: Column<FamilyRow>[] = [
  { key: 'family', header: 'Family', render: row => row.family },
  ...windows.map(window => ({
    key: window,
    header: window === 'processLifetime' ? 'Since start' : window,
    align: 'right' as const,
    render: (row: FamilyRow) => reading(row.counts[window]),
  })),
];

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

  const header = <PageHeader title="Diagnostics" description="Process-local readiness and operational telemetry."
    meta={<span className="reading-missing">Counts since start reset when the server restarts</span>} />;
  if (results.some(result => isDenied(result))) {
    return <div className="page-stack">{header}<DeniedGate refresh={refresh} /></div>;
  }

  const rejectionsWindow = limitData?.windowCoverageSeconds;
  // One notice for the whole page: which reads failed, and that the values below are the last good readings.
  const staleReads = results.filter(result => isStaleSnapshot(result));
  const staleMessages = [...new Set(results.map(result => (result.status === 'failure' ? result.error.message : '')).filter(Boolean))];
  return <div className={cn('page-stack', stale && 'is-stale')}>
    {header}
    {staleReads.length ? (
      <StateDisplay
        state="stale"
        title="Showing the last successful read"
        detail={`${staleReads.length} of ${results.length} reads failed. Values below are the last good readings.${staleMessages.length ? ` ${staleMessages.join(' ')}` : ''}`}
        action={<Button variant="secondary" size="small" onClick={refresh}>Retry</Button>}
      />
    ) : null}
    <Panel title="Readiness timeline" busy={history.refreshing}
      description="Bounded samples and recorded markers, oldest first. A restart resets process-local history; gaps are not interpolated.">
      <PanelNotice result={history.result} refresh={history.refresh} />
      {historyData ? (
        Array.isArray(historyData.samples) && Array.isArray(historyData.markers) ? <>
          <p className="section-description">Process started: {formatUtc(historyData.processStartedAt)} · Capacity: {formatCount(historyData.capacity)} samples · Sample interval: {formatSeconds(historyData.sampleIntervalMs / 1000)}</p>
          <DataTable caption="Readiness timeline" dense rows={timeline(historyData)} columns={historyColumns} rowKey={row => row.key}
            emptyState={<EmptyState title="No samples or markers recorded yet" description="Readiness samples appear after the first sample interval since start. Nothing is shown as healthy until one is recorded." />} />
        </> : <StateDisplay state="malformed" />
      ) : <SkeletonBlock rows={4} />}
    </Panel>
    <div className="two-column">
      <Panel title="Rate-limit rejections" busy={limits.refreshing}
        description="Counts grouped by family, not rejection rates. Accepted requests are not recorded.">
        <PanelNotice result={limits.result} refresh={limits.refresh} />
        {limitData ? (
          Array.isArray(limitData.limiters) ? <>
            <dl className="desk-facts">
              <div><dt>Coverage, 1h</dt><dd>{coverageNote(rejectionsWindow?.['1h'], '1h')}</dd></div>
              <div><dt>Coverage, 24h</dt><dd>{coverageNote(rejectionsWindow?.['24h'], '24h')}</dd></div>
            </dl>
            <DataTable caption="Rejections by family" dense rows={families(limitData)} columns={limitColumns} rowKey={row => row.family}
              emptyState={<EmptyState title="No limiter reported" description="The server did not list any rate limiter for this window." />} />
          </> : <StateDisplay state="malformed" />
        ) : <SkeletonBlock rows={3} />}
      </Panel>
      <Panel title="Analytics pipeline" busy={pipeline.refreshing}
        description="Three separate facts: the pipeline's health, the rollup's lag, and gameplay activity. Each answers a different question.">
        <PanelNotice result={pipeline.result} refresh={pipeline.refresh} />
        {pipelineData?.rollup ? <PipelineFacts pipeline={pipelineData} /> : <SkeletonBlock rows={5} />}
      </Panel>
    </div>
  </div>;
}

function PipelineFacts({ pipeline }: { pipeline: Pipeline }) {
  const { rollup } = pipeline;
  const partial = rollup.loaded && [rollup.pendingWrites, rollup.rejectedEvents, pipeline.rollupLagSeconds].some(value => value === null || value === undefined);
  const freshness = rollup.fresh === true
    ? <StatusBadge state="fresh" label="Fresh" />
    : rollup.fresh === false
      ? <StatusBadge state="stale" label="Stale" />
      : <StatusBadge state="unknown" label="Not reported" />;
  return <div className="pipeline-groups">
    <section className="subsection">
      <h3 className="subsection-title">Pipeline health</h3>
    <div><StatusBadge state={pipeline.pipelineHealth} /></div>
    <p className="subsection-note">Whether the analytics pipeline is running. It does not say how current the data is.</p>

    </section>
    <section className="subsection">
      <h3 className="subsection-title">Rollup freshness and lag</h3>
    {partial ? <div><StatusBadge state="partial" label="Partial: some counters not recorded" /></div> : null}
    <dl className="desk-facts">
      <div><dt>Rollup loaded</dt><dd>{rollup.loaded ? 'Yes' : 'No'}</dd></div>
      <div><dt>Freshness</dt><dd>{freshness}</dd></div>
      <div><dt>Rollup lag</dt><dd>{typeof pipeline.rollupLagSeconds === 'number' ? <span className="reading-value">{formatSeconds(pipeline.rollupLagSeconds)}</span> : <span className="reading-missing">Not recorded</span>}</dd></div>
      <div><dt>Pending writes</dt><dd>{reading(rollup.pendingWrites)}</dd></div>
      <div><dt>Rejected events</dt><dd>{reading(rollup.rejectedEvents)}</dd></div>
    </dl>

    </section>
    <section className="subsection">
      <h3 className="subsection-title">Gameplay activity</h3>
    <dl className="desk-facts">
      <div><dt>Last gameplay activity</dt><dd>{pipeline.lastGameplayActivityAt
        ? <>{formatUtc(pipeline.lastGameplayActivityAt)} · {formatRelative(pipeline.lastGameplayActivityAt)}</>
        : <span className="reading-missing">No activity recorded</span>}</dd></div>
    </dl>
    </section>
  </div>;
}
