import { Close } from './FinanceControls';

// The casino desk and result reel inside #casino-card. The casino controller keeps
// the draft, the bet request and the reel timing: it mounts a new desk for every
// revision, then drives the reel and restores the draft on these nodes.
export interface CasinoReelCard {
  readonly label: string;
  readonly color: 'red' | 'black' | 'green';
  readonly target: boolean;
}

export interface CasinoReelModel {
  readonly spinId: string;
  readonly targetIndex: number;
  readonly cards: readonly CasinoReelCard[];
}

export interface CasinoDeskModel {
  readonly revision: number;
  readonly maxBet: number;
  readonly stakeLabel: string;
  readonly result: { readonly text: string; readonly live: 'polite' | 'off'; readonly hidden: boolean };
  readonly reel: CasinoReelModel | null;
  onClose(): void;
  onSubmit(form: HTMLFormElement): void;
}

const CHOICES = [['red', 'RED', '18/37 · 1:1'], ['black', 'BLACK', '18/37 · 1:1'], ['green', 'GREEN 0', '1/37 · 35:1']] as const;

function Reel({ spinId, targetIndex, cards }: CasinoReelModel) {
  return <section className="casino-reel" data-casino-reel="" data-reel-spin={spinId} data-reel-target={targetIndex} aria-label="Roulette reveal">
    <div className="casino-reel-viewport">
      <div className="casino-reel-track">{cards.map((card, index) => <span key={index} className={`casino-reel-card casino-reel-card-${card.color}${card.target ? ' is-target' : ''}`} data-pocket={card.label}><strong>{card.label}</strong><small>{card.color.toUpperCase()}</small></span>)}</div>
      <span className="casino-reel-pointer" aria-hidden="true"><img src="/assets/casino-reel-pointer.svg" alt="" width="16" height="16" /></span>
    </div>
    <div className="casino-reel-status">
      <span className="t-micro g400">SERVER SETTLED · REVEAL ONLY</span>
      <p className="t-body ink-2" data-casino-reel-result="" aria-live="polite">Result committed. Revealing the pocket…</p>
      <button className="btn-dark casino-reel-skip" type="button" data-casino-skip=""><span className="t-label f11">SKIP REVEAL</span></button>
    </div>
  </section>;
}

export function CasinoDesk({ maxBet, stakeLabel, result, reel, onClose, onSubmit }: CasinoDeskModel) {
  return <div className="casino-modal-body">
    <div className="casino-modal-head">
      <div><h2 className="t-section g100" id="casino-modal-title">Casino Desk</h2><p className="sr-only" id="casino-modal-description">Choose a pocket and stake your in-game cash.</p></div>
      <Close id="casino-modal-close" label="Close casino desk" onClick={onClose} />
    </div>
    <form className="casino-form" data-casino-desk-form="" onSubmit={event => { event.preventDefault(); onSubmit(event.currentTarget); }}>
      <fieldset>
        <legend className="t-micro ink-3">SELECT POCKET</legend>
        <div className="casino-choice-row">{CHOICES.map(([color, label, odds]) => <label key={color} className={`casino-choice casino-choice-${color}`}>
          <input type="radio" name="casino-desk-color" value={color} defaultChecked={color === 'red'} /><span className="t-label f11">{label}</span><span className="casino-choice-odds">{odds}</span>
        </label>)}</div>
      </fieldset>
      <label className="casino-stake"><span className="t-micro ink-3">{stakeLabel}</span><input className="field" name="casino-desk-stake" type="number" min="1" max={maxBet} step="1" defaultValue="10" inputMode="numeric" /></label>
      <button className="cta-red" type="submit"><span className="cta-text cta-text-sm">SPIN THE WHEEL</span></button>
    </form>
    {reel && <Reel {...reel} />}
    <div className="economy-result" aria-live={result.live} hidden={result.hidden}>{result.text}</div>
    <p className="t-micro ink-3 economy-note">Stakes come from your in-game cash. Loan-backed cash cannot enter the casino.</p>
  </div>;
}
