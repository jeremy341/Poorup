type Ballot = Readonly<{
  kind: 'ballot'; voteId: string; target: string; status: string; active: boolean; seconds: number;
  yes: number; no: number; needed: number; eligible: number; progress: number;
  result: string; note: string; isTarget: boolean; disabled: boolean; announcement: string;
}>;
export type RoomVoteModel = Ballot | Readonly<{kind: 'confirm'; target: string}> | Readonly<{kind: 'feedback'; text: string}>;

function Count({ label, value, attribute }: {label: string; value: number; attribute: string}) {
  return <div><span className="t-micro ink-3">{label}</span><strong {...{ [attribute]: '' }}>{value}</strong></div>;
}

export function RoomVote(v: RoomVoteModel) {
  if (v.kind === 'feedback') return <p className="room-vote-panel panel noise t-body" role="status" aria-live="polite">{v.text}</p>;
  if (v.kind === 'confirm') return <section className="room-vote-panel panel noise" aria-labelledby="room-vote-title">
    <div className="room-vote-head"><div><span className="t-micro g400">ROOM VOTE · CONFIRM</span><h2 className="t-section g100" id="room-vote-title">{'Remove ' + v.target + '?'}</h2></div>
      <button type="button" className="btn-dark" data-votekick-action="cancel"><span className="t-label f11">CANCEL</span></button></div>
    <p className="t-body ink-2">If passed, this player leaves this room. Their assets and debts are settled.</p>
    <button type="button" className="cta-red room-vote-confirm" data-votekick-action="start"><span className="cta-text cta-text-sm">START THE VOTE</span></button>
  </section>;
  return <section key={v.voteId} className="room-vote-panel panel noise" aria-labelledby="room-vote-title">
    <div className="room-vote-head"><div><span className="t-micro g400">ROOM VOTE · <span data-votekick-label="">{v.status}</span></span><h2 className="t-section g100" id="room-vote-title">{v.target}</h2></div>
      {v.active ? <span className="room-vote-expiry" data-votekick-expiry="" aria-label={v.seconds + ' seconds remaining'}>{v.seconds + 's'}</span>
        : <button type="button" className="btn-dark" data-votekick-action="dismiss"><span className="t-label f11">DISMISS</span></button>}</div>
    <div className="room-vote-counts"><Count label="YES" attribute="data-votekick-yes" value={v.yes}/><Count label="NO" attribute="data-votekick-no" value={v.no}/><Count label="NEEDED" attribute="data-votekick-needed" value={v.needed}/></div>
    <div className="room-vote-progress" data-votekick-progress="" role="progressbar" aria-label="Yes votes" aria-valuemin={0} aria-valuemax={v.eligible} aria-valuenow={v.yes}><span style={{ width: v.progress + '%' }}/></div>
    <p className="t-body ink-2 room-vote-consequence" data-votekick-consequence="">{v.result}</p>
    <p className="t-body ink-2" data-votekick-note="" tabIndex={-1}>{v.note}</p>
    {v.active && !v.isTarget && <div className="room-vote-actions">
      <button type="button" className="cta-red" data-votekick-choice="yes" disabled={v.disabled}><span className="cta-text cta-text-sm">VOTE YES</span></button>
      <button type="button" className="btn-dark" data-votekick-choice="no" disabled={v.disabled}><span className="t-label f11">VOTE NO</span></button>
    </div>}
    <span className="sr-only" data-votekick-status="" role="status" aria-live={v.announcement ? 'polite' : 'off'}>{v.announcement}</span>
  </section>;
}
