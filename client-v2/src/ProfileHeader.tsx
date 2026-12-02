import type { PixelFace as Face } from './contracts';
import { PixelFace } from './PixelFace';

export interface ProfileHeaderModel {
  readonly face: Face;
  readonly name: string;
  readonly handle: string;
  readonly stateLabel: string;
  readonly isAccount: boolean;
  readonly action: string;
  readonly stats: { readonly games: string; readonly wins: string; readonly rate: string; readonly bankruptcies: string; readonly joined: string };
}

export function ProfileHeader({face,name,handle,stateLabel,isAccount,action,stats}: ProfileHeaderModel) {
  return <>
    <div className="profile-hero-main">
      <div className="profile-hero-avatar" id="profile-hero-avatar" aria-hidden="true"><PixelFace {...face} /></div>
      <div className="profile-hero-copy">
        <div className="t-micro g400">PLAYER IDENTITY</div>
        <div className="profile-hero-name" id="profile-hero-name" tabIndex={-1} role="heading" aria-level={1}>{name}</div>
        <div className="profile-hero-handle t-body ink-2" id="profile-hero-handle">{handle}</div>
        <div className={'profile-hero-state t-micro'+(isAccount?' is-account':'')} id="profile-hero-state">{stateLabel}</div>
      </div>
      <button className="btn-dark profile-hero-account" id="profile-hero-account-btn" type="button"><span className="t-label f11">{action}</span></button>
    </div>
    <div className="profile-stat-rail" aria-label="Player statistics">
      <div className="profile-stat"><span className="t-micro ink-3">GAMES</span><strong className="t-label f20 g100" id="profile-stat-games">{stats.games}</strong></div>
      <div className="profile-stat"><span className="t-micro ink-3">WINS</span><strong className="t-label f20 green" id="profile-stat-wins">{stats.wins}</strong></div>
      <div className="profile-stat"><span className="t-micro ink-3">WIN RATE</span><strong className="t-label f20 g300" id="profile-stat-rate">{stats.rate}</strong></div>
      <div className="profile-stat"><span className="t-micro ink-3">BANKRUPTCIES</span><strong className="t-label f20 g-muted" id="profile-stat-bankruptcies">{stats.bankruptcies}</strong></div>
      <div className="profile-stat profile-stat-joined"><span className="t-micro ink-3">JOINED</span><strong className="t-label f12 g-muted" id="profile-stat-joined">{stats.joined}</strong></div>
    </div>
  </>;
}
