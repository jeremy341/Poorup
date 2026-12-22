import type { PlayerCardActions, PlayerCardModel, PlayerHistoryRow, PlayerRecentMatch } from './desktop/playerView.js';
import { PixelFace } from './PixelFace';

// Matches closeButtonHTML, which the HTML renderer keeps using.
function CloseButton() {
  return <button className="btn-dark surface-close social-close" id="player-modal-close" type="button" aria-label="Close player profile" title="Close player profile">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close" /></svg>
  </button>;
}

function Head({ eyebrow, name, description }: { eyebrow: string; name: string; description: string }) {
  return <div className="social-surface-head">
    <div>
      <div className="t-micro g400">{eyebrow}</div>
      <h2 className="t-section g100" id="player-modal-title">{name}</h2>
      <p className="t-body ink-2" id="player-modal-description">{description}</p>
    </div>
    <CloseButton />
  </div>;
}

function Action({ action, disabled, label }: { action: string; disabled: boolean; label: string }) {
  return <button className="btn-dark" type="button" data-player-action={action} disabled={disabled}><span className="t-label f11">{label}</span></button>;
}

function Actions({ actions }: { actions: PlayerCardActions }) {
  if (actions.kind === 'note') return <>
    <p className="t-micro ink-3 player-profile-actions-note">{actions.note}</p>
    {actions.removeComputer && <button className="cta-red" type="button" data-player-action="remove-computer"><span className="cta-text cta-text-sm">Remove computer player</span></button>}
  </>;
  return <>
    <button className="cta-red" type="button" data-player-action="friend" disabled={actions.friendDisabled}><span className="cta-text cta-text-sm">{actions.friendLabel}</span></button>
    <Action action="invite" disabled={false} label="INVITE TO ROOM" />
    <Action action="history" disabled={actions.historyDisabled} label="MATCH HISTORY" />
    <Action action="block" disabled={false} label="BLOCK" />
    <Action action="report" disabled={false} label="REPORT" />
  </>;
}

function Fact({ label, value, tone }: { label: string; value: string; tone: string }) {
  return <div><span className="t-micro ink-3">{label}</span><strong className={'t-label f13 ' + tone}>{value}</strong></div>;
}

function Recent({ matches }: { matches: readonly PlayerRecentMatch[] }) {
  return <section className="player-profile-recent">
    <div className="t-micro g400">RECENT MATCHES</div>
    {matches.length ? matches.map((match, index) => <div className="player-profile-match" key={index}>
      <span className="t-micro ink-3">{match.date}</span>
      <strong className={'t-label f11 ' + match.tone}>{match.placement}</strong>
      <span className="t-micro ink-3">{`${match.players} PLAYERS · ${match.events} EVENTS`}</span>
    </div>) : <span className="t-micro ink-3">NO PUBLIC MATCHES YET.</span>}
  </section>;
}

function HistoryRow({ row }: { row: PlayerHistoryRow }) {
  return <article className={'player-history-row' + (row.won ? ' is-win' : '') + (row.bankrupt ? ' is-bankrupt' : '')}>
    <div className="player-history-main">
      <span className="t-micro ink-3">{row.date}</span>
      <strong className={'t-label f12 ' + row.tone}>{row.result}</strong>
    </div>
    <div className="player-history-meta">
      <span className="t-micro ink-3">{row.players + ' PLAYERS'}</span>
      <span className="t-micro ink-3">{row.deeds + ' DEEDS'}</span>
      <span className={'t-micro ' + row.eventsTone}>{row.events + ' EVENTS'}</span>
      <span className={'t-micro ' + row.combosTone}>{row.combos + ' COMBOS'}</span>
    </div>
  </article>;
}

type HistoryModel = Extract<PlayerCardModel, { kind: 'history' }>;

function History({ name, scopes, rows }: HistoryModel) {
  return <>
    <Head eyebrow="PLAYER RECORD · SHARED VIEW" name={name} description="Recent match records visible to you." />
    <div className="player-history-scopes" role="tablist" aria-label="Match history scope">
      {scopes.map(({ id, label, active }) => <button key={id} className={'player-history-scope' + (active ? ' is-active' : '')}
        type="button" role="tab" data-player-history-scope={id} aria-selected={active}><span className="t-label f11">{label}</span></button>)}
    </div>
    <div className="player-history-list thin-scroll">
      {rows.length ? rows.map((row, index) => <HistoryRow key={index} row={row} />)
        : <p className="t-body ink-3 social-empty">NO MATCHES IN THIS HISTORY VIEW.</p>}
    </div>
    <button className="btn-dark social-back" id="player-modal-back" type="button"><span className="t-label f11">BACK TO PLAYER</span></button>
  </>;
}

type ProfileModel = Extract<PlayerCardModel, { kind: 'profile' }>;

function Profile({ name, presence, face, facts, actions, voteKick, recent }: ProfileModel) {
  return <>
    <Head eyebrow="PLAYER CARD · IN THIS ROOM" name={name} description="Public details only. Private cash, loans, and hidden records stay hidden." />
    <div className="player-profile-head">
      <div className="player-profile-avatar"><PixelFace {...face} /></div>
      <div><strong className="t-label f14 g100">{name}</strong><span className="t-micro ink-3">{presence}</span></div>
    </div>
    <div className="player-profile-facts">
      <Fact label="GAMES" value={facts.games} tone="g100" />
      <Fact label="WINS" value={facts.wins} tone="green" />
      <Fact label="ACHIEVEMENTS" value={facts.achievements} tone="g300" />
      <Fact label="MUTUAL FRIENDS" value={facts.mutual} tone="g300" />
    </div>
    <div className="player-profile-actions"><Actions actions={actions} /></div>
    {voteKick && <div className="player-profile-votekick">
      <button className="btn-dark" type="button" data-player-action="vote-kick" disabled={voteKick.disabled}
        aria-describedby={voteKick.disabled ? 'player-votekick-help' : undefined}><span className="t-label f11">START VOTE KICK</span></button>
      <span className="t-micro ink-3" id="player-votekick-help">{voteKick.help}</span>
    </div>}
    {recent && <Recent matches={recent} />}
  </>;
}

export function PlayerCard(model: PlayerCardModel) {
  return model.kind === 'history' ? <History {...model} /> : <Profile {...model} />;
}
