import { lazy, Suspense, useCallback, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { failureCopy } from '../lib/failure';
import { formatCount, formatPercent, formatUtc, labelForState } from '../lib/format';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { AnalyticsBalance, BotOutcomeRow, BotsReport, DataState, LoadResult, RangeKey } from '../lib/types';
import { buttonClassName } from '../components/ui/Button';
import { DefinitionGrid, Grid } from '../components/ui/Layout';
import { PageHeader } from '../components/ui/PageHeader';
import { SectionCard } from '../components/ui/Panel';
import { RangeControl } from '../components/ui/RangeControl';
import { ResourceNotice } from '../components/ui/ResourceNotice';
import { StatTile } from '../components/ui/StatTile';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DataTable, type Column } from '../components/ui/DataTable';
import { StateDisplay } from '../components/ui/StateDisplay';
import { Skeleton, SkeletonRows, SkeletonTiles } from '../components/ui/Skeleton';
import { failureState, tileValue } from './tileValue';
import { DeniedGate, isDenied } from './pageStates';
import { ShareList } from './opsShared';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';
import './ops-pages.css';

// The chart code (chart.js) loads only when this page is opened, not with the admin's main bundle.
const BotUsageChart = lazy(() => import('../components/charts/BotUsageChart'));

type ProviderRow = BotsReport['providers'][number] & { rowKey: string };

function valueState(value: number | null | undefined): DataState {
  return value === null || value === undefined ? 'unobserved' : 'zero';
}

// "Ai" and "No-ai" read badly; the two engines have plain names.
function engineLabel(botMode: string): string {
  if (botMode === 'ai') return 'AI';
  if (botMode === 'no-ai') return 'House only';
  return labelForState(botMode);
}

const providerColumns: Column<ProviderRow>[] = [
  { key: 'provider', header: 'Provider', sortValue: row => row.provider, render: row => <span className="cell-primary">{row.provider}</span> },
  { key: 'mode', header: 'Engine', sortValue: row => row.botMode, render: row => engineLabel(row.botMode) },
  { key: 'matches', header: 'Matches', align: 'right', sortValue: row => row.matches, render: row => formatCount(row.matches) },
  { key: 'decisions', header: 'Decisions', align: 'right', sortValue: row => row.decisions, render: row => formatCount(row.decisions) },
  { key: 'fallbacks', header: 'Fallbacks', align: 'right', sortValue: row => row.fallbacks, render: row => formatCount(row.fallbacks) },
  { key: 'fallbackRate', header: 'Fallback rate', align: 'right', sortValue: row => row.fallbackRate, render: row => formatPercent(row.fallbackRate) },
];

type OutcomeRow = BotOutcomeRow & { rowKey: string };

function ratio(measure: BotOutcomeRow['completionRate']) {
  if (!measure || measure.value === null) return <span className="reading-missing">Not recorded</span>;
  return (
    <>
      <span className="cell-primary">{formatPercent(measure.value)}</span>
      {measure.numerator !== undefined && measure.denominator !== undefined
        ? <span className="cell-sub">{formatCount(measure.numerator)} of {formatCount(measure.denominator)}</span> : null}
    </>
  );
}

const outcomeColumns: Column<OutcomeRow>[] = [
  { key: 'engine', header: 'Engine', sortValue: row => row.botMode, render: row => <><span className="cell-primary">{engineLabel(row.botMode)}</span>{row.provider !== 'none' ? <span className="cell-sub">{row.provider}</span> : null}</> },
  { key: 'completion', header: 'Completion', align: 'right', sortValue: row => row.completionRate?.value ?? null, render: row => ratio(row.completionRate) },
  { key: 'wins', header: 'Bot wins', align: 'right', sortValue: row => row.winShare?.value ?? null, render: row => ratio(row.winShare) },
  {
    key: 'placement', header: 'Median place', align: 'right', sortValue: row => row.medianPlacement?.value ?? null,
    render: row => row.medianPlacement?.value == null ? <span className="reading-missing">Not recorded</span> : formatCount(row.medianPlacement.value),
  },
];

const TOP_ACTIONS = 6;

