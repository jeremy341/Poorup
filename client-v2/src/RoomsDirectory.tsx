import { useEffect, useRef, useState } from 'react';
import type { RoomRow, RoomsDirectoryModel } from './contracts';

function stateColor(state: string): string {
  return state === 'live' ? '#35a653' : state === 'full' ? '#d9a62f' : '#3a382a';
}

function DirectoryRow({ room, onJoin }: { room: RoomRow; onJoin: RoomsDirectoryModel['onJoin'] }) {
  const full = room.seats >= room.cap;
  const privateRoom = room.visibility === 'private';
  const [copyLabel, setCopyLabel] = useState('COPY');
  const feedbackTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);

  async function copyRoomCode() {
    window.clearTimeout(feedbackTimer.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(room.code);
      setCopyLabel('COPIED');
      feedbackTimer.current = window.setTimeout(() => setCopyLabel('COPY'), 900);
    } catch {
      setCopyLabel('COPY FAILED');
    }
  }

  return <div className="room-row">
    <div className="room-main">
      <div className="room-top">
        {privateRoom
          ? <span className="t-label f12 room-code">{room.code}</span>
          : <span className="t-label f12 room-code room-code-public">OPEN TABLE</span>}
        <span className="t-label f13 room-name">{room.name}</span>
        <span className="t-micro g400" style={{ marginLeft: 4 }}>{privateRoom ? 'PRIVATE' : 'PUBLIC · DIRECT JOIN'}</span>
        <span className="room-meta-item room-state-tag"><span className="st-dot" style={{ background: stateColor(room.state) }} /><span className="t-micro ink-3">{room.state}</span></span>
      </div>
      <div className="room-meta">
        <span className="t-micro ink-3 room-meta-item">SEATS {room.seats}/{room.cap}</span>
        <span className="t-micro ink-3 room-meta-item">BANK {room.bank}</span>
        <span className="t-micro g400 room-meta-item">{room.boardVariant.toUpperCase()}</span>
        {room.addOns.length > 0 && <span className="t-micro ink-3 room-meta-item">{room.addOns.join(' · ')}</span>}
        <span className="t-micro g-muted room-meta-item">{room.note}</span>
      </div>
    </div>
    <div className="room-actions">
      <button className="btn-dark" data-join={privateRoom ? room.code : undefined} data-join-id={privateRoom ? undefined : room.roomId} disabled={full} onClick={() => onJoin(room)}>
        <span className="t-label f11">{full ? 'FULL' : 'JOIN'}</span>
      </button>
      {privateRoom && <button className="btn-dark" data-copy={room.code} title="Copy code" onClick={copyRoomCode}><span className="t-label f11">{copyLabel}</span></button>}
    </div>
  </div>;
}

export function RoomsDirectory({ rooms, loading, query, onJoin, onEmptyAction }: RoomsDirectoryModel) {
  if (loading) return <div className="rooms-empty t-body">CHECKING PUBLIC TABLES…</div>;
  if (rooms.length) return rooms.map(room => <DirectoryRow key={room.roomId || room.code} room={room} onJoin={onJoin} />);

  return <div className="rooms-empty t-body">
    {query ? `NO TABLES MATCH "${query.toUpperCase()}".` : 'NO PUBLIC TABLES RIGHT NOW. HOST ONE OR ENTER A CODE.'}
    <div className="rooms-empty-actions">
      <button className="btn-dark" type="button" data-rooms-empty-action="create" onClick={() => onEmptyAction('create')}><span className="t-label f12">HOST A TABLE</span></button>
      <button className="btn-dark" type="button" data-rooms-empty-action="join" onClick={() => onEmptyAction('join')}><span className="t-label f12">ENTER A CODE</span></button>
    </div>
  </div>;
}
