import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { formatCount, formatMs, formatPercent, formatUptime, formatUtc, labelForState } from '../lib/format';
import { failureCopy } from '../lib/failure';
import { windowBuckets } from '../lib/buckets';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { AnalyticsBalance, ApiFailure, DataState, HealthCheck, Kpi, LoadResult, OpsStatus } from '../lib/types';
import { Button, buttonClassName } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { SectionCard } from '../components/ui/Panel';
import { StatTile } from '../components/ui/StatTile';
import { StatusBadge } from '../components/ui/StatusBadge';
import { StateDisplay } from '../components/ui/StateDisplay';
import { DefinitionGrid, Grid } from '../components/ui/Layout';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';
import { Skeleton, SkeletonRows, SkeletonTiles } from '../components/ui/Skeleton';
import { failureState, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import './ops-pages.css';

// The chart code (chart.js) loads only when a page that shows a chart is opened.
const MatchActivityChart = lazy(() => import('../components/charts/MatchActivityChart'));

// Where each server check is looked into.
const CHECK_ROUTE: Record<string, string> = {
  backup: '/release', errors: '/diagnostics', restore: '/rooms', latency: '/diagnostics', storage: '/release',
};

interface CheckRow {
  id: string;
  label: string;
  detail: string;
  state: string;
  to: string;
  count?: number;
  badge?: string;
}

const STATE_RANK: Record<string, number> = { bad: 0, warn: 1, unknown: 2, ok: 4 };

// The counter behind a count is the same one the facts beside it show, so the two cannot disagree.
function countFor(status: OpsStatus, id: string): number | undefined {
  const counts: Record<string, number | null | undefined> = { errors: status.health.errorCount, backup: status.health.backup.failures };
  const count = counts[id];
  return typeof count === 'number' && count > 0 ? count : undefined;
}

// Every server check, then release mode and the audit trail when they are not normal. Problems sort first.
function checkRows(status: OpsStatus): CheckRow[] {
  const rows: CheckRow[] = status.health.checks.map((check: HealthCheck) => ({
    id: check.id, label: check.label, detail: check.detail, state: check.state,
    to: CHECK_ROUTE[check.id] ?? '/overview', count: countFor(status, check.id),
  }));
  const { maintenance, auditLog } = status;
  if (maintenance.mode !== 'normal') {
    rows.push({
      id: 'release', label: `Release: ${labelForState(maintenance.mode)}`, to: '/release', state: 'warn',
      detail: maintenance.message || 'No player message.', badge: labelForState(maintenance.mode),
    });
  }
  if (auditLog && auditLog.state !== 'ok') {
    rows.push({
      id: 'audit', label: 'Audit trail', to: '/audit', state: 'bad',
      detail: auditLog.message || 'The audit log could not be read.', badge: labelForState(auditLog.state),
    });
  }
  return rows.sort((a, b) => (STATE_RANK[a.state] ?? 3) - (STATE_RANK[b.state] ?? 3));
}

function valueState(value: number | null | undefined): DataState {
  return value === null || value === undefined ? 'unobserved' : 'zero';
}

// A unit is only printed beside a number. "Not recorded connections" would read as a value.
function unitWhen(value: number | null | undefined, unit: string | undefined): string | undefined {
  return value === null || value === undefined ? undefined : unit;
}

// The verdict rests on the server's checks. With no check recorded, "healthy" is a default rather than a reading,
// so it reads Unknown; a degraded or down verdict still shows as the server reported it.
function verdictState(status: OpsStatus): string {
  const health = status.health;
  if (health.checks.length > 0) return health.state;
  const anyCounter = [health.sockets, health.rooms, health.activeRounds, health.uptimeSeconds, health.errorCount, health.roomReconnects, health.botFallbacks, health.restoreFailures]
    .some(value => value !== null && value !== undefined);
  return health.state === 'healthy' || !anyCounter ? 'unknown' : health.state;
}

// Skeleton blocks at the footprint of the loaded overview, so a loading or unavailable page keeps its shape.
function OverviewFootprint() {
  return (
    <div className="section-block" aria-hidden="true">
      <div className="panel"><SkeletonRows rows={5} /></div>
      <SkeletonTiles className="tile-grid--five" count={5} />
      <div className="panel"><SkeletonRows rows={6} /></div>
    </div>
  );
}

const loadBalance = (signal: AbortSignal) => api.balance('overview', 'day', signal);

function latencyDetail(status: OpsStatus): string {
  const latency = status.recentActionLatency;
  if (!latency) return status.health.checks.find(check => check.id === 'latency')?.detail ?? 'No handled actions reported yet.';
  const samples = formatCount(latency.sampleSize);
  return latency.p95Ms === null
    ? `Withheld until ${formatCount(latency.minimumSamples)} handled actions are recorded (${samples} so far).`
    : `P95 over the last ${samples} handled actions.`;
}

function CheckList({ rows }: { rows: CheckRow[] }) {
  return (
    <ul className="check-list">
      {rows.map(row => {
        const problem = row.state !== 'ok';
        const content = (
          <>
            <span className="check-name"><strong>{row.label}</strong><span className="check-detail">{row.detail}</span></span>
            <StatusBadge state={row.state} label={row.badge} />
            <span className="check-end">
              {problem && row.count !== undefined ? <span className="attention-count">{formatCount(row.count)}</span> : null}
              {problem ? <span className="attention-arrow" aria-hidden="true">→</span> : null}
            </span>
          </>
        );
        return <li key={row.id}>{problem ? <Link className="check-row" to={row.to}>{content}</Link> : <div className="check-row">{content}</div>}</li>;
      })}
    </ul>
  );
}

function ServerStatus({ statusData }: { statusData: OpsStatus }) {
  const healthState = verdictState(statusData);
  const rows = checkRows(statusData);
  const problems = rows.filter(row => row.state !== 'ok').length;
  return (
    <SectionCard
      title="Server status"
      flush
      tone={healthState === 'down' ? 'danger' : 'default'}
      actions={<StatusBadge state={healthState} label={labelForState(healthState)} />}
    >
      {problems > 0
        ? <h3 className="check-summary">{problems} {problems === 1 ? 'item needs' : 'items need'} attention.</h3>
        : <p className="check-summary">{rows.length ? 'Nothing needs attention.' : 'No checks reported yet.'}</p>}
      <CheckList rows={rows} />
    </SectionCard>
  );
}

function LiveCounters({ statusData }: { statusData: OpsStatus }) {
  const latency = statusData.recentActionLatency;
  const latencyValue = latency ? latency.p95Ms : statusData.health.latencyP95Ms;
  const { sockets, rooms, activeRounds, uptimeSeconds } = statusData.health;
  return (
    <section className="section-block" aria-labelledby="live-counters-heading">
      <h2 className="section-title" id="live-counters-heading">Live now</h2>
      <div className="tile-grid--five">
        <StatTile id="open-connections" label="Open connections" flag={false}
          value={tileValue(sockets, formatCount(sockets))} unit={unitWhen(sockets, 'connections')} state={valueState(sockets)}
          footnote="Sockets open to the server." />
        <StatTile id="rooms-live" label="Rooms" flag={false}
          value={tileValue(rooms, formatCount(rooms))} unit={unitWhen(rooms, 'rooms')} state={valueState(rooms)}
          footnote="Rooms held in memory." />
        <StatTile id="active-rounds" label="Active rounds" flag={false}
          value={tileValue(activeRounds, formatCount(activeRounds))} unit={unitWhen(activeRounds, 'rounds')} state={valueState(activeRounds)}
          footnote="Rounds in progress." />
        <StatTile id="p95-latency" label="P95 action latency" flag={false}
          value={tileValue(latencyValue, formatMs(latencyValue))} state={valueState(latencyValue)}
          footnote={latencyDetail(statusData)} />
        <StatTile id="uptime" label="Uptime" flag={false}
          value={tileValue(uptimeSeconds, formatUptime(uptimeSeconds))} state={valueState(uptimeSeconds)}
          footnote="Since this process started." />
      </div>
    </section>
  );
}

function count(value: number | null | undefined) {
  return value === null || value === undefined ? null : formatCount(value);
}

function errorRateDetail(kpi: Kpi | undefined): string | undefined {
  if (!kpi || kpi.value === null || kpi.numerator === undefined || kpi.denominator === undefined) return undefined;
  return `${formatPercent(kpi.value, 2)} of player actions failed (${formatCount(kpi.numerator)} of ${formatCount(kpi.denominator)})`;
}

function SinceStart({ statusData, errorRate }: { statusData: OpsStatus; errorRate?: Kpi }) {
  const health = statusData.health;
  return (
    <SectionCard title="Since server start" description="Counters reset on restart."
      actions={<Link className="text-link" to="/diagnostics">Details →</Link>}>
      <DefinitionGrid layout="rows" items={[
        { term: 'Unhandled errors', value: count(health.errorCount), detail: errorRateDetail(errorRate) },
        { term: 'Restore failures', value: count(health.restoreFailures), detail: 'Rooms that did not restore' },
        { term: 'Room reconnects', value: count(health.roomReconnects), detail: 'Seats back inside grace' },
        { term: 'Bot fallbacks', value: count(health.botFallbacks), detail: 'AI calls the house engine answered' },
      ]} />
    </SectionCard>
  );
}

function backupTime(backup: OpsStatus['health']['backup']): string | null {
  if (!backup.configured) return 'Not configured';
  return backup.lastRunAt ? formatUtc(backup.lastRunAt) : null;
}

function ReleaseAccess({ statusData }: { statusData: OpsStatus }) {
  const { maintenance, auditLog } = statusData;
  const backup = statusData.health.backup;
  return (
    <SectionCard title="Release and backups" actions={<Link className="text-link" to="/release">Release desk →</Link>}>
      <DefinitionGrid items={[
        { term: 'Release mode', value: <StatusBadge state={maintenance.mode} />, detail: `Lockout ${maintenance.lockout ? 'on' : 'off'}` },
        { term: 'Release ID', value: maintenance.releaseId || 'None set' },
        {
          term: 'Drain deadline',
          value: maintenance.drainDeadline ? formatUtc(maintenance.drainDeadline) : 'None',
          detail: `Rounds tracked by release control: ${formatCount(maintenance.activeRounds)}`,
        },
        { term: 'Player message', value: maintenance.message || 'None' },
        { term: 'Operator password', value: maintenance.operatorPassword ? 'Configured' : 'Not configured' },
        {
          term: 'Last backup',
          value: backupTime(backup),
          detail: backup.configured ? `Failed runs since start: ${formatCount(backup.failures)}` : undefined,
        },
        { term: 'Audit trail', value: auditLog ? <StatusBadge state={auditLog.state} tone={auditLog.state === 'ok' ? 'ok' : 'bad'} /> : null },
      ]} />
    </SectionCard>
  );
}

function OverviewFailure({ failure, refresh }: { failure: ApiFailure; refresh: () => void }) {
  return (
    <>
      <StateDisplay
        state={failureState(failure.kind, false)}
        {...failureCopy(failure, 'Status')}
        action={<Button variant="ghost" size="small" onClick={refresh}>Retry status</Button>}
      />
      <OverviewFootprint />
    </>
  );
}

function ActivityResourceNotice({ result }: { result: LoadResult<AnalyticsBalance> }) {
  if (result.status === 'success') return null;
  const display = result.status === 'loading'
    ? <StateDisplay state="loading" />
    : <StateDisplay state={failureState(result.error.kind, false)} {...failureCopy(result.error, 'Analytics')} />;
  return <>{display}<Skeleton className="skeleton--panel" /></>;
}

function ActivityQuality({ quality }: { quality: AnalyticsBalance['dataQuality'] }) {
  if (!quality) return null;
  return (
    <>
      {quality.empty ? <StateDisplay compact state="empty" detail="No matches recorded yet." /> : null}
      {quality.stale ? <StateDisplay compact state="stale" /> : null}
      {quality.suppressionCount ? (
        <StateDisplay compact state="suppressed" detail={`${quality.suppressionCount} panels were suppressed for privacy.`} />
      ) : null}
    </>
  );
}

function ActivityChart({ snapshot }: { snapshot: AnalyticsBalance }) {
  const slots = windowBuckets('day', snapshot.series ?? [], snapshot.generatedAt);
  if (slots.length === 0) return <p className="chart-empty">No series points recorded in this window.</p>;
  return <Suspense fallback={<ChartSkeleton height={200} />}><MatchActivityChart range="day" slots={slots} /></Suspense>;
}

const ACTIVITY_KPIS = ['started', 'completion-rate', 'peak-24h'];

function kpiText(kpi: Kpi): string {
  return kpi.unit === 'percent' ? formatPercent(kpi.value) : formatCount(kpi.value);
}

function kpiBasis(kpi: Kpi): string | undefined {
  if (kpi.denominator !== undefined && kpi.numerator !== undefined) {
    return `${formatCount(kpi.numerator)} of ${formatCount(kpi.denominator)} matches`;
  }
  return kpi.id === 'peak-24h' ? 'Most connections at once' : undefined;
}

// The server sends a previous window only when it holds a complete one.
function changeDetail(kpi: Kpi): string | undefined {
  const comparison = kpi.comparison;
  if (!comparison) return undefined;
  const percent = kpi.unit === 'percent';
  const delta = percent ? `${(comparison.delta * 100).toFixed(1)} points` : formatCount(comparison.delta);
  const before = percent ? formatPercent(comparison.value) : formatCount(comparison.value);
  return `${comparison.delta >= 0 ? '+' : ''}${delta} vs ${comparison.period} (${before})`;
}

function ActivityKpis({ kpis }: { kpis: Kpi[] }) {
  const shown = ACTIVITY_KPIS.map(id => kpis.find(kpi => kpi.id === id)).filter((kpi): kpi is Kpi => Boolean(kpi));
  if (!shown.length) return null;
  return (
    <div className="ops-tiles">
      {shown.map(kpi => (
        <StatTile key={kpi.id} id={kpi.id} label={kpi.label} state={valueState(kpi.value)} flag={false}
          value={tileValue(kpi.value, kpiText(kpi))} definition={kpiBasis(kpi)} footnote={changeDetail(kpi)} />
      ))}
    </div>
  );
}

function RecentMatchActivity({ result }: { result: LoadResult<AnalyticsBalance> }) {
  const snapshot = result.data;
  const stale = result.status === 'failure' || snapshot?.dataQuality?.stale === true;
  return (
    <SectionCard title="Match activity, last 24 hours" description="From the analytics rollup, in UTC."
      actions={<Link className="text-link" to="/analytics/match-health">All analytics →</Link>}>
      <ActivityResourceNotice result={result} />
      {snapshot ? (
        <div className={stale ? 'ops-block is-stale' : 'ops-block'}>
          <ActivityQuality quality={snapshot.dataQuality} />
          <ActivityKpis kpis={snapshot.overview.kpis ?? []} />
          <ActivityChart snapshot={snapshot} />
        </div>
      ) : null}
    </SectionCard>
  );
}

function HeaderMeta({ statusData }: { statusData: OpsStatus }) {
  return (
    <>
      <span className="verdict-meta">Snapshot {formatUtc(statusData.generatedAt)}</span>
      {statusData.processStartedAt ? <span className="verdict-meta">Process started {formatUtc(statusData.processStartedAt)}</span> : null}
    </>
  );
}

export function OverviewPage() {
  const status = useAdminResource(api.status, 30_000);
  const balance = useAdminResource(loadBalance, 60_000);
  useShellStatus({
    iso: status.updatedAt,
    refreshing: status.refreshing,
    stale: status.result.status === 'failure',
    refresh: status.refresh,
  });

  const statusData = status.result.data;
  // A denied session sees the gate and nothing else: no tiles, no analytics, no snapshot.
  const denied = status.result.status === 'failure' && status.result.error.kind === 'denied';
  if (denied) {
    return (
      <div className="page-stack overview-page">
        <PageHeader title="Overview" />
        <DeniedGate refresh={status.refresh} />
      </div>
    );
  }

  const errorRate = balance.result.data?.overview.kpis?.find(kpi => kpi.id === 'error-rate');

  return (
    <div className="page-stack overview-page">
      <PageHeader
        title="Overview"
        meta={statusData ? <HeaderMeta statusData={statusData} /> : undefined}
        actions={<Link className={buttonClassName({ variant: 'secondary', size: 'small' })} to="/diagnostics">Diagnostics →</Link>}
      />

      {status.result.status === 'failure' ? <OverviewFailure failure={status.result.error} refresh={status.refresh} /> : null}
      {status.result.status === 'loading' ? <><SectionCard title="Reading status"><StateDisplay state="loading" /></SectionCard><OverviewFootprint /></> : null}

      {statusData ? (
        <>
          <Grid layout="main-aside" align="start">
            <ServerStatus statusData={statusData} />
            <SinceStart statusData={statusData} errorRate={errorRate} />
          </Grid>
          <LiveCounters statusData={statusData} />
        </>
      ) : null}

      <RecentMatchActivity result={balance.result} />

      {statusData ? <ReleaseAccess statusData={statusData} /> : null}
    </div>
  );
}
