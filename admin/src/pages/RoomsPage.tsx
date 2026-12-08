import { api } from '../lib/api';
import { failureCopy } from '../lib/failure';
import { formatCount, formatMs, formatSeconds, formatUptime, formatUtc, labelForState } from '../lib/format';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { ApiFailure, DataState, FunnelWindow, JoinFunnel, LoadResult, OpsRooms, RoomRow } from '../lib/types';
import { buttonClassName } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { StatTile } from '../components/ui/StatTile';
import { StatusBadge } from '../components/ui/StatusBadge';
import { StateDisplay } from '../components/ui/StateDisplay';
import { DataTable } from '../components/ui/DataTable';
import type { Column } from '../components/ui/DataTable';
import { SkeletonRows, SkeletonTiles } from '../components/ui/Skeleton';
import { failureState, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import { DeskSection } from './analyticsShared';

// Fixed, privacy-safe rejection reasons, in the order the server reports them.
const REJECTION_REASONS = ['not_found', 'full', 'wrong_code', 'started', 'rate_limited', 'blocked', 'maintenance', 'other'] as const;

const REJECTION_LABELS: Record<string, string> = {
  not_found: 'Room not found',
  full: 'Room full',
  wrong_code: 'Wrong invite code',
  started: 'Already started',
  rate_limited: 'Rate limited',
  blocked: 'Blocked',
  maintenance: 'Maintenance',
  other: 'Other',
};

function valueState(value: number | null | undefined): DataState {
  return value === null || value === undefined ? 'unobserved' : 'zero';
}

// A unit is only printed beside a number. "Not recorded seats" would read as a value.
function unitWhen(value: number | null | undefined, unit: string | undefined): string | undefined {
  return value === null || value === undefined ? undefined : unit;
}

// The sample threshold comes from the server's own summary, not from a number the desk keeps.
function withheldCopy(minimumSamples: number | undefined): string {
  return minimumSamples === undefined
    ? 'Withheld until enough samples are recorded.'
    : `Withheld until ${formatCount(minimumSamples)} samples are recorded.`;
}

const roomColumns: Column<RoomRow>[] = [
  { key: 'id', header: 'Room', sortValue: row => row.id, render: row => <span className="cell-primary">{row.id}</span> },
  {
    key: 'phase', header: 'Phase', sortValue: row => row.phase,
    render: row => (
      <StatusBadge
        state={row.phase}
        tone={row.phase === 'playing' ? 'info' : row.phase === 'lobby' ? 'unknown' : 'neutral'}
        label={labelForState(row.phase)}
      />
    ),
  },
  { key: 'visibility', header: 'Visibility', sortValue: row => row.visibility, render: row => <span className="cell-detail">{labelForState(row.visibility)}</span> },
  { key: 'humans', header: 'Humans', align: 'right', sortValue: row => row.humans, render: row => formatCount(row.humans) },
  { key: 'bots', header: 'Bots', align: 'right', sortValue: row => row.bots, render: row => formatCount(row.bots) },
  { key: 'round', header: 'Round', align: 'right', sortValue: row => row.round, render: row => formatCount(row.round) },
  { key: 'age', header: 'Age', align: 'right', sortValue: row => row.ageSeconds, render: row => formatSeconds(row.ageSeconds) },
  { key: 'idle', header: 'Idle', align: 'right', sortValue: row => row.idleSeconds, render: row => formatSeconds(row.idleSeconds) },
  {
    key: 'stalled', header: 'Activity', sortValue: row => (row.stalled ? 1 : 0),
    render: row => row.stalled
      ? <StatusBadge state="bad" label="Stalled" />
      : row.phase === 'playing'
        ? <StatusBadge state="ok" label="Moving" />
        : <span className="cell-detail">—</span>,
  },
];

interface ReasonRow {
  reason: string;
  label: string;
  count: number | undefined;
}

const reasonColumns: Column<ReasonRow>[] = [
  {
    key: 'reason', header: 'Reason', sortValue: row => row.reason,
    render: row => <span className="cell-primary">{row.label}</span>,
  },
  { key: 'count', header: 'Rejections', align: 'right', sortValue: row => row.count ?? null, render: row => formatCount(row.count) },
];

// Skeleton blocks at the footprint of the loaded rooms page, so loading and unavailable keep their shape.
function RoomsFootprint() {
  return (
    <div className="section-block" aria-hidden="true">
      <SkeletonTiles className="tile-grid--six" count={6} />
      <div className="panel"><SkeletonRows rows={5} /></div>
    </div>
  );
}

function RoomMetric({ id, label, value, unit, footnote }: {
  id: string; label: string; value: number | null | undefined; unit?: string; footnote?: string;
}) {
  return <StatTile id={id} label={label} flag={false} value={tileValue(value, formatCount(value))} state={valueState(value)}
    unit={unitWhen(value, unit)} footnote={footnote} />;
}

function RoomsFailure({ failure, hasSnapshot }: { failure: ApiFailure; hasSnapshot: boolean }) {
  const copy = failureCopy(failure, 'Live rooms');
  return (
    <>
      <StateDisplay state={failureState(failure.kind, hasSnapshot)} {...copy}
        detail={hasSnapshot ? `${copy.detail} Showing the last good read.` : copy.detail} />
      {hasSnapshot ? null : <RoomsFootprint />}
    </>
  );
}

function LiveRooms({ data, stale }: { data: OpsRooms; stale: boolean }) {
  return (
    <div className={stale ? 'stack is-stale' : 'stack'}>
      <RoomTotals data={data} />

      <Panel
        title="Live rooms"
        description="Newest first by first-seen time. Age is accurate to the activity sweep interval; idle is seconds since progress last changed."
      >
        <DataTable
          dense
          caption="Live rooms with pseudonymous IDs, phase, seats, age, idle time and stall flags"
          columns={roomColumns}
          rows={data.rooms}
          rowKey={row => row.id}
          emptyState={<StateDisplay compact state="empty" detail="No rooms are currently held by the server." />}
        />
      </Panel>
    </div>
  );
}

function RoomTotals({ data }: { data: OpsRooms }) {
  const { total, limit } = data;
  const returned = data.returned ?? data.rooms.length;
  const truncated = typeof total === 'number' && typeof returned === 'number' && total > returned;
  return (
    <DeskSection id="room-totals-heading" title="Live room totals" note="Totals cover every room, including any the table leaves out.">
      <div className="panel-actions">
        <StatusBadge state={truncated ? 'partial' : 'ok'} tone={truncated ? 'warn' : 'neutral'} label={`Shown: ${formatCount(returned)}`} />
      </div>
      <div className="tile-grid--six">
        <RoomMetric id="rooms-all" label="Rooms (all)" value={data.totals.rooms} unit="rooms" />
        <RoomMetric id="lobbies" label="Lobbies" value={data.totals.lobby} unit="rooms" />
        <RoomMetric id="playing" label="Playing" value={data.totals.playing} unit="rooms" />
        <RoomMetric id="humans-seated" label="Humans seated" value={data.totals.humans} unit="seats" />
        <RoomMetric id="bots-seated" label="Bots seated" value={data.totals.bots} unit="seats" />
        <RoomMetric id="room-reconnects" label="Room reconnects" value={data.sinceStart?.reconnects} unit="seats"
          footnote="Seats back inside grace, since start." />
      </div>
      {truncated ? (
        <StateDisplay
          compact
          state="partial"
          title={`Showing the newest ${formatCount(returned)} of ${formatCount(total)} rooms`}
          detail={`Server cap ${formatCount(limit)}; older rows are not listed. Totals above still cover all ${formatCount(total)} rooms.`}
        />
      ) : null}
      {data.rooms.length === 0 ? (
        <StateDisplay compact state="empty" title="No rooms held" detail="No rooms held right now." />
      ) : null}
    </DeskSection>
  );
}

function JoinFunnelPanel({ result }: { result: LoadResult<JoinFunnel> }) {
  const data = result.data;
  const windowView = data?.windows?.processLifetime;
  return (
    <Panel
      title="Join funnel"
      description="Room entries since the server process started. Reconnects within the grace period are not joins. Counts reset on restart."
    >
      {result.status === 'loading' ? <><StateDisplay state="loading" /><SkeletonTiles className="tile-grid--five" count={5} /></> : null}
      {result.status === 'failure' ? (
        <StateDisplay
          compact
          state={failureState(result.error.kind, false)}
          title={failureCopy(result.error, 'Join funnel').title}
          detail={`${failureCopy(result.error, 'Join funnel').detail} This telemetry is optional and process-local; its absence does not affect the live rooms table.`}
        />
      ) : null}
      {data && !windowView ? (
        <StateDisplay compact state="unobserved" detail="This server did not include a process-lifetime join window in the funnel response." />
      ) : null}
      {windowView ? <FunnelWindowView data={data} windowView={windowView} /> : null}
    </Panel>
  );
}

function FunnelWindowView({ data, windowView }: { data: JoinFunnel | undefined; windowView: FunnelWindow }) {
  return (
    <>
      <p className="panel-description">
        {data?.processStartedAt
          ? `Counting since the server process started, ${formatUtc(data.processStartedAt)} (up ${formatUptime(data?.uptimeSeconds)}).`
          : `Counting the last ${formatSeconds(windowView.coveredSeconds)} of uptime.`}
      </p>
      <div className="tile-grid--five">
        <RoomMetric id="room-creates" label="Rooms created" value={windowView.roomCreates} />
        <RoomMetric id="join-successes" label="Successful joins" value={windowView.joinSuccesses} />
        <RoomMetric id="join-rejections" label="Join rejections" value={windowView.joinRejections?.total} />
        <RoomMetric id="reconnects-recovered" label="Reconnected in grace" value={windowView.reconnects?.recovered_within_grace} unit="seats" />
        <RoomMetric id="reconnect-grace-expired" label="Grace expired" value={windowView.reconnects?.grace_expired} unit="seats" />
      </div>

      <h3 className="subhead">Rejection reasons</h3>
      <DataTable
        dense
        caption="Join rejections by fixed, privacy-safe reason"
        columns={reasonColumns}
        rows={REJECTION_REASONS.map(reason => ({
          reason,
          label: REJECTION_LABELS[reason] ?? reason,
          count: windowView.joinRejections?.[reason],
        }))}
        rowKey={row => row.reason}
      />

      <h3 className="subhead">Lobby to first round</h3>
      <LobbyLatency latency={windowView.lobbyToFirstRound} />
    </>
  );
}

function LobbyLatency({ latency }: { latency: FunnelWindow['lobbyToFirstRound'] }) {
  if (!latency) {
    return <StateDisplay compact state="unobserved" detail="No lobby-to-first-round summary was reported in this window." />;
  }
  const footnote = withheldCopy(latency.minimumSamples);
  return (
    <div className="tile-grid">
      <RoomMetric id="lobby-samples" label="Samples" value={latency.sampleSize} />
      <StatTile id="lobby-median" label="Median" flag={false}
        value={tileValue(latency.medianMs, formatMs(latency.medianMs), 'Withheld')}
        state={valueState(latency.medianMs)} footnote={latency.medianMs == null ? footnote : undefined} />
      <StatTile id="lobby-p95" label="P95" flag={false}
        value={tileValue(latency.p95Ms, formatMs(latency.p95Ms), 'Withheld')}
        state={valueState(latency.p95Ms)} footnote={latency.p95Ms == null ? footnote : undefined} />
    </div>
  );
}

export function RoomsPage() {
  const rooms = useAdminResource(api.rooms, 15_000);
  const funnel = useAdminResource(api.joinFunnel, 60_000);
  useShellStatus({
    iso: rooms.updatedAt,
    refreshing: rooms.refreshing,
    stale: rooms.result.status === 'failure',
    refresh: rooms.refresh,
  });

  const data = rooms.result.data;
  const roomsFailure = rooms.result.status === 'failure' ? rooms.result.error : null;

  // A denied session sees the shared gate and no data.
  if (roomsFailure?.kind === 'denied') {
    return (
      <div className="page-stack">
        <PageHeader title="Rooms" eyebrow="Live state" />
        <DeniedGate refresh={rooms.refresh} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Rooms"
        eyebrow="Live state"
        description="Rooms the server holds right now. IDs are hashed; no room codes, nicknames or chat are shown."
        actions={<a className={buttonClassName({ variant: 'ghost', size: 'small' })} href="/admin/legacy?tab=rooms">Open in legacy console</a>}
      />

      {rooms.result.status === 'loading' ? <><StateDisplay state="loading" /><RoomsFootprint /></> : null}
      {roomsFailure ? <RoomsFailure failure={roomsFailure} hasSnapshot={data !== undefined} /> : null}

      {data ? <LiveRooms data={data} stale={roomsFailure !== null} /> : null}

      <JoinFunnelPanel result={funnel.result} />
    </div>
  );
}
