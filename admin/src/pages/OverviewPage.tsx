import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { formatCount, formatMs, formatPercent, formatUptime, formatUtc, labelForState } from '../lib/format';
import { failureCopy } from '../lib/failure';
import { windowBuckets } from '../lib/buckets';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { AnalyticsBalance, ApiFailure, DataState, Kpi, LoadResult, OpsStatus } from '../lib/types';
import { Button, buttonClassName } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { StatTile } from '../components/ui/StatTile';
import { StatusBadge } from '../components/ui/StatusBadge';
import { StateDisplay } from '../components/ui/StateDisplay';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';
import { Skeleton, SkeletonRows, SkeletonTiles } from '../components/ui/Skeleton';
import { failureState, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';

// The chart code (chart.js) loads only when a page that shows a chart is opened.
const MatchActivityChart = lazy(() => import('../components/charts/MatchActivityChart'));

interface Attention {
  id: string;
  label: string;
  to: string;
  count?: number;
}

// Attention is one list of links. Each item names where to look and, where the server counts it, how many.
// The counter behind a count is the same one the tile beside it shows, so the two cannot disagree.
const ATTENTION_ROUTE: Record<string, string> = {
  backup: '/release', errors: '/diagnostics', restore: '/rooms', latency: '/diagnostics', storage: '/release',
};

function attentionFor(status: OpsStatus): Attention[] {
  const counts: Record<string, number | null | undefined> = {
    errors: status.health.errorCount,
    backup: status.health.backup.failures,
  };
  const items: Attention[] = status.health.checks
    .filter(check => check.state !== 'ok')
    .map(check => {
      const count = counts[check.id];
      return {
        id: check.id,
        label: check.label,
        to: ATTENTION_ROUTE[check.id] ?? '/overview',
        ...(typeof count === 'number' && count > 0 ? { count } : {}),
      };
    });
  if (status.maintenance.mode !== 'normal') {
    items.push({ id: 'release', label: `Release: ${labelForState(status.maintenance.mode)}`, to: '/release' });
  }
  if (status.auditLog && status.auditLog.state !== 'ok') {
    items.push({ id: 'audit', label: 'Audit trail', to: '/audit' });
  }
  return items;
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
      <div className="panel"><SkeletonRows rows={2} /></div>
      <SkeletonTiles className="tile-grid--five" count={5} />
      <SkeletonTiles className="tile-grid--four" count={4} />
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

function OverviewVerdict({ statusData }: { statusData: OpsStatus }) {
  const healthState = verdictState(statusData);
  const attention = attentionFor(statusData);
  return (
    <Panel
      title="Server status"
      tone={healthState === 'down' ? 'warning' : 'default'}
      actions={<StatusBadge state={healthState} label={labelForState(healthState)} />}
    >
      <p className="verdict-meta">Snapshot {formatUtc(statusData.generatedAt)}</p>
      {attention.length > 0 ? (
        <div className="attention-block">
          <h3 className="subhead">{attention.length} {attention.length === 1 ? 'item needs' : 'items need'} attention.</h3>
          <ul className="attention-list">
            {attention.map(item => (
              <li key={item.id}>
                <Link className="attention-link" to={item.to}>
                  <span>{item.label}</span>
                  {item.count !== undefined ? <span className="attention-count">{formatCount(item.count)}</span> : null}
                  <span className="attention-arrow" aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : <p className="verdict-meta">Nothing needs attention.</p>}
    </Panel>
  );
}

function LiveCounters({ statusData }: { statusData: OpsStatus }) {
  const latency = statusData.recentActionLatency;
  const latencyValue = latency ? latency.p95Ms : statusData.health.latencyP95Ms;
  return (
    <section className="section-block" aria-labelledby="live-counters-heading">
      <h2 className="section-title" id="live-counters-heading">Live server</h2>
      <div className="tile-grid--five">
        <StatTile id="open-connections" label="Open connections" flag={false}
          value={tileValue(statusData.health.sockets, formatCount(statusData.health.sockets))}
          unit={unitWhen(statusData.health.sockets, 'connections')} state={valueState(statusData.health.sockets)}
          footnote="Sockets open to the server right now." />
        <StatTile id="rooms-live" label="Rooms" flag={false}
          value={tileValue(statusData.health.rooms, formatCount(statusData.health.rooms))}
          unit={unitWhen(statusData.health.rooms, 'rooms')} state={valueState(statusData.health.rooms)}
          footnote="Rooms held in memory right now." />
        <StatTile id="active-rounds" label="Active rounds" flag={false}
          value={tileValue(statusData.health.activeRounds, formatCount(statusData.health.activeRounds))}
          unit={unitWhen(statusData.health.activeRounds, 'rounds')} state={valueState(statusData.health.activeRounds)}
          footnote="Rounds in progress right now." />
        <StatTile id="uptime" label="Uptime" flag={false}
          value={tileValue(statusData.health.uptimeSeconds, formatUptime(statusData.health.uptimeSeconds))}
          state={valueState(statusData.health.uptimeSeconds)}
          footnote="Since this server process started." />
        <StatTile id="p95-latency" label="P95 action latency" flag={false}
          value={tileValue(latencyValue, formatMs(latencyValue))} state={valueState(latencyValue)}
          footnote={latencyDetail(statusData)} />
      </div>
    </section>
  );
}

function ProcessCounters({ statusData }: { statusData: OpsStatus }) {
  return (
    <section className="section-block" aria-labelledby="process-counters-heading">
      <h2 className="section-title" id="process-counters-heading">Since server start</h2>
      <div className="tile-grid--four">
        <StatTile id="room-reconnects" label="Room reconnects" flag={false}
          value={tileValue(statusData.health.roomReconnects, formatCount(statusData.health.roomReconnects))}
          unit={unitWhen(statusData.health.roomReconnects, 'seats')} state={valueState(statusData.health.roomReconnects)}
          footnote="Seats that came back inside their grace window." />
        <StatTile id="bot-fallbacks" label="Bot fallbacks" flag={false}
          value={tileValue(statusData.health.botFallbacks, formatCount(statusData.health.botFallbacks))}
          unit={unitWhen(statusData.health.botFallbacks, 'since start')} state={valueState(statusData.health.botFallbacks)}
          footnote="AI decisions that fell back to the house engine." />
        <StatTile id="restore-failures" label="Restore failures" flag={false}
          value={tileValue(statusData.health.restoreFailures, formatCount(statusData.health.restoreFailures))}
          unit={unitWhen(statusData.health.restoreFailures, 'since start')} state={valueState(statusData.health.restoreFailures)}
          footnote="Room restores that did not complete." />
        <StatTile id="server-errors" label="Unhandled errors" flag={false}
          value={tileValue(statusData.health.errorCount, formatCount(statusData.health.errorCount))}
          unit={unitWhen(statusData.health.errorCount, 'since start')} state={valueState(statusData.health.errorCount)}
          footnote="Errors the server did not handle." />
      </div>
    </section>
  );
}

function ReadinessPanel({ statusData }: { statusData: OpsStatus }) {
  const backup = statusData.health.backup;
  const maintenance = statusData.maintenance;
  const checks = statusData.health.checks;
  const backupState = checks.find(check => check.id === 'backup')?.state ?? 'unknown';
  const storageCheck = checks.find(check => check.id === 'storage');
  const restoreCheck = checks.find(check => check.id === 'restore');
  const backupLabel = backup.configured ? labelForState(backupState) : 'Not configured';
  const backupDetail = backup.configured ? `Last run ${formatUtc(backup.lastRunAt)}` : 'No backup directory is configured.';
  return (
    <Panel title="Readiness" description="Backups, storage, restores and release state." actions={<Link className="text-link" to="/release">Release desk →</Link>}>
      <dl className="readiness-list">
        <div><dt>Backup</dt><dd><StatusBadge state={backupState} label={backupLabel} /></dd>
          <dd className="detail">{backupDetail}</dd></div>
        <div><dt>Storage</dt><dd><StatusBadge state={storageCheck?.state ?? 'unknown'} /></dd>
          <dd className="detail">{storageCheck?.detail ?? 'Storage state is not reported.'}</dd></div>
        <div><dt>Restore</dt><dd><StatusBadge state={restoreCheck?.state ?? 'unknown'} /></dd>
          <dd className="detail">{restoreCheck?.detail ?? 'Restore state is not reported.'}</dd></div>
        <div><dt>Release</dt><dd><StatusBadge state={maintenance.mode} /></dd>
          <dd className="detail">{maintenance.message || 'No player message.'}</dd>
          <dd className="detail">
            {maintenance.drainDeadline ? `Deadline ${formatUtc(maintenance.drainDeadline)} · ` : ''}Lockout {maintenance.lockout ? 'on' : 'off'}
          </dd></div>
        <div><dt>Operator password</dt><dd><StatusBadge state={maintenance.operatorPassword ? 'ok' : 'unknown'} label={maintenance.operatorPassword ? 'Configured' : 'Not configured'} /></dd>
          <dd className="detail">Lets operators bypass a public lockout.</dd></div>
      </dl>
    </Panel>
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

function OverviewSnapshot({ statusData }: { statusData: OpsStatus }) {
  return (
    <>
      <OverviewVerdict statusData={statusData} />

      <LiveCounters statusData={statusData} />

      <ProcessCounters statusData={statusData} />

      <ReadinessPanel statusData={statusData} />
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

const ACTIVITY_KPIS = new Set(['started', 'completion-rate']);

function ActivityKpis({ kpis = [] }: { kpis?: Kpi[] }) {
  return (
    <div className="kpi-strip">
      {kpis.filter(kpi => ACTIVITY_KPIS.has(kpi.id)).map(kpi => (
        <StatTile key={kpi.id} id={kpi.id} label={kpi.label} state={valueState(kpi.value)} flag={false}
          value={tileValue(kpi.value, kpi.unit === 'percent' ? formatPercent(kpi.value) : formatCount(kpi.value))}
          comparison={kpi.comparison} sampleSize={kpi.sampleSize} footnote={kpi.definition} />
      ))}
    </div>
  );
}

function RecentMatchActivity({ result }: { result: LoadResult<AnalyticsBalance> }) {
  const snapshot = result.data;
  const stale = result.status === 'failure' || snapshot?.dataQuality?.stale === true;
  return (
    <Panel title="Recent match activity" description="Matches started per hour over the last 24 hours, from the analytics rollup."
      actions={<Link className="text-link" to="/analytics/match-health">All analytics →</Link>}>
      <ActivityResourceNotice result={result} />
      {snapshot ? (
        <div className={stale ? 'is-stale' : undefined}>
          <ActivityQuality quality={snapshot.dataQuality} />
          <ActivityChart snapshot={snapshot} />
          <ActivityKpis kpis={snapshot.overview.kpis ?? []} />
        </div>
      ) : null}
    </Panel>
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

  return (
    <div className="page-stack overview-page">
      <PageHeader
        title="Overview"
        actions={<Link className={buttonClassName({ variant: 'secondary', size: 'small' })} to="/diagnostics">Diagnostics →</Link>}
      />

      {status.result.status === 'failure' ? <OverviewFailure failure={status.result.error} refresh={status.refresh} /> : null}
      {status.result.status === 'loading' ? <><Panel title="Reading status"><StateDisplay state="loading" /></Panel><OverviewFootprint /></> : null}

      {statusData ? <OverviewSnapshot statusData={statusData} /> : null}

      <RecentMatchActivity result={balance.result} />
    </div>
  );
}
