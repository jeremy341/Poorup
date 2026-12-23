import { Close } from './FinanceControls';
import { DealActions } from './PlayerContractOffer';
import type { ContractAction } from './PlayerContractOffer';

export interface TradeDealView {
  readonly kicker: string;
  readonly title: string;
  readonly giveCash: string;
  readonly giveDeeds: string;
  readonly requestCash: string;
  readonly requestDeeds: string;
  readonly limitReason: string;
  readonly actions: readonly ContractAction[];
}

export interface TradeDealDetailModel extends TradeDealView {
  readonly revision: number;
  onAction(action: string, control: HTMLButtonElement): void;
  onClose(): void;
}

export function TradeDealDetail(m: TradeDealDetailModel) {
  // A snapshot repaint replaces the nodes, as the markup rewrite does; the deal
  // controller then moves focus back to the same action.
  return <div className="deal-detail-body" key={m.revision}>
    <div className="deal-detail-head">
      <div className="deal-detail-title-wrap">
        <img className="deal-detail-mark" src="/assets/negotiation.svg" alt="" aria-hidden="true" />
        <div><span className="t-micro g400">{m.kicker}</span><h2 className="t-section g100" id="deal-detail-title">{m.title}</h2></div>
      </div>
      <Close id="deal-detail-close" label="Close deal details" onClick={m.onClose} />
    </div>
    <div className="deal-detail-grid">
      <div><span className="t-micro ink-3">SENDER GIVES</span><strong className="t-label f12 g100">{m.giveCash}</strong><span className="t-micro ink-3">{m.giveDeeds}</span></div>
      <div><span className="t-micro ink-3">RECEIVER GIVES</span><strong className="t-label f12 green">{m.requestCash}</strong><span className="t-micro ink-3">{m.requestDeeds}</span></div>
    </div>
    <p className="t-body ink-2 deal-detail-copy"><span id="deal-unavailable-reason">{m.limitReason}</span> Assets move only when accepted.</p>
    <DealActions actions={m.actions} onAction={m.onAction} />
  </div>;
}
