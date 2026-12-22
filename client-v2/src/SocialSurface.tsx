import type { SocialBody, SocialRequestView, SocialRow, SocialSurfaceModel } from './desktop/socialView.js';
import { PixelFace } from './PixelFace';

type Row = SocialRow | null;
type Body = SocialBody<Row>;

function PlayerRow({ row }: { row: Row }) {
  if (!row) return null;
  const { id, name, line, face, action } = row;
  return <div className="social-player-row">
    <div className="social-player-avatar"><PixelFace {...face} /></div>
    <div className="social-player-main">
      <strong className="t-label f12 g100">{name}</strong>
      <span className="t-micro ink-3">{line}</span>
    </div>
    <button className="btn-dark social-player-open" type="button" data-social-player={id}>
      <span className="t-label f11">{action}</span>
    </button>
  </div>;
}

function PlayerRows({ rows }: { rows: readonly Row[] }) {
  return rows.map((row, index) => <PlayerRow key={index} row={row} />);
}

function Empty({ children }: { children: string }) {
  return <p className="t-body ink-3 social-empty">{children}</p>;
}

function RequestButton({ request, label, className = 'btn-dark', ...attributes }: {
  request: SocialRequestView<Row>;
  label: string;
  className?: string;
  'data-social-request'?: 'accept' | 'decline';
  'data-social-request-cancel'?: '';
}) {
  return <button className={className} type="button" {...attributes} data-friendship-id={request.id}
    disabled={request.pending} aria-busy={request.pending ? true : undefined}><span className="t-label f11">{label}</span></button>;
}

function Requests({ incoming, outgoing }: Extract<Body, { kind: 'requests' }>) {
  if (!incoming.length && !outgoing.length) return <Empty>NO PENDING REQUESTS.</Empty>;
  return <>
    {incoming.map((request, index) => <div className="social-request-row" key={'in:' + index}>
      <PlayerRow row={request.row} />
      <div className="social-request-actions">
        <RequestButton request={request} label="ACCEPT" className="btn-dark social-request-accept" data-social-request="accept" />
        <RequestButton request={request} label="DECLINE" data-social-request="decline" />
      </div>
    </div>)}
    {outgoing.map((request, index) => <div className="social-request-row" key={'out:' + index}>
      <PlayerRow row={request.row} />
      <div className="social-request-actions">
        <span className="t-micro ink-3">REQUEST SENT</span>
        <RequestButton request={request} label="CANCEL" data-social-request-cancel="" />
      </div>
    </div>)}
  </>;
}

function Invites({ invites }: Extract<Body, { kind: 'invites' }>) {
  if (!invites.length) return <Empty>NO ROOM INVITES.</Empty>;
  return invites.map((invite, index) => <div className="social-invite-row" key={index}>
    <div>
      <strong className="t-label f12 g100">{invite.roomName}</strong>
      <span className="t-micro ink-3">{`${invite.visibility} ROOM · EXPIRES ${invite.expires}`}</span>
    </div>
    <div className="social-request-actions">
      <button className="cta-red" type="button" data-social-invite="accept" data-invite-id={invite.id}><span className="cta-text cta-text-sm">JOIN</span></button>
      <button className="btn-dark" type="button" data-social-invite="decline" data-invite-id={invite.id}><span className="t-label f11">DECLINE</span></button>
    </div>
  </div>);
}

function Recent({ rows }: Extract<Body, { kind: 'recent' }>) {
  return <div className="recent-players-wrap">
    <div className="recent-players-actions">
      <span className="t-micro ink-3">LAST 30 DAYS · 20 PLAYERS MAX</span>
      <div className="recent-players-clear">
        <button className="btn-dark" type="button" data-social-clear-recent=""><span className="t-label f11">CLEAR RECENT PLAYERS</span></button>
        <span className="t-micro ink-3">Removes this list only; friends stay.</span>
      </div>
    </div>
    {rows.length ? <PlayerRows rows={rows} /> : <Empty>NO RECENT PLAYERS YET. COMPLETE A MATCH TO BUILD YOUR TABLE HISTORY.</Empty>}
  </div>;
}

function Notifications({ notifications }: Extract<Body, { kind: 'notifications' }>) {
  if (!notifications.length) return <Empty>NO NOTIFICATIONS.</Empty>;
  return notifications.map((note, index) => <div className={'social-notification-row' + (note.unread ? ' is-unread' : '')} key={index}>
    <div>
      <strong className="t-label f12 g100">{note.title}</strong>
      <span className="t-body ink-2">{note.body}</span>
      <span className="t-micro ink-3">{note.date}</span>
    </div>
    {note.unread && <button className="btn-dark" type="button" data-notification-read={note.id}><span className="t-label f11">READ</span></button>}
  </div>);
}

