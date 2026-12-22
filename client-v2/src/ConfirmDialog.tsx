export interface ConfirmDialogModel {
  readonly revision: number;
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly neutral: boolean;
  readonly mark: boolean;
}

// Presentation only. The shared surface controller binds cancel, accept and the
// scrim, hydrates the mark and owns focus, as it does for the HTML dialog.
export function ConfirmDialog({ revision, title, message, confirmLabel, neutral, mark }: ConfirmDialogModel) {
  // Each opening replaces the nodes, as the markup rewrite does.
  return <div className="confirm-body" key={revision}>
    <div className="confirm-head">
      <div>
        <div className="t-micro red">CONFIRM ACTION</div>
        <h2 className="t-section g100" id="confirm-title">{title}</h2>
      </div>
      {mark && <span data-sprite="diamond" data-size="3" aria-hidden="true" />}
    </div>
    <p className="t-body ink-2 confirm-message" id="confirm-description">{message}</p>
    <div className="confirm-actions">
      <button className="btn-dark" type="button" id="confirm-cancel"><span className="t-label f11">CANCEL</span></button>
      {neutral
        ? <button className="btn-dark" type="button" id="confirm-accept"><span className="t-label f11">{confirmLabel}</span></button>
        : <button className="cta-red" type="button" id="confirm-accept"><span className="cta-text cta-text-sm">{confirmLabel}</span></button>}
    </div>
  </div>;
}
