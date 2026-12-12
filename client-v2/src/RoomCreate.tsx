import type { RoomCreateModel } from './contracts';
import { isValidRoomCode } from './desktop/rooms.js';

export function RoomCreate({ name, code, visibility, invalid, onName, onCode, onVisibility, onCodeAttempted, onCreate }: RoomCreateModel) {
  const privateRoom = visibility === 'private';
  const validCode = isValidRoomCode(code);
  const blocked = privateRoom && !validCode;
  return <>
    <p className="t-body ink-2 rooms-copy">Set the table. Pick who can find it.</p>
    <div className="room-create-form">
      <label className="room-create-field">
        <span className="t-label f12 g-muted">Table Name</span>
        <input className="field room-create-input" id="room-create-name" name="roomName" maxLength={18} inputMode="text" autoComplete="off" placeholder="Leave blank for a house name" value={name} onChange={event => onName(event.currentTarget.value)} />
      </label>
      <div className="room-create-field">
        <span className="t-label f12 g-muted" id="room-create-visibility-label">Room Visibility</span>
        <div className="room-create-visibility-selector" id="room-create-visibility-selector" role="group" aria-labelledby="room-create-visibility-label">
          <button type="button" className={privateRoom ? 'room-create-visibility-option' : 'room-create-visibility-option is-active'} data-vis="public" aria-pressed={!privateRoom} onClick={() => onVisibility('public')}>
            <span className="t-label f12 g100">OPEN (PUBLIC)</span><span className="t-body ink-2">Anyone can find this table.</span>
          </button>
          <button type="button" className={privateRoom ? 'room-create-visibility-option is-active' : 'room-create-visibility-option'} data-vis="private" aria-pressed={privateRoom} onClick={() => onVisibility('private')}>
            <span className="t-label f12 g100">PRIVATE (INVITE ONLY)</span><span className="t-body ink-2">Guests need your code.</span>
          </button>
        </div>
      </div>
      <div className={privateRoom ? 'room-create-field' : 'room-create-field is-hidden'} id="room-create-private-code-field">
        <label className="t-label f12 g-muted" htmlFor="room-create-code">Private Room Code</label>
        <div className="room-create-code-entry">
          <input className="field room-create-input room-create-code" id="room-create-code" name="privateRoomCode" maxLength={6} minLength={6} inputMode="text" pattern="[A-Za-z0-9]{6}" placeholder="ABC123" autoComplete="off" spellCheck={false} aria-invalid={invalid} value={code}
            onChange={event => onCode(event.currentTarget.value)} onBlur={onCodeAttempted} onKeyDown={event => { if (event.key === 'Enter' && blocked) onCodeAttempted(); }} />
          <span className={`t-micro room-create-code-status${privateRoom ? validCode ? ' is-valid' : ' is-invalid' : ''}`} id="room-create-code-status" aria-live="polite">
            {!privateRoom ? 'NOT NEEDED FOR PUBLIC TABLES' : validCode ? 'READY' : `${code.length}/6 CHARACTERS`}
          </span>
        </div>
        <span className="t-body ink-2 room-create-code-help" id="room-create-code-help">Hand this code to your guests.</span>
      </div>
      <p className="t-body ink-2 room-create-local" id="room-create-local-note">You can set the board and rules in the lobby.</p>
      <button className="cta-red room-create-btn" type="button" id="room-create-btn" disabled={blocked} aria-describedby={blocked ? 'room-create-code-status' : undefined} onClick={() => onCreate(name)}><span className="cta-text f20">Create &amp; Host Table</span></button>
    </div>
  </>;
}
