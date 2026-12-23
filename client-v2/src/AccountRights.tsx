// Account data controls on Profile and the Account Data Desk forms. Presentation
// only: the account rights controller keeps every listener, request, busy state
// and error write, and the native fields (including passwords) are uncontrolled.
export type AccountRightsTrigger =
  | 'data-account-export' | 'data-account-revoke-sessions' | 'data-recovery-email'
  | 'data-account-delete' | 'data-account-cancel-deletion';

export interface AccountRightsSectionModel {
  readonly sectionClass: string;
  readonly badgeClass: string;
  readonly badgeLabel: string;
  readonly statusClass: string;
  readonly statusId: string | null;
  readonly statusLabel: string;
  readonly heading: string;
  readonly copy: string;
  readonly actions: readonly {
    readonly attribute: AccountRightsTrigger;
    readonly className: string;
    readonly label: string;
  }[];
}

export interface AccountRightsModel {
  readonly section: AccountRightsSectionModel | null;
  readonly operator: boolean;
}

export interface AccountRightsFieldModel {
  readonly label: string;
  readonly id: string;
  readonly type?: 'password' | 'email';
  readonly autoComplete: 'current-password' | 'email' | 'off';
  readonly describedBy?: string;
  readonly placeholder?: string;
}

export interface AccountRightsFormModel {
  readonly title: string;
  readonly description: string;
  readonly badge: string;
  readonly submitClass: string;
  readonly submitTextClass: string;
  readonly submitLabel: string;
  readonly fields: readonly AccountRightsFieldModel[];
}

function Operator() {
  return <section className="account-operator" aria-labelledby="account-operator-heading">
    <div className="account-operator-head"><span className="t-micro g400">PARLOR OPERATIONS</span><span className="t-label f11 account-operator-badge">ADMIN</span></div>
    <h3 className="t-label f12 g100" id="account-operator-heading">Operator console</h3>
    <p className="t-micro ink-3">Open the internal analytics and bot-provider desk. Aggregate evidence only.</p>
    <div className="account-operator-actions"><button className="btn-dark account-operator-open" type="button" data-admin-console=""><span className="t-label f11">OPEN OPERATOR CONSOLE</span></button></div>
  </section>;
}

export function AccountRights({ section, operator }: AccountRightsModel) {
  return <>
    {section && <section className={section.sectionClass} aria-labelledby="account-rights-heading">
      <div className="account-rights-head">
        <span className={`t-micro ${section.badgeClass}`}>{section.badgeLabel}</span>
        <span className={section.statusClass} role="status" aria-live="polite" id={section.statusId ?? undefined}>{section.statusLabel}</span>
      </div>
      <h3 className="t-label f12 g100" id="account-rights-heading">{section.heading}</h3>
      <p className="t-micro ink-3">{section.copy}</p>
      <div className="account-rights-actions">{section.actions.map(action => <button
        key={action.attribute} className={action.className} type="button" {...{ [action.attribute]: '' }}>{action.label}</button>)}</div>
    </section>}
    {operator && <Operator />}
  </>;
}

export function AccountRightsForm(form: AccountRightsFormModel) {
  return <>
    <div className="account-modal-head">
      <div>
        <div className={`t-micro ${form.badge}`}>ACCOUNT DATA DESK</div>
        <h2 className="t-section g100" id="account-rights-dialog-title">{form.title}</h2>
      </div>
      <button className="btn-dark surface-close" id="account-rights-close" type="button" aria-label="Close account data dialog" title="Close account data dialog">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close" /></svg>
      </button>
    </div>
    <p className="t-body ink-2" id="account-rights-dialog-description">{form.description}</p>
    <form id="account-rights-form">
      {form.fields.map(field => <label className="account-field" key={field.id}>
        <span className="t-label f12 g-muted">{field.label}</span>
        <input className="field" id={field.id} type={field.type} autoComplete={field.autoComplete}
          aria-describedby={field.describedBy} placeholder={field.placeholder} required />
      </label>)}
      <p className="account-form-error" id="account-rights-form-error" role="alert" aria-live="assertive" />
      <button className={form.submitClass} type="submit"><span className={form.submitTextClass}>{form.submitLabel}</span></button>
    </form>
  </>;
}
