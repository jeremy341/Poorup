import { PixelFace } from './PixelFace';
import type { PixelFace as Face } from './contracts';

interface OfferDeed {
  readonly index: number | string; readonly name: string; readonly price: string;
  readonly rail: string; readonly mortgaged: boolean;
}
interface OfferSide {
  readonly heading: 'You receive' | 'You give'; readonly name: string;
  readonly face: Face; readonly cash: string; readonly deeds: readonly OfferDeed[];
}
export interface TradeOfferReviewModel {
  readonly sender: string; readonly receive: OfferSide; readonly give: OfferSide;
}

function ReviewSide({side}: {side: OfferSide}) {
  return <section className="trade-side offer-side" aria-label={side.heading}>
    <div className="trade-side-head">
      <div className="trade-player-avatar"><PixelFace {...side.face} /></div>
      <div><h3 className="t-label f13 g100">{side.heading}</h3><span className="t-micro ink-2">{side.name}</span></div>
    </div>
    <div className="offer-cash"><span className="t-label f11 ink-2">CASH</span><strong className="t-label f20 g100">{side.cash}</strong></div>
    <div className="offer-deeds"><span className="t-label f11 ink-2">{'DEEDS · '+side.deeds.length}</span>
      {side.deeds.length ? <ul className="trade-deed-list thin-scroll" tabIndex={0} aria-label={side.heading+' deeds'}>
        {side.deeds.map(deed=><li className="trade-deed offer-deed" key={deed.index}>
          <span className="trade-deed-rail" style={{background:deed.rail}}/>
          <span className="trade-deed-name">{deed.name}{deed.mortgaged && <span className="t-micro red"> · MORTGAGED</span>}</span>
          <span className="trade-deed-price">{deed.price}</span>
        </li>)}
      </ul> : <p className="t-body trade-empty">No deeds</p>}
    </div>
  </section>;
}

/** Presentation only: the existing dialog controller binds, guards, and settles its buttons. */
export function TradeOfferReview({sender,receive,give}:TradeOfferReviewModel) {
  return <>
    <div className="trade-body offer-review">
      <div className="trade-head">
        <div className="section-title"><img src="/assets/negotiation.svg" width={28} height={28} alt=""/><h2 className="t-section g300" id="offer-card-title">Trade offer</h2></div>
        <button className="btn-dark surface-close" id="offer-close" type="button" aria-label="Close offer and keep it pending" title="Close offer and keep it pending">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close"/></svg>
        </button>
      </div>
      <p className="t-body ink-2 trade-copy">{sender+' sent this offer. Review both sides before accepting.'}</p>
      <div className="trade-cols offer-columns"><ReviewSide side={receive}/><ReviewSide side={give}/></div>
      <p className="t-body ink-2 offer-note">Accept transfers the cash and deeds listed on both sides. Negotiate opens this offer in the trade builder.</p>
      <p className="t-body red offer-review-status" data-offer-review-status="" role="status" aria-live="off"/>
    </div>
    <div className="trade-actions offer-review-actions">
      <button className="btn-dark offer-btn" id="offer-decline" type="button"><span className="t-label f12">Decline</span></button>
      <button className="btn-dark offer-btn" id="offer-counter" type="button"><span className="t-label f12">Negotiate</span></button>
      <button className="cta-red offer-btn" id="offer-accept" type="button"><span className="cta-text cta-text-sm">Accept trade</span></button>
    </div>
  </>;
}
