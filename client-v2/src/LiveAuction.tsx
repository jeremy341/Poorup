import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { PixelFace } from './PixelFace';
import type { PixelFace as PixelFaceModel } from './contracts';

interface AuctionClockModel {
  readonly durationMs: number;
  subscribe(listener: () => void): () => void;
  read(): number | null;
}

export interface LiveAuctionModel {
  readonly name: string;
  readonly kind: string;
  readonly accent: string;
  readonly bid: number;
  readonly leader: { readonly name: string; readonly color: string } | null;
  readonly clock: AuctionClockModel;
  readonly raises: readonly { readonly step: number; readonly amount: string; readonly title: string; readonly disabled: boolean | undefined }[];
  readonly people: readonly { readonly id: string; readonly name: string; readonly color: string; readonly avatar: PixelFaceModel; readonly leading: boolean; readonly status: string; readonly tone: string }[];
  readonly announcement: string;
  paintDeedIcon(node: HTMLDivElement): void;
  onClose(): void;
  onRaise(step: number, anchor: HTMLButtonElement): void;
}

// Only the clock observes the existing controller's 60ms ticks. A tick does
// not rebuild the seats, move focus, announce urgency, or settle a bid.
function Clock({ clock }: { clock: AuctionClockModel }) {
  const ms = useSyncExternalStore(clock.subscribe, clock.read);
  return <div className="auction-timer-wrap">
    <div className="auction-timer-top"><span className="t-micro g400">TIME LEFT</span><span className="t-label f12 g-muted" id="auction-timer">{ms == null ? 'SYNCING' : (ms / 1000).toFixed(1) + 's'}</span></div>
    <div className="auction-bar-track"><div id="auction-bar" className={'auction-bar-fill' + (ms != null && ms <= 2000 ? ' is-low' : '')} style={ms == null ? undefined : { transform: 'scaleX(' + Math.min(1, ms / clock.durationMs) + ')' }} /></div>
  </div>;
}

export function LiveAuction(model: LiveAuctionModel) {
  const icon = useRef<HTMLDivElement>(null);
  const { paintDeedIcon } = model;
  // Use the existing tile art (including custom airport graphics), not a new
  // icon catalogue. No player strings or server-provided markup enter here.
  useLayoutEffect(() => { if (icon.current) paintDeedIcon(icon.current); }, [paintDeedIcon]);
  return <>
    <div className="auction-rail" style={{ background: model.accent }} />
    <div className="auction-body">
      <div className="auction-head">
        <div className="auction-icon" ref={icon} />
        <div className="pop-headtext"><div className="t-micro g400">{'AUCTION · ' + model.kind}</div><h3 className="t-section auction-title" id="auction-card-title">{model.name}</h3></div>
        <button className="btn-dark auction-close" type="button" id="auction-close" onClick={model.onClose}><span className="t-label f11">CLOSE</span></button>
      </div>
      <div className="auction-bid-box">
        <div><div className="t-micro ink-3">HIGH BID</div><div className="auction-bid-val" id="auction-bid">{model.bid}</div></div>
        <div className="auction-leader"><div className="t-micro ink-3">LEADER</div><div className="t-label auction-leader-name" id="auction-leader" style={{ color: model.leader ? model.leader.color : 'var(--text-muted)' }}>{model.leader?.name ?? 'NO BIDS YET'}</div></div>
      </div>
      <Clock clock={model.clock} />
      <div className="auction-bids">{model.raises.map(raise =>
        <button key={raise.step} className="btn-dark auction-bid-btn" data-bid={raise.step} aria-disabled={raise.disabled} title={raise.title || undefined} onClick={event => model.onRaise(raise.step, event.currentTarget)}>
          <span className="t-label">{'BID $' + raise.amount}</span><span className="t-micro">{'+' + raise.step + ' RAISE'}</span>
        </button>
      )}</div>
      <div className="auction-players" id="auction-players">{model.people.map(player =>
        <div className={'auction-player' + (player.leading ? ' is-leading' : '')} key={player.id}>
          <span className="auction-player-avatar"><PixelFace {...player.avatar} /></span>
          <span className="t-label auction-player-name" style={{ color: player.color }}>{player.name}</span>
          <span className={'t-micro auction-player-status ' + player.tone}>{player.status}</span>
        </div>
      )}</div>
      <p className="sr-only" id="auction-status" aria-live="polite" aria-atomic="true">{model.announcement}</p>
      <p className="t-micro ink-3 auction-foot">EACH BID RESETS THE 5s CLOCK · LAST BIDDER WINS</p>
    </div>
  </>;
}
