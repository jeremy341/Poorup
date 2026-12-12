import { PixelFace } from './PixelFace';
import type { HoldingsModel } from './economyContracts';

// Actions are still dispatched once by the existing right-rail controller.
export function Holdings({ cash, itemQuantity, tradePartners, deeds }: HoldingsModel) {
  return <>
    <div className="rail-wallet">
      <div className="rail-wallet-cash"><span className="t-micro ink-3">CASH</span><strong className="t-label f13 g100 numeric">{cash}</strong></div>
      <div className="rail-wallet-actions">
        {itemQuantity > 0 && <button className="btn-dark rail-mini-btn" type="button" data-wallet-open="items" aria-haspopup="dialog" aria-controls="wallet-modal"><span className="t-label f11">ITEMS {itemQuantity}</span></button>}
        <button className="btn-dark rail-mini-btn" type="button" data-wallet-open="account" aria-haspopup="dialog" aria-controls="wallet-modal"><span className="t-label f11">WALLET</span></button>
      </div>
    </div>
    {tradePartners.length > 0 && <section className="rail-section rail-trade" aria-labelledby="rail-trade-heading">
      <div className="rail-section-head"><span className="t-micro g400" id="rail-trade-heading">TRADE WITH</span></div>
      <div className="trade-chip-row">{tradePartners.map(partner => <button key={partner.id} className="trade-chip" type="button" data-trade={partner.id} aria-label={`Trade with ${partner.name}`}>
        <span className="trade-chip-av"><PixelFace {...partner.avatar} /></span><span className="t-label f11" style={{ color: partner.textColor }}>{partner.name}</span>
      </button>)}</div>
    </section>}
    <section className="rail-section holdings-deeds" aria-labelledby="holdings-deeds-heading">
      <div className="rail-section-head"><span className="t-micro g400" id="holdings-deeds-heading">MY PROPERTIES</span><span className="t-micro ink-3">{deeds.length}</span></div>
      {deeds.length === 0 ? <p className="t-body right-rail-empty">NO PROPERTIES YET. LAND ON A VACANT LOT AND BUY IT.</p>
        : <div className="prop-list">{deeds.map(deed => <button key={deed.index} className={deed.mortgaged ? 'prop-row is-mortgaged' : 'prop-row'} type="button" data-deed={deed.index} data-deed-open={deed.index} aria-label={`Manage ${deed.name}`}>
          <span className="prop-dot" style={{ background: deed.color }} /><span className="prop-name t-label">{deed.name}</span>
          {deed.meta && <span className={`prop-meta prop-meta-${deed.meta.kind}`}>{deed.meta.text}</span>}
        </button>)}</div>}
    </section>
  </>;
}
