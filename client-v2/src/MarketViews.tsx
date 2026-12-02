import type { KeyboardEvent } from 'react';
import { AdvancedMarketSettings, type AdvancedMarketModel } from './AdvancedMarketSettings';

type MarketSide = 'buy' | 'sell';

export interface MarketQuoteModel {
  readonly index: string;
  readonly label: string;
  readonly sectors: readonly { readonly id: string; readonly name: string; readonly price: string }[];
  readonly pending: boolean;
  readonly round: number;
  readonly event: string;
  readonly currentPrice: string;
  readonly movement: string;
  readonly quantity: number;
  readonly averageCost: string;
  readonly unrealized: string;
  readonly realized: string;
  readonly range: string;
  readonly rangeLabel: string;
  readonly pointCount: number;
  readonly summary: string;
  onSector(index: string): void;
  onHistoryRange(range: string): void;
}

const ranges = [['all', 'ALL AVAILABLE'], ['8', 'LAST 8 ROUNDS'], ['16', 'LAST 16 ROUNDS'], ['32', 'LAST 32 ROUNDS']] as const;

export function MarketQuote(model: MarketQuoteModel) {
  function navigateSector(event: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const length = model.sectors.length;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? length - 1
      : (i + (event.key === 'ArrowDown' ? 1 : -1) + length) % length;
    const target = model.sectors[next];
    if (target && !event.currentTarget.disabled) model.onSector(target.id);
  }

  return <>
    <nav className="market-sector-list" aria-label="Market sectors">
      {model.sectors.map((sector, i) => <button key={sector.id} id={`market-sector-${sector.id}`} type="button" className={sector.id === model.index ? 'market-sector-button is-selected' : 'market-sector-button'}
        data-market-sector={sector.id} aria-pressed={sector.id === model.index} disabled={model.pending} onClick={() => model.onSector(sector.id)} onKeyDown={event => navigateSector(event, i)}>
        <span>{sector.name}</span><span className="market-sector-price">{sector.price}</span>
      </button>)}
    </nav>
    <section className="market-selected-quote" aria-live="polite" aria-atomic="true">
      <div><h3 className="t-section g100" id="market-selected-index-name">{model.label}</h3>
        <span className="t-micro ink-3">{`SHARED GAME QUOTE · ROUND ${model.round} · ${model.event}`}</span>
      </div>
      <div className="market-current-price"><span className="t-micro ink-3">CURRENT PRICE</span><strong className="market-current-price-value">{model.currentPrice}</strong><span className="t-label f11 g300" data-market-movement="">{model.movement}</span></div>
    </section>
    <div className="market-position-strip" aria-label={`Your position in ${model.label}`}>
      <div><span className="t-micro ink-3">HELD</span><strong>{`${model.quantity} UNITS`}</strong></div>
      <div><span className="t-micro ink-3">AVERAGE COST PER UNIT</span><strong>{model.averageCost}</strong></div>
      <div><span className="t-micro ink-3">UNREALIZED P&amp;L</span><strong>{model.unrealized}</strong></div>
      <div><span className="t-micro ink-3">REALIZED P&amp;L</span><strong>{model.realized}</strong></div>
    </div>
    <section className="market-history" aria-labelledby="market-history-title">
      <div className="market-history-head"><h3 id="market-history-title" className="t-label f11 g100">{`${model.label} · SHARED PRICE HISTORY`}</h3>
        <label className="market-history-range"><span className="t-micro ink-3">CHART RANGE</span><select className="field" id="market-desk-history-range" value={model.range} onChange={event => model.onHistoryRange(event.currentTarget.value)}>
          {ranges.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select></label>
      </div>
      <div className="market-history-range-note t-micro ink-3">{`${model.rangeLabel} · ${model.pointCount} DATA POINTS`}</div>
      <p className="market-chart-summary sr-only" id="market-chart-summary">{model.summary}</p>
      {/* Existing SVG chart writes to this intentionally opaque leaf. */}
      <div className="market-quote-chart" data-market-quote-chart="" role="img" aria-label={`${model.label} shared quote history`} aria-describedby="market-chart-summary" />
      {model.pointCount === 0 && <p className="market-history-empty" role="status">No quote history is available yet. The current shared quote is shown above.</p>}
    </section>
  </>;
}

export interface MarketTicketModel {
  readonly index: string;
  readonly label: string;
  readonly currentPrice: string;
  readonly side: MarketSide;
  readonly quantity: string;
  readonly quantityError: string;
  readonly pending: boolean;
  readonly restricted: boolean;
  readonly advanced: AdvancedMarketModel | null;
  readonly quote: string;
  readonly gross: string;
  readonly fee: string;
  readonly cash: string;
  readonly total: string;
  readonly submit: string;
  onQuantity(): void;
  onSide(side: MarketSide): void;
  onOrder(button: HTMLButtonElement): void;
  onAdvanced(button: HTMLButtonElement): void;
}

const sides: readonly MarketSide[] = ['buy', 'sell'];

export function MarketTicket(model: MarketTicketModel) {
  return <>
    <div className="market-ticket-head"><h3 className="t-label f11 g100" id="market-trade-ticket-title">TRADE TICKET</h3><span className="t-micro g300">SERVER SETTLED</span></div>
    <p className="market-ticket-instrument t-micro ink-2">{`${model.label} · ${model.currentPrice} PER UNIT`}</p>
    <div className="market-order-fields">
      <fieldset className="market-order-side"><legend className="t-micro ink-3">ACTION</legend>
        <div role="group" aria-label="Order action">
          {sides.map(side => <button key={side} type="button" className={model.side === side ? 'market-order-side-button is-active' : 'market-order-side-button'}
            data-market-order-side={side} aria-pressed={model.side === side} disabled={model.pending} onClick={() => model.onSide(side)}>{side.toUpperCase()}</button>)}
        </div>
      </fieldset>
      <label><span className="t-micro ink-3">UNITS</span><input className="field" id="market-desk-quantity" type="number" min={1} max={1000} defaultValue={model.quantity} inputMode="numeric"
        aria-describedby="market-quantity-error" aria-invalid={Boolean(model.quantityError)} disabled={model.pending} onInput={model.onQuantity} onChange={model.onQuantity} /></label>
    </div>
    <p id="market-quantity-error" className="t-micro ink-3" role="status" aria-live="polite">{model.quantityError}</p>
    <div className="market-order-breakdown" data-market-preview="" aria-live="polite">
      <span data-market-quote="">{model.quote}</span><span data-market-gross="">{model.gross}</span><span data-market-fee="">{model.fee}</span>
      <span className="market-breakdown-cash" data-market-cash="">{model.cash}</span><strong data-market-total="">{model.total}</strong>
    </div>
    {model.advanced && <AdvancedMarketSettings model={model.advanced} onAction={model.onAdvanced} />}
    <p className="t-micro ink-3 economy-note">Existing obligations can block an order before any cash moves.</p>
    <button className="cta-red market-order-submit" type="button" id="market-order-submit" data-market-basic-order=""
      data-market-id={model.index} data-market-side={model.side} disabled={model.restricted} aria-busy={model.pending ? true : undefined}
      onClick={event => model.onOrder(event.currentTarget)}><span className="t-label f11">{model.submit}</span></button>
  </>;
}