function FeedBody({ body }: { body: Body }) {
  switch (body.kind) {
    case 'signin': return <div className="social-signin-note">
      <span className="t-label f13 g100">ACCOUNT REQUIRED</span>
      <p className="t-body ink-2">Create an account to keep friends, invitations, and social history across rooms.</p>
    </div>;
    case 'friends': return body.emptyMessage ? <Empty>{body.emptyMessage}</Empty> : <PlayerRows rows={body.rows} />;
    case 'requests': return <Requests {...body} />;
    case 'invites': return <Invites {...body} />;
    case 'recent': return <Recent {...body} />;
    case 'notifications': return <Notifications {...body} />;
  }
}

// Matches tableReturnBarHTML, which the HTML renderer keeps using.
function ReturnBar({ closeId, label, roomCode }: NonNullable<SocialSurfaceModel['returnBar']>) {
  return <div className="table-return-bar">
    <button className="btn-dark social-close table-return-btn" id={closeId} type="button"
      aria-label={`Back to table. Closes ${label}; your seat and the game keep running.`}>
      <span className="table-return-arrow" aria-hidden="true">‹</span><span className="t-label f11">BACK TO TABLE</span>
    </button>
    <span className="t-micro ink-3 table-return-note">{`TABLE STAYS LIVE${roomCode ? ` · ROOM ${roomCode}` : ''} · YOUR SEAT AND TURN ARE UNAFFECTED`}</span>
  </div>;
}

function Hero({ surfaceKey, friendsCount, pendingCount, inboxCount }: SocialSurfaceModel) {
  return <section className="social-hero panel noise">
    <div className="social-hero-mark"><img src="/assets/social-network.svg" alt="" width="32" height="32" /></div>
    <div className="social-hero-copy">
      <span className="t-micro g400">PARLOR SOCIAL · PLAYER INDEX</span>
      <h2 className="t-section g100" id={`social-${surfaceKey}-title`}>People who keep the table moving</h2>
      <p className="t-body ink-2" id={`social-${surfaceKey}-description`}>Find people by their unique username, then manage friends and room invites without leaving the parlor.</p>
    </div>
    <div className="social-hero-stats">
      <div><span className="t-micro ink-3">FRIENDS</span><strong className="t-label f20 g100">{friendsCount}</strong></div>
      <div><span className="t-micro ink-3">PENDING</span><strong className="t-label f20 g300">{pendingCount}</strong></div>
      <div><span className="t-micro ink-3">INBOX</span><strong className="t-label f20 green">{inboxCount}</strong></div>
    </div>
  </section>;
}

function SyncStatus({ sync }: Pick<SocialSurfaceModel, 'sync'>) {
  if (!sync) return null;
  if (sync.kind === 'loading') return <p className="t-micro ink-3 social-sync-status" data-social-sync-status="" aria-live="polite">{sync.message}</p>;
  return <div className="social-sync-status social-sync-error" data-social-sync-status="" role="alert">
    <p className="t-body ink-2">{sync.message}</p>
    <button className="btn-dark" type="button" data-social-retry=""><span className="t-label f11">TRY AGAIN</span></button>
  </div>;
}

function SearchResults({ searchResults }: Pick<SocialSurfaceModel, 'searchResults'>) {
  switch (searchResults.kind) {
    case 'none': return null;
    case 'searching': return <p className="t-micro ink-3" data-social-search-status="" aria-live="polite">SEARCHING…</p>;
    case 'error': return <p className="t-micro red" data-social-search-status="" role="alert">{searchResults.message}</p>;
    case 'no-match': return <p className="t-micro ink-3">NO EXACT USERNAME MATCH.</p>;
    case 'rows': return <PlayerRows rows={searchResults.rows} />;
  }
}

function Search({ surfaceKey, searchValue, searchResults }: SocialSurfaceModel) {
  const id = `social-${surfaceKey}-search`;
  return <div className="social-search-band panel noise">
    <form className="social-search" data-social-search-form="" id={`${id}-form`}>
      <div className="social-search-row">
        <label className="social-search-label" htmlFor={`${id}-input`}>
          <span className="t-micro g400">FIND A PLAYER</span>
          <input className="field" id={`${id}-input`} data-social-search-input="" name="username" autoComplete="off"
            placeholder="SEARCH USERNAME…" maxLength={16} pattern="[A-Za-z0-9_]{3,16}" defaultValue={searchValue}
            aria-describedby={`${id}-help`} />
          <span className="t-micro ink-3" id={`${id}-help`}>Unique usernames only · 3–16 characters</span>
        </label>
        <button className="btn-dark social-search-submit" type="submit"><span className="t-label f11">FIND</span></button>
      </div>
      <div className="social-search-results" data-social-search-results="" id={`${id}-results`}><SearchResults searchResults={searchResults} /></div>
    </form>
  </div>;
}

