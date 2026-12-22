import type { PurchaseChoiceModel } from './contracts';

export function PurchaseChoice({ title, price, facts, canAfford, auction, funding, onChoice }: PurchaseChoiceModel) {
  return <>
    <p className="hud-choice-title t-label">{title}</p>
    <p className="hud-choice-facts t-micro">{facts}</p>
    <div className="hud-choice-buttons">
      <button className="cta-red hud-choice-btn" id="hud-choice-buy" type="button" data-choice="buy" disabled={!canAfford} onClick={event => onChoice('buy', event.currentTarget)}><span className="t-label">BUY {price}</span></button>
      {auction
        ? <button className="btn-dark hud-choice-btn" id="hud-choice-auction" type="button" data-choice="auction" onClick={event => onChoice('auction', event.currentTarget)}><span className="t-label">AUCTION</span></button>
        : <button className="btn-dark hud-choice-btn" id="hud-choice-pass" type="button" data-choice="pass" onClick={event => onChoice('pass', event.currentTarget)}><span className="t-label">PASS</span></button>}
      {funding && <button className="btn-dark hud-choice-btn" id="hud-choice-sponsor" type="button" data-choice="sponsor" onClick={event => onChoice('sponsor', event.currentTarget)}><span className="t-label">FUNDING</span></button>}
    </div>
  </>;
}
