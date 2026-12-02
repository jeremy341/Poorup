export interface FlightOption {
  readonly tileIndex: number;
  readonly name: string;
  readonly line: string;
  readonly price: string;
  readonly free: boolean;
  readonly affordable: boolean;
  readonly selected: boolean;
}

export interface FlightDeskModel {
  readonly origin: string;
  readonly options: readonly FlightOption[];
  readonly label: string;
  readonly canBook: boolean;
  onClose(): void;
  onBook(): void;
  onSelect(tileIndex: number): void;
}

export function FlightDesk({ origin, options, label, canBook, onClose, onBook, onSelect }: FlightDeskModel) {
  return <div className="flight-body">
    <div className="flight-head">
      <div><span className="t-micro g400">FLIGHT DESK</span><h2 className="t-section g100" id="flight-card-title">Fly from {origin}</h2></div>
      <button className="btn-dark surface-close" id="flight-close" type="button" aria-label="Close flight desk" title="Close flight desk" onClick={onClose}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><use href="#ui-close" /></svg>
      </button>
    </div>
    {options.length > 0 ? <div className="flight-list" role="radiogroup" aria-label="Destination airport">
      {options.map(option => <button key={option.tileIndex} className={option.selected ? 'flight-row is-selected' : 'flight-row'} type="button" role="radio" aria-checked={option.selected} data-flight-tile={option.tileIndex} disabled={!option.affordable} onClick={() => onSelect(option.tileIndex)}>
        <span className="flight-row-main"><span className="t-label f13 g100">{option.name}</span><span className="t-micro ink-3">{option.line}</span></span>
        <span className="flight-row-price">{!option.affordable && <span className="t-micro red">CAN'T AFFORD</span>}<strong className={option.free ? 't-label f16 green' : 't-label f16 g100'}>{option.price}</strong></span>
      </button>)}
    </div> : <p className="t-body ink-2 flight-empty">No flights are available right now.</p>}
    <button className="cta-red flight-go" id="flight-go" type="button" disabled={!canBook} onClick={onBook}><span className="cta-text cta-text-sm">{label}</span></button>
  </div>;
}
