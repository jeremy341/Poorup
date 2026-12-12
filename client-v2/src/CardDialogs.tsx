import type { CSSProperties } from 'react';

export interface CardFaceModel {
  kind: string;
  tone: 'positive' | 'negative' | 'neutral';
  accent: string;
  iconHTML: string;
  deck: string;
  sequence: string | null;
  text: string;
  outcome: { label: string; amount: string } | null;
  dismiss?: () => void;
}

export function CardFace({ kind, tone, accent, iconHTML, deck, sequence, text, outcome, dismiss }: CardFaceModel) {
  return <article className="card-reveal-card" data-deck={kind} data-tone={tone}
    style={{ '--cr-accent': accent } as CSSProperties} onClick={dismiss}>
    <div className="card-reveal-rail" />
    <div className="card-reveal-body">
      <div className="card-reveal-top">
        <div className="card-reveal-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconHTML }} />
        <span className="card-reveal-kind t-micro">{deck}</span>
        {sequence && <span className="card-reveal-sequence t-micro ink-3">{sequence}</span>}
      </div>
      <h3 className="t-section card-reveal-name" id={dismiss ? 'card-reveal-title' : undefined}>{text}</h3>
      <div className="card-reveal-foot">
        {outcome && <div className="card-reveal-outcome">
          <span className="card-reveal-outcome-label t-micro ink-3">{outcome.label}</span>
          <strong className={'card-reveal-amount ' + tone}>{outcome.amount}</strong>
        </div>}
        {dismiss && <button className="card-reveal-btn" id="card-reveal-ok" type="button"><span className="t-micro">TAP TO CONTINUE</span></button>}
      </div>
    </div>
  </article>;
}

export interface VoluntaryExitModel {
  copy: string;
  armed: boolean;
  onCancel: () => void;
  onConfirm: (node: HTMLButtonElement) => void;
}

export function VoluntaryExit({ copy, armed, onCancel, onConfirm }: VoluntaryExitModel) {
  return <div className="bank-body">
    <div className="bank-head">
      <span className="bank-icon">!</span>
      <div>
        <div className="t-micro red">VOLUNTARY EXIT</div>
        <h3 className="t-section bank-title" id="bankruptcy-card-title">Leave the table?</h3>
      </div>
    </div>
    <p className="t-body ink-2 bank-copy">{copy}</p>
    <div className="bank-actions" data-armed={armed ? '1' : undefined}>
      <button className="cta-red bank-btn" id="bank-retire-confirm" onClick={e => onConfirm(e.currentTarget)}>
        <span className="cta-text cta-text-sm">{armed ? 'Confirm Retire' : 'Retire / Hand Over Assets'}</span>
      </button>
      <button className="btn-dark bank-btn" id="bank-retire-cancel" onClick={onCancel}><span className="t-label f12">Keep Playing</span></button>
    </div>
  </div>;
}
