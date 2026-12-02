export interface AccountEntryModel {
  readonly mode: 'login' | 'register';
  readonly title: string;
  readonly description: string;
  readonly submitLabel: string;
}

// Presentation only. The native fields (including the password) are
// uncontrolled and the existing account controller owns FormData, focus,
// status announcements, credentials, the socket and the session exchange.
export function AccountEntry({ mode, title, description, submitLabel }: AccountEntryModel) {
  const register = mode === 'register';
  return <>
    <div className="account-modal-head">
      <div>
        <div className="t-micro g400">POORUP IDENTITY</div>
        <h2 className="t-section g100" id="account-modal-title">{title}</h2>
      </div>
      <button className="btn-dark surface-close" id="account-modal-close" type="button" aria-label="Close account dialog" title="Close account dialog">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close" /></svg>
      </button>
    </div>
    <p className="t-body ink-2" id="account-modal-description">{description}</p>
    <div className="account-modal-tabs" role="toolbar" aria-label="Account actions">
      <button className={'rooms-tab' + (register ? ' is-active' : '')} id="account-tab-register" type="button" aria-pressed={register}>
        <span className="t-label f12">CREATE ACCOUNT</span>
      </button>
      <button className={'rooms-tab' + (register ? '' : ' is-active')} id="account-tab-login" type="button" aria-pressed={!register}>
        <span className="t-label f12">SIGN IN</span>
      </button>
    </div>
    <form className="account-form" id="account-form">
      <label className="account-field" id="account-username-field">
        <span className="t-label f12 g-muted">Username</span>
        <input className="field" id="account-username-input" name="username" maxLength={16} minLength={3}
          pattern="[A-Za-z0-9_]{3,16}" autoComplete="username" aria-describedby={register ? 'account-username-status' : undefined}
          required placeholder="night_player" />
        {register && <span className="account-username-status t-micro ink-3" id="account-username-status" role="status" aria-live="polite">
          3–16 letters, numbers, or underscores
        </span>}
      </label>
      {register && <label className="account-field">
        <span className="t-label f12 g-muted">Display Name</span>
        <input className="field" id="account-display-input" name="displayName" maxLength={18} autoComplete="nickname"
          required placeholder="Marlowe" defaultValue="" />
      </label>}
      <label className="account-field">
        <span className="t-label f12 g-muted">Password</span>
        <input className="field" id="account-password-input" name="password" type="password" minLength={8} maxLength={72}
          autoComplete={register ? 'new-password' : 'current-password'} required placeholder="8 characters minimum" />
      </label>
      <p className="account-form-error" id="account-form-error" aria-live="off" />
      <button className="cta-red account-submit" type="submit"><span className="cta-text cta-text-sm">{submitLabel}</span></button>
    </form>
    <p className="t-micro ink-3 account-modal-foot">Guest play remains available without an account. Passwords are never shown in the game UI.</p>
  </>;
}