// The most frequent recorded actions, summed over engines. The list shows the share of all recorded actions.
function topActions(rows: BotOutcomeRow[]): { items: { label: string; value: number }[]; total: number } {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const [action, count] of Object.entries(row.actionAdoption ?? {})) counts.set(action, (counts.get(action) ?? 0) + count);
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1]);
  return {
    items: sorted.slice(0, TOP_ACTIONS).map(([label, value]) => ({ label, value })),
    total: sorted.reduce((sum, [, value]) => sum + value, 0),
  };
}

const PROVIDER_PROBLEMS: Record<string, string> = {
  cooldown: 'The provider is cooling down after failures.',
  'quota-exhausted': 'The provider quota is used up.',
  degraded: 'The provider is degraded.',
};

function ProviderAlert({ state }: { state: string }) {
  const problem = PROVIDER_PROBLEMS[state];
  if (!problem) return null;
  return (
    <SectionCard title="Provider needs attention" tone="warning" description={`${problem} AI seats may be answered by the house engine.`}
      actions={<Link className="text-link" to="/providers">Provider settings →</Link>} />
  );
}

function Totals({ data }: { data: BotsReport }) {
  const { totals } = data;
  const rateBasis = totals.fallbacks !== null && totals.decisions !== null
    ? `${formatCount(totals.fallbacks)} of ${formatCount(totals.decisions)} AI decisions` : undefined;
  return (
    <div className="tile-grid--four">
      <StatTile id="bot-fallback-rate" label="Fallback rate" flag={false}
        value={tileValue(totals.fallbackRate, formatPercent(totals.fallbackRate))} state={valueState(totals.fallbackRate)} footnote={rateBasis} />
      <StatTile id="bot-fallbacks" label="Fallbacks" flag={false}
        value={tileValue(totals.fallbacks, formatCount(totals.fallbacks))} state={valueState(totals.fallbacks)} footnote="AI asked, house answered." />
      <StatTile id="bot-decisions" label="AI decisions" flag={false}
        value={tileValue(totals.decisions, formatCount(totals.decisions))} state={valueState(totals.decisions)} footnote="In the selected window." />
      <StatTile id="bot-matches" label="Bot matches" flag={false}
        value={tileValue(totals.botMatches, formatCount(totals.botMatches))} state={valueState(totals.botMatches)} footnote="AI and house engines." />
    </div>
  );
}

function ProviderCard({ data }: { data: BotsReport }) {
  const state = data.provider?.state ?? 'unknown';
  const durability = data.ai?.durability;
  return (
    <SectionCard title="Provider" actions={<StatusBadge state={state} label={labelForState(state)} />}>
      <DefinitionGrid layout="rows" items={[
        { term: 'Active profile', value: data.provider?.activeLabel || 'None reported' },
        { term: 'Decision cap per bot', value: data.provider?.capPerBot == null ? null : formatCount(data.provider.capPerBot) },
        {
          term: 'Fallbacks since start', detail: 'Resets on restart',
          value: data.sinceStart?.fallbacks == null ? null : formatCount(data.sinceStart.fallbacks),
        },
        { term: 'Unsaved rollup writes', value: durability?.pendingWrites == null ? null : formatCount(durability.pendingWrites) },
        { term: 'Recorded since', value: durability?.oldestAt ? formatUtc(durability.oldestAt) : null },
      ]} />
    </SectionCard>
  );
}

function outcomeRows(data: AnalyticsBalance | undefined): OutcomeRow[] {
  const first = data?.breakdowns?.[0] as { rows?: unknown } | undefined;
  if (!Array.isArray(first?.rows)) return [];
  return (first.rows as BotOutcomeRow[])
    .filter(row => row.matches > 0)
    .map((row, index) => ({ ...row, rowKey: `${row.provider}-${row.botMode}-${index}` }));
}

