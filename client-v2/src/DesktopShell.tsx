import type { GameRoomHeaderModel, PageHeaderModel } from './desktop/headers.js';
import type { HeaderPage } from './desktop/pages.js';
export type { GameRoomHeaderModel, PageHeaderModel } from './desktop/headers.js';
export type { ViewName } from './desktop/pages.js';
export { showDesktopView } from './desktop/pages.js';

const destinations = ['play', 'rooms', 'profile', 'rankings', 'social', 'rules'] as const;

function Brand({ page }: { page: HeaderPage }) {
  const logo = <><img className="hdr-logo" src="/favicon.svg" alt="" width={32} height={32} aria-hidden="true" /><div className="hdr-brand-text"><div className="hdr-wordmark">Poorup</div><div className="t-micro ink-3 hdr-sub">after-hours parlor</div></div></>;
  if (page === 'home') return <div className="hdr-brand">{logo}</div>;
  const label = page === 'about' ? 'Back to the previous view' : 'Back to home';
  return <button className="hdr-brand profile-back page-header-back" type="button" data-page-back=""
    {...(page === 'profile' ? {id:'profile-back-btn'} : page === 'about' ? {'data-about-back':''} : {'data-top-back':'home'})}
    aria-label={label} title={label}><span className="profile-back-arrow" aria-hidden="true">‹</span>{logo}</button>;
}

function Navigation({ page, activeHomeTab, activeSurface }: PageHeaderModel) {
  const home = page === 'home';
  return <nav className="home-nav" id={page + '-nav'} data-global-nav="" aria-label="Parlor navigation">
    {destinations.map((to, i) => {
      const isHomeTab = i < 3;
      const active = to === (isHomeTab ? activeHomeTab : activeSurface);
      return <button key={to} className={'home-nav-tab' + (active ? ' is-active' : '')} id={home ? 'home-' + to + '-tab' : undefined}
        type="button" {...(isHomeTab ? {'data-home-tab':to} : {'data-top-surface':to})}
        aria-current={active ? 'page' : undefined}><span className="t-label f11">{to.toUpperCase()}</span></button>;
    })}
  </nav>;
}

function AudioButton({ page, kind }: { page: HeaderPage; kind: 'sound' | 'music' }) {
  const home = page === 'home';
  const label = kind === 'sound' ? 'Sound effects' : 'Parlor music';
  return <button className="btn-dark audio-toggle" type="button" id={(home ? '' : page + '-') + kind + '-toggle-btn'}
    title={label} aria-label={label} aria-pressed="false">
    <img id={home ? kind + '-toggle-icon' : undefined} loading="lazy" decoding="async" src={'/assets/' + kind + '-off.svg'} alt="" width="24" height="24" />
  </button>;
}

// The same elements stay mounted for the lifetime of the shell. Audio, menus,
// focus restoration and player identity keep their single existing controllers.
export function DesktopPageHeader(model: PageHeaderModel) {
  const { page } = model;
  const home = page === 'home';
  return <>
    <div className="page-header-brand"><Brand page={page} /></div>
    <Navigation {...model} />
    <div className="hdr-right">
      {!home && <span className="hdr-connection" role="status" aria-live="polite">
        <span data-global-online="" aria-hidden="true"><span className="dot dot-green blink" /></span>
        <span className="t-label f11" data-global-connection-label="">CONNECTING…</span>
      </span>}
      <button className="you-chip you-chip-btn" type="button" id={home ? 'open-profile-btn' : undefined} data-global-profile-trigger="" title="Edit profile">
        <span className="you-chip-av" id={home ? 'home-you-avatar' : undefined} data-global-you-avatar="" /><span className="you-chip-text">
          <span className="t-micro g400">you are</span><span className="t-label f12 g300" id={home ? 'home-you-name' : undefined} data-global-you-name="">guest</span>
        </span>
      </button>
      <AudioButton page={page} kind="sound" /><AudioButton page={page} kind="music" />
      {home && <span className="sr-live" id="music-status" role="status" aria-live="polite" />}
      <button className="btn-dark nav-toggle" type="button" id={page + '-nav-toggle'} data-nav-toggle=""
        aria-expanded="false" aria-controls={page + '-nav'} aria-label="Navigation menu" title="Navigation menu">
        <span className="nav-toggle-icon" aria-hidden="true" />
      </button>
    </div>
  </>;
}

export function GameRoomHeader({ publicRoom, room, copyLabel, lobby, online }: GameRoomHeaderModel) {
  return <>
    <button className={'room-badge' + (publicRoom ? ' is-public' : '')} id="topnav-room-copy" type="button"
      disabled={publicRoom} aria-label={copyLabel} title={copyLabel}>
      <span className="t-label f12 g400">ROOM</span>{' '}<span className="t-label f13 ink" id="topnav-room">{room}</span>
    </button>
    <span className="sr-live" id="topnav-online" role="status" aria-live="polite">{online}</span>
    <div className="topnav-lobby"><span className="t-label f12 ink-3">LOBBY</span>{' '}<span className="t-label f12 g-muted" id="topnav-lobby">{lobby}</span></div>
  </>;
}

export function GameTurnLabel({ turn }: { turn: string }) {
  return <span className="t-label f13 g300" id="topnav-turn-label" aria-label={'Current turn: ' + turn}>{turn}</span>;
}
