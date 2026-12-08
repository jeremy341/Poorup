import { lazy, Suspense, useCallback, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { formatCount, formatPercent, labelForState } from '../lib/format';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { BotsReport, DataState, RangeKey } from '../lib/types';
import { buttonClassName } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { RangeControl } from '../components/ui/RangeControl';
import { ResourceNotice } from '../components/ui/ResourceNotice';
import { StatTile } from '../components/ui/StatTile';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DataTable, type Column } from '../components/ui/DataTable';
import { StateDisplay } from '../components/ui/StateDisplay';
import { Skeleton, SkeletonRows, SkeletonTiles } from '../components/ui/Skeleton';
import { tileValue } from './tileValue';
import { DeniedGate, isDenied } from './pageStates';
import { DeskSection } from './analyticsShared';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';

// The chart code (chart.js) loads only when this page is opened, not with the admin's main bundle.
const BotUsageChart = lazy(() => import('../components/charts/BotUsageChart'));

type ProviderRow = BotsReport['providers'][number] & { rowKey: string };

function valueState(value: number | null | undefined): DataState {
  return value === null || value === undefined ? 'unobserved' : 'zero';
}

const providerColumns: Column<ProviderRow>[] = [
  { key: 'provider', header: 'Provider', sortValue: row => row.provider, render: row => <span className="cell-primary">{row.provider}</span> },
  { key: 'mode', header: 'Mode', sortValue: row => row.botMode, render: row => labelForState(row.botMode) },
  { key: 'matches', header: 'Matches', align: 'right', sortValue: row => row.matches, render: row => formatCount(row.matches) },
  { key: 'decisions', header: 'Decisions', align: 'right', sortValue: row => row.decisions, render: row => formatCount(row.decisions) },
  { key: 'fallbacks', header: 'Fallbacks', align: 'right', sortValue: row => row.fallbacks, render: row => formatCount(row.fallbacks) },
  { key: 'fallbackRate', header: 'Fallback rate', align: 'right', sortValue: row => row.fallbackRate, render: row => formatPercent(row.fallbackRate) },
];

export function BotsPage() {
  const [range, setRange] = useState<RangeKey>('day');
  const load = useCallback((signal: AbortSignal) => api.bots(range, signal), [range]);
  const resource = useAdminResource(load);
  useShellStatus({ iso: resource.updatedAt, refreshing: resource.refreshing, stale: resource.result.status === 'failure', refresh: resource.refresh });
  const data = resource.result.data;
  const providerRows: ProviderRow[] = (data?.providers ?? []).map((row, index) => ({ ...row, rowKey: `${row.provider}-${row.botMode}-${index}` }));
  const providerState = data?.provider?.state ?? 'unknown';
  // Loading and unavailable keep the footprint of the loaded page; a denied session sees the shared gate only,
  // so its range control and provider link are not shown either.
  const denied = isDenied(resource.result);
  const header = (
    <PageHeader
      eyebrow="Operations"
      title="Bots & AI"
      description="Bot activity and provider health."
      actions={denied ? undefined : (
        <>
          <RangeControl range={range} onSelect={setRange} label="Bot activity time range" />
          <Link className={buttonClassName({ variant: 'ghost', size: 'small' })} to="/providers">Provider settings</Link>
        </>
      )}
    />
  );
  if (denied) return <div className="page-stack">{header}<DeniedGate refresh={resource.refresh} /></div>;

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
          <DeskSection id="bot-activity-heading" title="Bot activity" note={`AI fallback rate uses ${formatCount(data.totals.sampleSize)} decisions in the selected window.`}>
            <div className="tile-grid--four">
              <StatTile id="bot-matches" label="Bot matches" flag={false}
                value={tileValue(data.totals.botMatches, formatCount(data.totals.botMatches))} state={valueState(data.totals.botMatches)} />
              <StatTile id="bot-decisions" label="AI decisions" flag={false}
                value={tileValue(data.totals.decisions, formatCount(data.totals.decisions))} state={valueState(data.totals.decisions)} />
              <StatTile id="bot-fallbacks" label="Fallbacks" flag={false}
                value={tileValue(data.totals.fallbacks, formatCount(data.totals.fallbacks))} state={valueState(data.totals.fallbacks)} />
              <StatTile id="bot-fallback-rate" label="Fallback rate" flag={false}
                value={tileValue(data.totals.fallbackRate, formatPercent(data.totals.fallbackRate))} state={valueState(data.totals.fallbackRate)} />
            </div>
            <p className="verdict-meta">Fallbacks since process start: {formatCount(data.sinceStart?.fallbacks)}</p>
          </DeskSection>

          <Panel title="Provider health">
            <dl className="desk-facts">
              <div><dt>State</dt><dd><StatusBadge state={providerState} label={labelForState(providerState)} /></dd></div>
              <div><dt>Active profile</dt><dd>{data.provider?.activeLabel || 'None reported'}</dd></div>
              <div><dt>Decision cap per bot</dt><dd>{formatCount(data.provider?.capPerBot)}</dd></div>
            </dl>
          </Panel>

          <Panel title="Activity by provider">
            {data.providers.length > 0 ? (
              <Suspense fallback={<ChartSkeleton height={200} />}>
                <BotUsageChart rows={data.providers} />
              </Suspense>
            ) : null}
            <DataTable caption="Bot activity by provider in the selected window" columns={providerColumns} rows={providerRows} rowKey={row => row.rowKey}
              emptyState={<StateDisplay compact state="empty" detail="No bot activity in this window." />} />
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