function Outcomes({ result, refresh }: { result: LoadResult<AnalyticsBalance>; refresh: () => void }) {
  const rows = outcomeRows(result.data);
  const actions = topActions(rows);
  const failure = result.status === 'failure' ? result.error : null;
  return (
    <Grid layout="main-aside" align="start">
      <SectionCard title="Match outcomes" description="Matches where bots played, by engine." flush>
        {failure ? (
          <StateDisplay compact state={failureState(failure.kind, result.data !== undefined)} {...failureCopy(failure, 'Bot outcomes')}
            action={<button type="button" className={buttonClassName({ variant: 'ghost', size: 'small' })} onClick={refresh}>Retry</button>} />
        ) : null}
        {result.status === 'loading' ? <StateDisplay compact state="loading" /> : null}
        {result.data ? (
          <DataTable caption="Bot match outcomes by engine in the selected window" columns={outcomeColumns} rows={rows} rowKey={row => row.rowKey}
            emptyState={<StateDisplay compact state="empty" detail="No bot match outcomes in this window." />} />
        ) : null}
      </SectionCard>
      <SectionCard title="Bot actions" description="Most frequent actions recorded.">
        {actions.total > 0
          ? <ShareList label="Most frequent bot actions" items={actions.items} total={actions.total} />
          : <p className="ops-note">No actions recorded in this window.</p>}
      </SectionCard>
    </Grid>
  );
}

export function BotsPage() {
  const [range, setRange] = useState<RangeKey>('day');
  const load = useCallback((signal: AbortSignal) => api.bots(range, signal), [range]);
  const loadOutcomes = useCallback((signal: AbortSignal) => api.balance('bots', range, signal), [range]);
  const resource = useAdminResource(load);
  const outcomes = useAdminResource(loadOutcomes, 60_000);
  const refreshResource = resource.refresh;
  const refreshOutcomes = outcomes.refresh;
  const refresh = useCallback(() => {
    refreshResource();
    refreshOutcomes();
  }, [refreshResource, refreshOutcomes]);
  useShellStatus({ iso: resource.updatedAt, refreshing: resource.refreshing, stale: resource.result.status === 'failure', refresh });
  const data = resource.result.data;
  const providerRows: ProviderRow[] = (data?.providers ?? []).map((row, index) => ({ ...row, rowKey: `${row.provider}-${row.botMode}-${index}` }));
  // Loading and unavailable keep the footprint of the loaded page; a denied session sees the shared gate only,
  // so its range control and provider link are not shown either.
  const denied = isDenied(resource.result) || isDenied(outcomes.result);
  const header = (
    <PageHeader
      eyebrow="Operations"
      title="Bots & AI"
      description="Bot activity and provider health."
      meta={!denied && data?.generatedAt ? <span className="verdict-meta">Snapshot {formatUtc(data.generatedAt)}</span> : undefined}
      actions={denied ? undefined : (
        <>
          <RangeControl range={range} onSelect={setRange} label="Bot activity time range" />
          <Link className={buttonClassName({ variant: 'ghost', size: 'small' })} to="/providers">Provider settings</Link>
        </>
      )}
    />
  );
  if (denied) return <div className="page-stack">{header}<DeniedGate refresh={refresh} /></div>;

  return (
    <div className="page-stack">
      {header}
      <ResourceNotice result={resource.result} refresh={resource.refresh} />
      {!data ? (
        <div className="stack" aria-hidden="true">
          <SkeletonTiles className="tile-grid--four" count={4} />
          <div className="panel"><SkeletonRows rows={3} /></div>
          <Skeleton className="skeleton--panel" style={{ minHeight: 160 }} />
        </div>
      ) : null}
      {data ? (
        <div className={resource.result.status === 'failure' ? 'stack is-stale' : 'stack'}>
          <ProviderAlert state={data.provider?.state ?? 'unknown'} />
          <section className="section-block" aria-labelledby="bot-activity-heading">
            <div className="section-head">
              <h2 className="section-title" id="bot-activity-heading">Bot activity</h2>
              <p className="section-description">Selected window, from the analytics rollup.</p>
            </div>
            <Totals data={data} />
          </section>

          <Grid layout="main-aside" align="start">
            <SectionCard title="Activity by provider">
              {data.providers.length > 0 ? (
                <Suspense fallback={<ChartSkeleton height={200} />}>
                  <BotUsageChart rows={data.providers} />
                </Suspense>
              ) : null}
              <DataTable caption="Bot activity by provider in the selected window" columns={providerColumns} rows={providerRows} rowKey={row => row.rowKey}
                emptyState={<StateDisplay compact state="empty" detail="No bot activity in this window." />} />
            </SectionCard>
            <ProviderCard data={data} />
          </Grid>

          <Outcomes result={outcomes.result} refresh={outcomes.refresh} />
        </div>
      ) : null}
    </div>
  );
}
