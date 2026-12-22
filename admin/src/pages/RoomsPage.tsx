import { useState } from 'react';
import { api } from '../lib/api';
import { failureCopy } from '../lib/failure';
import { formatCount, formatMs, formatSeconds, formatUptime, formatUtc, labelForState } from '../lib/format';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { ApiFailure, DataState, FunnelWindow, JoinFunnel, LoadResult, OpsRooms, RoomRow } from '../lib/types';
import { buttonClassName } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { SectionCard } from '../components/ui/Panel';
import { StatTile } from '../components/ui/StatTile';
import { StatusBadge } from '../components/ui/StatusBadge';
import { StateDisplay } from '../components/ui/StateDisplay';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { DataTable } from '../components/ui/DataTable';
import type { Column } from '../components/ui/DataTable';
import { Grid } from '../components/ui/Layout';
import { SkeletonRows, SkeletonTiles } from '../components/ui/Skeleton';
import { failureState, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import { ShareList } from './opsShared';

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

type WindowKey = '1h' | '24h' | 'processLifetime';
const FUNNEL_WINDOWS: { value: WindowKey; label: string }[] = [
  { value: '1h', label: '1H' }, { value: '24h', label: '24H' }, { value: 'processLifetime', label: 'Since start' },
];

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
  {
    key: 'id', header: 'Room', sortValue: row => row.id,
    render: row => (
      <>
        <span className="cell-primary cell-id">{row.id}</span>
        {row.firstSeenAt ? <span className="cell-sub">Seen {formatUtc(row.firstSeenAt).slice(11)}</span> : null}
      </>
    ),
  },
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

// Stalled rooms come first. Only listed rows are known, so the card says so when the list is capped.
function StalledRooms({ rooms, capped }: { rooms: RoomRow[]; capped: boolean }) {
  const stalled = rooms.filter(room => room.stalled).sort((a, b) => b.idleSeconds - a.idleSeconds);
  if (!stalled.length) return null;
  return (
    <SectionCard tone="warning" flush
      title={`${formatCount(stalled.length)} ${stalled.length === 1 ? 'room needs' : 'rooms need'} a look`}
      description={`In play with no progress for 5 minutes or more${capped ? ', among listed rooms' : ''}.`}>
      <ul className="check-list">
        {stalled.map(room => (
          <li key={room.id}>
            <div className="check-row">
              <span className="check-name">
                <strong>{room.id}</strong>
                <span className="check-detail">Round {formatCount(room.round)} · Humans {formatCount(room.humans)} · Bots {formatCount(room.bots)} · {labelForState(room.visibility)}</span>
              </span>
              <StatusBadge state="bad" label={`Idle ${formatSeconds(room.idleSeconds)}`} />
            </div>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

function RoomTotals({ data }: { data: OpsRooms }) {
  const stalled = data.rooms.filter(room => room.stalled).length;
  return (
    <section className="section-block" aria-labelledby="room-totals-heading">
      <div className="section-head">
        <h2 className="section-title" id="room-totals-heading">Live room totals</h2>
        <p className="section-description">Every room the server holds, including any the table leaves out.</p>
      </div>
      <div className="tile-grid--six">
        <RoomMetric id="rooms-all" label="Rooms (all)" value={data.totals.rooms} unit="rooms" />
        <RoomMetric id="lobbies" label="Lobbies" value={data.totals.lobby} unit="rooms" footnote="Waiting to start." />
        <RoomMetric id="playing" label="Playing" value={data.totals.playing} unit="rooms"
          footnote={data.rooms.length ? `Stalled in the list: ${formatCount(stalled)}` : undefined} />
        <RoomMetric id="humans-seated" label="Humans seated" value={data.totals.humans} unit="seats" footnote="Connected players." />
        <RoomMetric id="bots-seated" label="Bots seated" value={data.totals.bots} unit="seats" footnote="House seats." />
        <RoomMetric id="room-reconnects" label="Room reconnects" value={data.sinceStart?.reconnects} unit="seats"
          footnote="Back inside grace, since start." />
      </div>
    </section>
  );
}

function RoomMix({ data }: { data: OpsRooms }) {
  const { rooms, lobby, playing, humans, bots } = data.totals;
  const listed = data.rooms.length;
  return (
    <SectionCard title="Room mix">
      <div className="ops-block">
        <h3 className="ops-subhead">By phase, all rooms</h3>
        <ShareList label="Rooms by phase" total={rooms} items={[
          { label: 'Playing', value: playing },
          { label: 'Lobby', value: lobby },
          { label: 'Finished', value: rooms - lobby - playing },
        ]} />
      </div>
      <div className="ops-block">
        <h3 className="ops-subhead">Taken seats</h3>
        <ShareList label="Seats by player type" total={humans + bots} items={[
          { label: 'Humans', value: humans }, { label: 'Bots', value: bots },
        ]} />
      </div>
      {listed ? (
        <div className="ops-block">
          <h3 className="ops-subhead">Visibility, listed rooms</h3>
          <ShareList label="Listed rooms by visibility" total={listed} items={[
            { label: 'Public', value: data.rooms.filter(room => room.visibility === 'public').length },
            { label: 'Private', value: data.rooms.filter(room => room.visibility === 'private').length },
          ]} />
        </div>
      ) : null}
    </SectionCard>
  );
}

function LiveRooms({ data, stale }: { data: OpsRooms; stale: boolean }) {
  const { total, limit } = data;
  const returned = data.returned ?? data.rooms.length;
  const truncated = typeof total === 'number' && total > returned;
  return (
    <div className={stale ? 'stack is-stale' : 'stack'}>
      <StalledRooms rooms={data.rooms} capped={truncated} />
      <RoomTotals data={data} />

      {truncated ? (
        <StateDisplay
          compact
          state="partial"
          title={`Showing the newest ${formatCount(returned)} of ${formatCount(total)} rooms`}
          detail={`Server cap ${formatCount(limit)}. Totals still cover all ${formatCount(total)}.`}
        />
      ) : null}
      {data.rooms.length === 0 ? (
        <StateDisplay compact state="empty" title="No rooms held" detail="No rooms held right now." />
      ) : null}

      <Grid layout="main-aside" align="start">
        <SectionCard
          title="Live rooms"
          description="Newest first. Idle is time since the game last moved."
          flush
          actions={<StatusBadge state={truncated ? 'partial' : 'ok'} tone={truncated ? 'warn' : 'neutral'} label={`Shown: ${formatCount(returned)}`} />}
        >
          <DataTable
            dense
            caption="Live rooms with pseudonymous IDs, phase, seats, age, idle time and stall flags"
            columns={roomColumns}
            rows={data.rooms}
            rowKey={row => row.id}
            emptyState={<StateDisplay compact state="empty" detail="No rooms are currently held by the server." />}
          />
        </SectionCard>
        <RoomMix data={data} />
      </Grid>
    </div>
  );
}

function JoinFunnelPanel({ result }: { result: LoadResult<JoinFunnel> }) {
  const [selected, setSelected] = useState<WindowKey>('processLifetime');
  const data = result.data;
  const windowView = data?.windows?.[selected];
  return (
    <SectionCard
      title="Join funnel"
      className="funnel-card"
      description="Room entries. A reconnect inside the grace period is not a join."
      actions={data ? <SegmentedControl label="Join funnel window" options={FUNNEL_WINDOWS} value={selected} onChange={setSelected} /> : undefined}
    >
      {result.status === 'loading' ? <><StateDisplay state="loading" /><SkeletonTiles className="tile-grid--five" count={5} /></> : null}
      {result.status === 'failure' ? (
        <StateDisplay
          compact
          state={failureState(result.error.kind, false)}
          title={failureCopy(result.error, 'Join funnel').title}
          detail={`${failureCopy(result.error, 'Join funnel').detail} The rooms table is not affected.`}
        />
      ) : null}
      {data && !windowView ? (
        <StateDisplay compact state="unobserved" detail="The server did not report this window." />
      ) : null}
      {windowView ? <FunnelWindowView data={data} windowView={windowView} selected={selected} /> : null}
    </SectionCard>
  );
}

function coverageCopy(data: JoinFunnel | undefined, windowView: FunnelWindow, selected: WindowKey): string {
  if (selected === 'processLifetime' && data?.processStartedAt) {
    return `Counting since ${formatUtc(data.processStartedAt)} (up ${formatUptime(data.uptimeSeconds)}). Counts reset on restart.`;
  }
  return windowView.coveredSeconds === undefined
    ? 'Counts reset on restart.'
    : `Covers ${formatSeconds(windowView.coveredSeconds)} of uptime. Counts reset on restart.`;
}

// A sum of two counters is only stated when the server reported both.
function ofTotal(first: number | undefined, second: number | undefined, noun: string): string | undefined {
  return first === undefined || second === undefined ? undefined : `Of ${formatCount(first + second)} ${noun}.`;
}

function FunnelWindowView({ data, windowView, selected }: { data: JoinFunnel | undefined; windowView: FunnelWindow; selected: WindowKey }) {
  const rejections = windowView.joinRejections;
  const recovered = windowView.reconnects?.recovered_within_grace;
  const expired = windowView.reconnects?.grace_expired;
  return (
    <>
      <p className="ops-note">{coverageCopy(data, windowView, selected)}</p>
      <div className="tile-grid--five">
        <RoomMetric id="room-creates" label="Rooms created" value={windowView.roomCreates} />
        <RoomMetric id="join-successes" label="Successful joins" value={windowView.joinSuccesses} />
        <RoomMetric id="join-rejections" label="Join rejections" value={rejections?.total}
          footnote={ofTotal(rejections?.total, windowView.joinSuccesses, 'join attempts')} />
        <RoomMetric id="reconnects-recovered" label="Reconnected in grace" value={recovered} unit="seats"
          footnote={ofTotal(recovered, expired, 'dropped seats')} />
        <RoomMetric id="reconnect-grace-expired" label="Grace expired" value={expired} unit="seats" />
      </div>

      <Grid layout="two" align="start">
        <div className="ops-block">
          <h3 className="ops-subhead">Rejection reasons</h3>
          <ShareList label="Join rejections by reason" total={rejections?.total} items={REJECTION_REASONS
            .map(reason => ({ label: REJECTION_LABELS[reason] ?? reason, value: rejections?.[reason] }))
            .sort((a, b) => (b.value ?? -1) - (a.value ?? -1))} />
        </div>
        <div className="ops-block">
          <h3 className="ops-subhead">Lobby to first round</h3>
          <LobbyLatency latency={windowView.lobbyToFirstRound} />
        </div>
      </Grid>
    </>
  );
}

function LobbyLatency({ latency }: { latency: FunnelWindow['lobbyToFirstRound'] }) {
  if (!latency) {
    return <StateDisplay compact state="unobserved" detail="No lobby-to-first-round summary for this window." />;
  }
  const footnote = withheldCopy(latency.minimumSamples);
  return (
    <div className="ops-tiles">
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
        description="IDs are hashed. No room codes, nicknames or chat."
        actions={<a className={buttonClassName({ variant: 'ghost', size: 'small' })} href="/admin/legacy?tab=rooms">Open in legacy console</a>}
      />

      {rooms.result.status === 'loading' ? <><StateDisplay state="loading" /><RoomsFootprint /></> : null}
      {roomsFailure ? <RoomsFailure failure={roomsFailure} hasSnapshot={data !== undefined} /> : null}

      {data ? <LiveRooms data={data} stale={roomsFailure !== null} /> : null}

      <JoinFunnelPanel result={funnel.result} />
    </div>
  );
}
