import type { MouseEvent } from 'react';

export interface DebtDecisionModel {
  readonly confirming: boolean;
  readonly amount: string;
  readonly shortfall: string | null;
  readonly creditor: string;
  readonly reason: string;
  onClose(): void;
  onHoldings(): void;
  onTrade(): void;
  onFinancing(): void;
  onArm(): void;
  onCancel(): void;
  onConfirm(event: MouseEvent<HTMLButtonElement>): void;
}

const consequence = 'Declaring ends your round now. Your cash and properties pass to the creditor or the bank, your items are sold, and open trades and contracts are cancelled. This cannot be undone.';

function ConfirmButtons({ model }: { model: DebtDecisionModel }) {
  const confirm = <button className="cta-red bank-btn" id="bank-declare-confirm" onClick={model.onConfirm}><span className="cta-text cta-text-sm">Confirm Bankruptcy</span></button>;
  const cancel = <button className="btn-dark bank-btn" id="bank-declare-cancel" onClick={model.onCancel}><span className="t-label f12">Keep Playing</span></button>;
  return <div className="bank-actions" data-armed="1">{confirm}{cancel}</div>;
}

export function DebtDecision(model: DebtDecisionModel) {
  const { amount, creditor, reason, shortfall } = model;
  return <div className="bank-body">
    <div className="bank-head"><span className="bank-icon">!</span><div>
      <div className="t-micro red">{shortfall ? "CAN'T COVER IT" : 'PAYMENT DUE'}</div>
      <h3 className="t-section bank-title" id="bankruptcy-card-title">$<span className="numeric">{amount}</span> due</h3>
    </div></div>
    <button className="btn-dark bank-dismiss" id="bank-dismiss" type="button" aria-label="CLOSE: return to the table" onClick={model.onClose}>CLOSE</button>
    <p className="t-body ink-2 bank-copy">{model.confirming ? consequence : shortfall ? <>{`${reason}. You’re $`}<span className="numeric">{shortfall}</span>{` short. Review your holdings, trades, and financing before deciding whether to leave the table. Creditor: ${creditor}.`}</> : `${reason}. Your cash covers this payment. Creditor: ${creditor}.`}</p>
    {model.confirming ? <ConfirmButtons model={model} /> : <div className="bank-actions">
      <button className="btn-dark bank-btn" id="bank-liquidate" type="button" onClick={model.onHoldings}><span className="t-label f12">Holdings</span></button>
      <button className="btn-dark bank-btn" id="bank-trade" type="button" onClick={model.onTrade}><span className="t-label f12">Trade</span></button>
      <button className="btn-dark bank-btn" id="bank-financing" type="button" onClick={model.onFinancing}><span className="t-label f12">Financing</span></button>
      <button className="cta-red bank-btn" id="bank-declare" type="button" onClick={model.onArm}><span className="t-label f12">Declare Bankruptcy</span></button>
    </div>}
  </div>;
}
