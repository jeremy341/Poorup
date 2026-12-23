// The children of the legacy `.fee-block` element: the owner's fee steppers, or the
// read-only quote for everyone else. The host element stays with its card renderer.
export type AirportFeeKind = 'departure' | 'arrival';

export interface AirportFeeRow {
  readonly kind: AirportFeeKind;
  readonly label: string;
  readonly value: string;
  readonly canLower: boolean;
  readonly canRaise: boolean;
}

export type AirportFeesModel =
  | { readonly editable: false; readonly departure: string; readonly arrival: string; readonly standard: string }
  | { readonly editable: true; readonly rows: readonly AirportFeeRow[]; readonly step: number; onStep(kind: AirportFeeKind, delta: number): void };

export function AirportFees(model: AirportFeesModel) {
  if (!model.editable) {
    return <>
      <span className="t-micro g400">FLIGHT FEES</span>
      <p className="t-label f12 g100">{`DEPARTURE ${model.departure} · ARRIVAL ${model.arrival}`}</p>
      <p className="t-micro ink-3">{`STANDARD FARE ${model.standard} · Arrival fee first, then departure or standard fare. You never pay yourself.`}</p>
    </>;
  }
  const { rows, step, onStep } = model;
  return <>
    <span className="t-micro g400">FLIGHT FEES</span>
    {rows.map(row => <div className="fee-row" key={row.kind}><span className="t-label f12 g100">{row.label}</span>
      <div className="fee-stepper" role="group" aria-label={`${row.label} fee`}>
        <button className="btn-dark fee-step" type="button" data-airport-fee={row.kind} data-delta={-step} aria-label={`Lower ${row.label.toLowerCase()} fee`} disabled={!row.canLower} onClick={() => onStep(row.kind, -step)}><span className="t-label f13">−</span></button>
        <output className="t-label f14 g100 fee-value" aria-live="polite">{row.value}</output>
        <button className="btn-dark fee-step" type="button" data-airport-fee={row.kind} data-delta={step} aria-label={`Raise ${row.label.toLowerCase()} fee`} disabled={!row.canRaise} onClick={() => onStep(row.kind, step)}><span className="t-label f13">+</span></button>
      </div>
    </div>)}
    <p className="t-micro ink-3">Departure applies when the destination has no eligible owner. You never pay yourself.</p>
  </>;
}
