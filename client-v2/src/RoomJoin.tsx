import type { RoomJoinModel } from './contracts';

export function RoomJoin({ code, nickname, signedIn, pending, buttonText, error, invalidCode, onCode, onNickname, onSubmit }: RoomJoinModel) {
  return <>
    <p className="t-body ink-2 rooms-copy" id="join-room-description">{signedIn
      ? 'Enter the room code. Your account display name will be used at the table.'
      : 'Enter the room code and the name you want to use at the table.'}</p>
    <form className="room-create-form" id="join-form" noValidate onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      const data = new FormData(event.currentTarget);
      onSubmit(String(data.get('roomCode') ?? code), String(data.get('nickname') ?? nickname));
    }}>
      <label className="room-create-field" htmlFor="room-join">
        <span className="t-label f12 g-muted">Room Code</span>
        <input className="field room-create-input room-create-code" id="room-join" name="roomCode" maxLength={6} minLength={6} inputMode="text" pattern="[A-Za-z0-9]{6}" placeholder="ABC123" autoComplete="off" spellCheck={false} required value={code} aria-invalid={invalidCode ? true : undefined} onChange={event => onCode(event.currentTarget.value)} />
      </label>
      <label className={signedIn ? 'room-create-field is-hidden' : 'room-create-field'} id="join-nickname-field" htmlFor="join-nickname">
        <span className="t-label f12 g-muted">Player Name</span>
        <input className="field room-create-input" id="join-nickname" name="nickname" maxLength={12} inputMode="text" autoComplete="nickname" placeholder="MARLOWE" required={!signedIn} disabled={signedIn} value={nickname} onChange={event => onNickname(event.currentTarget.value)} />
      </label>
      <p className="account-form-error" id="join-form-error" role="alert" aria-live="assertive">{error}</p>
      <button className="cta-red room-create-btn" type="submit" id="join-room-submit" disabled={pending}><span className="cta-text f20">{buttonText}</span></button>
    </form>
  </>;
}
