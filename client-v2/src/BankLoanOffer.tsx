export interface BankLoanOfferModel {
  readonly principal: string;
  readonly total: string;
  readonly premium: string;
  readonly interestRate: string;
  readonly collateral: string;
  readonly due: string;
  readonly consequence: string;
}

// Presentation only: one delegated controller owns Cancel, Escape, Close,
// the pending state, the server request and its acknowledgement.
export function BankLoanOffer({ principal, total, premium, interestRate, collateral, due, consequence }: BankLoanOfferModel) {
  return <>
    <div className="bank-offer-content">
      <header className="bank-offer-head">
        <h2 className="t-section g100" id="bank-loan-title">Emergency bank loan</h2>
        <button className="btn-dark bank-offer-close" type="button" data-bank-loan-close="" aria-label="Close emergency bank loan">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <line x1="4" y1="4" x2="12" y2="12" /><line x1="12" y1="4" x2="4" y2="12" />
          </svg>
        </button>
      </header>
      <p className="t-body ink-2" id="bank-loan-description">You receive <strong className="g100">{principal}</strong> now.</p>
      <dl className="bank-offer-terms">
        <div><dt className="t-body ink-2">Repay</dt><dd className="t-label g100"><strong>{total}</strong><span className="bank-offer-interest t-body ink-2">{premium} interest · {interestRate}</span></dd></div>
        <div><dt className="t-body ink-2">Due</dt><dd className="t-label g100">Round {due}</dd></div>
        <div className="bank-offer-collateral"><dt className="t-body ink-2">Collateral</dt><dd className="t-label g100">{collateral}</dd></div>
      </dl>
      <p className="t-body ink-2 bank-offer-consequence">{consequence}</p>
      <p className="t-body bank-offer-status" data-bank-offer-status="" role="status" aria-live="off" aria-atomic="true" />
    </div>
    <div className="bank-offer-actions">
      <button className="btn-dark" type="button" data-bank-offer-cancel=""><span className="t-label f13">Cancel</span></button>
      <button className="cta-red" type="button" data-bank-offer-confirm=""><span className="cta-text cta-text-sm">Borrow {principal}</span></button>
    </div>
  </>;
}
