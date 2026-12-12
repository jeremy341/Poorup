interface Standing {
  readonly id: string;
  readonly place: string;
  readonly name: string;
  readonly color: string;
  readonly status: string;
  readonly score: string;
  readonly winner: boolean;
}

export interface RoundResultsModel {
  readonly title: string;
  readonly verdict: string;
  readonly endReason: string;
  readonly scoreMetric: 'FINAL CASH' | 'FINAL NET WORTH';
  readonly rows: readonly Standing[];
  readonly highlights: readonly { readonly label: string; readonly detail: string }[];
  readonly canRematch: boolean;
  onRematch(): void;
  onLeave(): void;
}

function Standings({ rows }: Pick<RoundResultsModel, 'rows'>) {
  return <div className="go-summary">
      {rows.map(row => <div key={row.id} className={'go-summary-row' + (row.winner ? ' is-winner' : '')}>
        <span className="go-kicker">{row.place}</span>
        <span className="go-player">
          <span className="t-label f13" style={{ color: row.color }}>{row.name}</span>
        </span>
        <span className={'t-label f13 ' + (row.winner ? 'green' : 'ink-2')}>{row.status}</span>
      </div>)}
  </div>;
}

// Text and order come from the same authoritative projection as the original
// view. The controller still owns eligibility, navigation and starting a round.
export function RoundResults(model: RoundResultsModel) {
  const { title, verdict, endReason, scoreMetric, rows, highlights, canRematch } = model;
  return <div className="bank-body">
    <div className="bank-head" style={{ justifyContent: 'center', textAlign: 'center' }}>
      <div>
        <div className="go-kicker g400">Game over</div>
        <h3 className="go-name" id="gameover-card-title">{title}</h3>
        {verdict && <p className="t-body go-verdict" id="go-verdict">{verdict}</p>}
        <p className="t-body ink-2" id="go-end-reason">{endReason}</p>
      </div>
    </div>
    <Standings rows={rows} />
    {highlights.length > 0 && <dl className="go-recap">{highlights.map(({ label, detail }) =>
      <div key={label}><dt className="t-micro ink-3">{label}</dt><dd className="t-label f12">{detail}</dd></div>)}</dl>}
    <details className="go-score-details">
        <summary>Final scores</summary><div className="go-score-heading t-micro ink-3">{scoreMetric}</div>
        <dl className="go-final-scores">{rows.map(row => <div key={row.id}><dt className="t-label f11">{row.name}</dt><dd className="t-label f12">{row.score}</dd></div>)}</dl>
    </details>
    <div className="go-actions">
      <button className="cta-red bank-btn" id="go-rematch" disabled={!canRematch}
        aria-describedby={!canRematch ? 'go-rematch-note' : undefined}
        onClick={model.onRematch}>
        <span className="cta-text cta-text-sm">Rematch</span>
      </button>
      <button className="btn-dark bank-btn" id="go-home" onClick={model.onLeave}>
        <span className="t-label f13">Back to Lobby</span>
      </button>
      <p className="t-micro ink-3" id="go-rematch-note">{canRematch ? '' : 'The host starts the rematch.'}</p>
    </div>
  </div>;
}
