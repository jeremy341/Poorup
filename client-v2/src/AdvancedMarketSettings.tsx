type PositionAction = 'open-margin' | 'open-short' | 'cover-short' | 'open-option' | 'exercise-option' | 'close-position';

export interface AdvancedMarketModel {
  readonly index: string;
  readonly actions: readonly { readonly action: PositionAction; readonly label: string; readonly optionId?: string }[];
  readonly optionFields: boolean;
  readonly optionsUnavailable: boolean;
}

interface Props {
  model: AdvancedMarketModel;
  onAction(button: HTMLButtonElement): void;
}

function NumberField({ name, label, initial, min = 1, max }: { name: string; label: string; initial: number; min?: number; max?: number }) {
  return <label><span className="t-micro ink-3">{label}</span><input className="field" id={`market-desk-${name}`} type="number" min={min} max={max} defaultValue={initial} inputMode="numeric" /></label>;
}

export function AdvancedMarketSettings({ model, onAction }: Props) {
  return <details className="market-advanced-settings">
    <summary>ADVANCED · MARGIN / SHORT / DERIVATIVES</summary>
    <div className="market-desk-tools">
      <NumberField name="margin" label="REDUCE MARGIN" initial={50} />
      <button className="btn-dark" type="button" data-market-advanced="reduce-margin" onClick={event => onAction(event.currentTarget)}>
        <span className="t-label f11">REDUCE</span>
      </button>
    </div>
    {model.optionFields && <div className="market-desk-option-fields">
      <NumberField name="strike" label="STRIKE" min={10} initial={100} />
      <NumberField name="premium" label="PREMIUM" initial={10} />
      <NumberField name="expiry" label="EXPIRY ROUNDS" max={20} initial={3} />
      <label><span className="t-micro ink-3">OPTION SIDE</span><select className="field" id="market-desk-option-side" defaultValue="call">
        <option value="call">CALL</option><option value="put">PUT</option>
      </select></label>
      <label><span className="t-micro ink-3">POSITION</span><select className="field" id="market-desk-role" defaultValue="writer">
        <option value="writer">WRITE · COLLATERALIZED</option><option value="buyer">BUY · PREMIUM</option>
      </select></label>
    </div>}
    <div className="market-desk-actions">
      {model.actions.map(({ action, label, optionId }) =>
        <button key={`${action}:${optionId || ''}`} type="button" className="btn-dark" data-market-advanced={action}
          data-market-id={model.index} data-market-option-id={optionId || undefined} onClick={event => onAction(event.currentTarget)}>
          <span className="t-label f11">{label}</span>
        </button>)}
      {model.optionsUnavailable && <span className="market-derivatives-unavailable" role="status">Options aren't available on this table yet.</span>}
      {!model.actions.length && !model.optionsUnavailable && <span className="t-micro ink-3">No advanced actions available for this index.</span>}
    </div>
  </details>;
}
