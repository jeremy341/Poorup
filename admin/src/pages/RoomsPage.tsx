import { api } from '../lib/api';
import { failureCopy } from '../lib/failure';
import { formatCount, formatMs, formatSeconds, formatUptime, formatUtc, labelForState } from '../lib/format';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { DataState, RoomRow } from '../lib/types';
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
function unitWhen(value: number | null | undefined, unit: string): string | undefined {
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
  const total = data?.total;
  const returned = data?.returned ?? data?.rooms.length;
  const limit = data?.limit;
  const truncated = typeof total === 'number' && typeof returned === 'number' && total > returned;
  const funnelData = funnel.result.data;
  const windowView = funnelData?.windows?.processLifetime;
  const roomsFailure = rooms.result.status === 'failure' ? rooms.result.error : null;
  const roomsFlag = roomsFailure ? failureState(roomsFailure.kind, data !== undefined) : null;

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
      {roomsFailure && roomsFlag ? (
        <>
          <StateDisplay
            state={roomsFlag}
            {...failureCopy(roomsFailure, 'Live rooms')}
            detail={data ? `${failureCopy(roomsFailure, 'Live rooms').detail} Showing the last good read.` : failureCopy(roomsFailure, 'Live rooms').detail}
          />
          {data ? null : <RoomsFootprint />}
        </>
      ) : null}

      {data ? (
        <div className={roomsFailure ? 'stack is-stale' : 'stack'}>
          <DeskSection id="room-totals-heading" title="Live room totals" note="Totals cover every room, including any the table leaves out.">
            <div className="panel-actions">
              <StatusBadge state={truncated ? 'partial' : 'ok'} tone={truncated ? 'warn' : 'neutral'} label={`Shown: ${formatCount(returned)}`} />
            </div>
            <div className="tile-grid--six">
              <StatTile id="rooms-all" label="Rooms (all)" flag={false}
                value={tileValue(data.totals.rooms, formatCount(data.totals.rooms))} unit={unitWhen(data.totals.rooms, 'rooms')} state={valueState(data.totals.rooms)} />
              <StatTile id="lobbies" label="Lobbies" flag={false}
                value={tileValue(data.totals.lobby, formatCount(data.totals.lobby))} unit={unitWhen(data.totals.lobby, 'rooms')} state={valueState(data.totals.lobby)} />
              <StatTile id="playing" label="Playing" flag={false}
                value={tileValue(data.totals.playing, formatCount(data.totals.playing))} unit={unitWhen(data.totals.playing, 'rooms')} state={valueState(data.totals.playing)} />
              <StatTile id="humans-seated" label="Humans seated" flag={false}
                value={tileValue(data.totals.humans, formatCount(data.totals.humans))} unit={unitWhen(data.totals.humans, 'seats')} state={valueState(data.totals.humans)} />
              <StatTile id="bots-seated" label="Bots seated" flag={false}
                value={tileValue(data.totals.bots, formatCount(data.totals.bots))} unit={unitWhen(data.totals.bots, 'seats')} state={valueState(data.totals.bots)} />
              <StatTile id="room-reconnects" label="Room reconnects" flag={false}
                value={tileValue(data.sinceStart?.reconnects, formatCount(data.sinceStart?.reconnects))}
                unit={unitWhen(data.sinceStart?.reconnects, 'seats')} state={valueState(data.sinceStart?.reconnects)}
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
      ) : null}

      <Panel
        title="Join funnel"
        description="Room entries since the server process started. Reconnects within the grace period are not joins. Counts reset on restart."
      >
        {funnel.result.status === 'loading' ? <><StateDisplay state="loading" /><SkeletonTiles className="tile-grid--five" count={5} /></> : null}
        {funnel.result.status === 'failure' ? (
          <StateDisplay
            compact
            state={failureState(funnel.result.error.kind, false)}
            title={failureCopy(funnel.result.error, 'Join funnel').title}
            detail={`${failureCopy(funnel.result.error, 'Join funnel').detail} This telemetry is optional and process-local; its absence does not affect the live rooms table.`}
          />
        ) : null}
        {funnelData && !windowView ? (
          <StateDisplay compact state="unobserved" detail="This server did not include a process-lifetime join window in the funnel response." />
        ) : null}
        {windowView ? (
          <>
            <p className="panel-description">
              {funnelData?.processStartedAt
                ? `Counting since the server process started, ${formatUtc(funnelData.processStartedAt)} (up ${formatUptime(funnelData?.uptimeSeconds)}).`
                : `Counting the last ${formatSeconds(windowView.coveredSeconds)} of uptime.`}
            </p>
            <div className="tile-grid--five">
              <StatTile id="room-creates" label="Rooms created" flag={false}
                value={tileValue(windowView.roomCreates, formatCount(windowView.roomCreates))} state={valueState(windowView.roomCreates)} />
              <StatTile id="join-successes" label="Successful joins" flag={false}
                value={tileValue(windowView.joinSuccesses, formatCount(windowView.joinSuccesses))} state={valueState(windowView.joinSuccesses)} />
              <StatTile id="join-rejections" label="Join rejections" flag={false}
                value={tileValue(windowView.joinRejections?.total, formatCount(windowView.joinRejections?.total))} state={valueState(windowView.joinRejections?.total)} />
              <StatTile id="reconnects-recovered" label="Reconnected in grace" flag={false}
                value={tileValue(windowView.reconnects?.recovered_within_grace, formatCount(windowView.reconnects?.recovered_within_grace))}
                unit={unitWhen(windowView.reconnects?.recovered_within_grace, 'seats')} state={valueState(windowView.reconnects?.recovered_within_grace)} />
              <StatTile id="reconnect-grace-expired" label="Grace expired" flag={false}
                value={tileValue(windowView.reconnects?.grace_expired, formatCount(windowView.reconnects?.grace_expired))}
                unit={unitWhen(windowView.reconnects?.grace_expired, 'seats')} state={valueState(windowView.reconnects?.grace_expired)} />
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
            {windowView.lobbyToFirstRound ? (
              <div className="tile-grid">
                <StatTile id="lobby-samples" label="Samples" flag={false}
                  value={tileValue(windowView.lobbyToFirstRound.sampleSize, formatCount(windowView.lobbyToFirstRound.sampleSize))}
                  state={valueState(windowView.lobbyToFirstRound.sampleSize)} />
                <StatTile id="lobby-median" label="Median" flag={false}
                  value={tileValue(windowView.lobbyToFirstRound.medianMs, formatMs(windowView.lobbyToFirstRound.medianMs), 'Withheld')}
                  state={valueState(windowView.lobbyToFirstRound.medianMs)}
                  footnote={windowView.lobbyToFirstRound.medianMs == null ? withheldCopy(windowView.lobbyToFirstRound.minimumSamples) : undefined} />
                <StatTile id="lobby-p95" label="P95" flag={false}
                  value={tileValue(windowView.lobbyToFirstRound.p95Ms, formatMs(windowView.lobbyToFirstRound.p95Ms), 'Withheld')}
                  state={valueState(windowView.lobbyToFirstRound.p95Ms)}
                  footnote={windowView.lobbyToFirstRound.p95Ms == null ? withheldCopy(windowView.lobbyToFirstRound.minimumSamples) : undefined} />
              </div>
            ) : (
              <StateDisplay compact state="unobserved" detail="No lobby-to-first-round summary was reported in this window." />
            )}
          </>
        ) : null}
      </Panel>
    </div>
  );
}