function Roster({ roster }: Pick<SocialSurfaceModel, 'roster'>) {
  if (roster.kind === 'rows') return <PlayerRows rows={roster.rows} />;
  return <div className="social-context-empty">{roster.kind === 'no-room'
    ? <><span className="t-micro g400">NO ACTIVE ROOM</span><span className="t-body ink-2">Join a table to see the people currently sharing it.</span></>
    : <span className="t-micro ink-3">ONLY YOU AT THE TABLE</span>}</div>;
}

function Network(model: SocialSurfaceModel) {
  const { surfaceKey } = model;
  return <div className="social-network-grid">
    <aside className="social-network-rail panel noise">
      <div className="social-rail-head"><span className="t-micro g400">NETWORK</span><span className="t-micro ink-3">{model.networkLabel}</span></div>
      <nav className="social-rail-nav" aria-label="Social views">
        {model.tabs.map(({ id, label, count, active }) => <button key={id} className={'social-tab' + (active ? ' is-active' : '')}
          type="button" aria-pressed={active} data-social-tab={id}>
          <span className="t-label f11">{label}</span><span className="social-tab-count">{count}</span>
        </button>)}
      </nav>
    </aside>
    <section className="social-feed panel noise" tabIndex={0} aria-labelledby={`social-${surfaceKey}-feed-title`}>
      <div className="social-feed-head">
        <div><span className="t-micro g400">ACTIVE FEED</span><h3 className="t-section g100" id={`social-${surfaceKey}-feed-title`}>{model.activeLabel}</h3></div>
        <span className="t-micro ink-3">{model.feedSource}</span>
      </div>
      <div className="social-surface-body thin-scroll"><FeedBody body={model.body} /></div>
    </section>
    <aside className="social-context panel noise" aria-labelledby={`social-${surfaceKey}-context-title`}>
      <div className="social-context-head">
        <div><span className="t-micro g400">TABLE CONTEXT</span><h3 className="t-section g100" id={`social-${surfaceKey}-context-title`}>People nearby</h3></div>
        <span className="t-micro ink-3">{model.phaseLabel}</span>
      </div>
      <div className="social-context-stats">
        <div><span className="t-micro ink-3">ROOM</span><strong className="t-label f11 g100">{model.roomValue}</strong></div>
        <div><span className="t-micro ink-3">SEATED</span><strong className="t-label f11 green">{model.seatedValue}</strong></div>
      </div>
      <div className="social-context-roster"><Roster roster={model.roster} /></div>
      <div className="social-context-foot">
        <span className="t-micro g400">PRIVACY</span>
        <span className="t-body ink-2">Only public identity and relationship actions are shown here. Cash, loans, and hidden match details stay private.</span>
      </div>
    </aside>
  </div>;
}

// Matches socialGuestGateHTML, which the HTML renderer keeps using.
function GuestGate({ surfaceKey }: Pick<SocialSurfaceModel, 'surfaceKey'>) {
  const titleId = `social-${surfaceKey}-guest-title`;
  return <section className="social-guest-gate" data-social-guest-gate="" role="status" tabIndex={-1} aria-labelledby={titleId}>
    <div className="social-guest-gate-card">
      <span className="t-micro g400">ACCOUNT GATE</span>
      <h3 className="t-section g100" id={titleId}>YOU DO NOT HAVE AN ACCOUNT</h3>
      <p className="t-body ink-2">Create an account to keep friends, invitations, and social history across rooms.</p>
      <button className="cta-red" type="button" data-social-action="account"><span className="cta-text cta-text-sm">CREATE ACCOUNT</span></button>
    </div>
  </section>;
}

export function SocialSurface(model: SocialSurfaceModel) {
  const { signedIn, returnBar } = model;
  return <div className={'social-page-shell ' + (returnBar ? 'is-modal' : 'is-page')}>
    {returnBar && <ReturnBar {...returnBar} />}
    <Hero {...model} />
    <SyncStatus sync={model.sync} />
    <div className={'social-guest-shell' + (signedIn ? '' : ' is-guest')}>
      <div className="social-guest-content" data-social-guest-content="" aria-hidden={signedIn ? undefined : true}>
        <Search {...model} />
        <Network {...model} />
      </div>
      {!signedIn && <GuestGate surfaceKey={model.surfaceKey} />}
    </div>
  </div>;
}
