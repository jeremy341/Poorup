import { memo, useEffect, useReducer } from 'react';
import { PixelFace } from './PixelFace';
import type { PixelFace as PixelFaceModel } from './contracts';

interface Seat {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly spectating: boolean;
  readonly eliminated: boolean;
  readonly online: boolean;
  readonly nameColor?: string;
  readonly role: 'host' | 'computer' | null;
  readonly status: string;
  readonly cash: string;
  readonly avatar: PixelFaceModel;
  readonly timer: { readonly playerId: string; readonly deadline: number } | null;
}

export interface PlayerRailModel {
  readonly players: readonly Seat[];
  readonly addSeat: boolean;
  readonly marks: {
    readonly arrow: readonly string[];
    readonly crown: readonly string[];
    readonly fill: string;
  };
  readonly now: () => number;
  readonly formatTime: (remaining: number) => string;
  readonly urgentMs: number;
}

function Mark({ rows, size, fill }: { rows: readonly string[]; size: number; fill: string }) {
  const width = Math.max(...rows.map(row => row.length));
  return <svg width={width * size} height={rows.length * size} viewBox={`0 0 ${width} ${rows.length}`} shapeRendering="crispEdges" aria-hidden="true">
    {rows.map((row, y) => Array.from(row, (pixel, x) => pixel === '1' ? <rect key={`${y}:${x}`} x={x} y={y} width="1" height="1" fill={fill} /> : null))}
  </svg>;
}

const SeatRow = memo(function SeatRow({ seat, marks, remaining, time, urgent }: {
  seat: Seat; marks: PlayerRailModel['marks']; remaining: number | null; time: string; urgent: boolean;
}) {
  const dotStyle = seat.online
    ? { background: '#35a653', boxShadow: '0 0 5px rgb(53 166 83 / 60%)' }
    : { background: '#3a382a', boxShadow: 'none' };
  return <button className={`player-row player-row-action${seat.active ? ' is-active' : ''}${seat.spectating ? ' is-spectating' : ''}${seat.eliminated ? ' is-eliminated' : ''}`}
    type="button" data-player-id={seat.id}
    aria-label={`Open player card for ${seat.name}${seat.spectating ? ', spectating' : seat.eliminated ? ', bankrupt' : ''}`}>
    {seat.active && <span className="player-row-arrow"><Mark rows={marks.arrow} size={3} fill={marks.fill} /></span>}
    <div className={`player-row-avatar${seat.spectating ? ' player-row-avatar-spectating' : ''}`}><PixelFace {...seat.avatar} /></div>
    <div className="player-row-main">
      <div className="player-row-nameline">
        {seat.active && <Mark rows={marks.crown} size={2} fill={marks.fill} />}
        <span className="t-label player-row-name" style={{ color: seat.nameColor }}>{seat.name}</span>
        {seat.role && <span className={`player-row-tag player-row-tag-${seat.role} t-micro`}>{seat.role.toUpperCase()}</span>}
        {seat.timer && remaining !== null && <span className="player-row-timer" data-timer-player={seat.timer.playerId}
          data-urgent={String(urgent)} role="timer" title={`${seat.name} is inactive and will be removed when this reaches 0:00`}
          aria-label={`${seat.name} inactive, ${time} left`}>{time}</span>}
      </div>
      {seat.spectating && <span className="t-micro player-row-spectating-label">SPECTATING</span>}
      <div className="t-label player-row-cash numeric">{'$' + seat.cash}</div>
    </div>
    <div className="player-row-right">
      {seat.eliminated ? <span className="player-row-dot player-row-dot-spectating" /> : <span className="player-row-dot" style={dotStyle} />}
      <span className="t-micro ink-3">{seat.status}</span>
    </div>
  </button>;
});

export function PlayerRail({ players, addSeat, marks, now, formatTime, urgentMs }: PlayerRailModel) {
  // Countdown-only paint. Keep one local timer per rail, never one per seat.
  // No wire traffic, no mutation of room data, and no competing announcer.
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const serverNow = now();
  const running = players.some(({ timer }) => timer !== null && timer.deadline > serverNow);
  useEffect(() => {
    if (!running) return;
    const clock = window.setInterval(tick, 1000);
    return () => window.clearInterval(clock);
  }, [running]);

  return <>
    {players.map(seat => {
      const remaining = seat.timer ? Math.max(0, seat.timer.deadline - serverNow) : null;
      return <SeatRow key={seat.id} seat={seat} marks={marks} remaining={remaining}
        time={remaining === null ? '' : formatTime(remaining)} urgent={remaining !== null && remaining <= urgentMs} />;
    })}
    {addSeat && <button className="player-add-row" type="button" data-add-computer="">
      <span className="player-row-avatar" aria-hidden="true">+</span>
      <span className="t-label">Add computer player</span>
    </button>}
  </>;
}
