import { esc } from './clientDom.js';
import { closeSurface, openSurface } from './clientSurfaces.js';
import { closeButtonHTML } from './clientCloseButton.js';
import { hasClientRenderer, renderClientSlot } from './clientRenderer.js';

import type {
  AccountRightsFieldModel, AccountRightsFormModel, AccountRightsModel, AccountRightsSectionModel,
} from '../client-v2/src/AccountRights';

import type {
  AccountLifecycleEvent, AccountLifecycleState, AccountRightsHooks, OwnerRightsAccount, OwnerRightsState,
  RightsAck, RightsBroadcastEvent, RightsFormKind, RightsMarkupInput, RightsProjection, RightsReply, RightsRequests,
  RightsState, SessionFields,
} from './clientAccountRightsTypes.js';

interface FormCopy {
  readonly title: string;
  readonly description: string;
  readonly badge: string;
  readonly submitClass: string;
  readonly submitTextClass: string;
  readonly submitLabel: string;
}
interface FormAction {
  request(password: string): Promise<RightsAck>;
  applyLocal(response: RightsReply): void;
  lifecycle(response: RightsReply): RightsBroadcastEvent;
  readonly status: string;
}
type LifecycleHandler = (event: AccountLifecycleEvent, target: OwnerRightsState, account: OwnerRightsAccount) => void;

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);

const ACCOUNT_STORAGE_KEYS = [
  'poorup.account.session.v1', 'poorup.profiles.v1', 'poorup.active-design.v1',
  'poorup.achievements.v1', 'poorup.guest-alias.v1', 'poorup.game-save.v1'
];
let host: AccountRightsHooks = { state: null, emitServer: () => {}, announce: () => {}, refresh: () => {} };

const EXPORT_DATA_BUTTON: AccountRightsSectionModel['actions'][number] = {
  attribute: 'data-account-export', className: 'btn-dark', label: 'DOWNLOAD MY DATA'
};

const ACCOUNT_RIGHTS_SECTIONS: Readonly<Record<'pending' | 'active', Omit<AccountRightsSectionModel, 'copy'>>> = {
  pending: {
    sectionClass: 'account-rights account-rights-pending',
    badgeClass: 'red',
    badgeLabel: 'ACCOUNT STATUS',
    statusClass: 't-label f11',
    statusId: null,
    statusLabel: 'DELETION PENDING',
    heading: 'Your account is restricted',
    actions: [EXPORT_DATA_BUTTON, { attribute: 'data-account-cancel-deletion', className: 'btn-dark', label: 'CANCEL DELETION' }]
  },
  active: {
    sectionClass: 'account-rights',
    badgeClass: 'g400',
    badgeLabel: 'DATA RIGHTS',
    statusClass: 't-micro ink-3',
    statusId: 'account-rights-status',
    statusLabel: 'ACCOUNT CONTROLS',
    heading: 'Manage your account data',
    actions: [
      EXPORT_DATA_BUTTON,
      { attribute: 'data-account-revoke-sessions', className: 'btn-dark', label: 'REVOKE OTHER SESSIONS' },
      { attribute: 'data-recovery-email', className: 'btn-dark', label: 'RECOVERY EMAIL' },
      { attribute: 'data-account-delete', className: 'cta-red', label: 'DELETE ACCOUNT' }
    ]
  }
};

const RIGHTS_FORM_COPY: Readonly<Record<RightsFormKind, FormCopy>> = {
  delete: {
    title: 'Delete account',
    description: 'This starts a 30-day recovery period. Type DELETE ACCOUNT and confirm your current password. You must leave any table first.',
    badge: 'red',
    submitClass: 'cta-red',
    submitTextClass: 'cta-text cta-text-sm',
    submitLabel: 'REQUEST DELETION'
  },
  cancel: {
    title: 'Cancel deletion',
    description: 'Restore your account before the scheduled purge. Confirm your current password.',
    badge: 'g400',
    submitClass: 'btn-dark',
    submitTextClass: 't-label f11',
    submitLabel: 'CANCEL DELETION'
  },
  recovery: {
    title: 'Set recovery email',
    description: 'Add an email for password recovery. The address is inactive until its single-use verification link is confirmed.',
    badge: 'g400',
    submitClass: 'cta-red',
    submitTextClass: 'cta-text cta-text-sm',
    submitLabel: 'SEND VERIFICATION EMAIL'
  }
};

function readFields(value: unknown): Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function safeDate(value: unknown) {
  const parsed = Date.parse(String(value || ''));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function isRightsSource(source: Readonly<Record<string, unknown>>) {
  if (typeof source.username === 'string') return true;
  if (Object.prototype.hasOwnProperty.call(source, 'accountDeactivated')) return true;
  return Boolean(source.deletionDueAt);
}

export function normalizeAccountRights(account: unknown): RightsProjection {
  const fields = readFields(account);
  const source = readFields(fields.account || account);
  if (!isRightsSource(source)) return { state: 'guest', dueAt: null, requestedAt: null };
  const pending = source.accountDeactivated === true || Boolean(safeDate(source.deletionDueAt));
  return { state: pending ? 'pending' : 'active', dueAt: safeDate(source.deletionDueAt), requestedAt: safeDate(source.deletionRequestedAt) };
}

function operatorSectionMarkup() {
  return `<section class="account-operator" aria-labelledby="account-operator-heading"><div class="account-operator-head"><span class="t-micro g400">PARLOR OPERATIONS</span><span class="t-label f11 account-operator-badge">ADMIN</span></div><h3 class="t-label f12 g100" id="account-operator-heading">Operator console</h3><p class="t-micro ink-3">Open the internal analytics and bot-provider desk. Aggregate evidence only.</p><div class="account-operator-actions"><button class="btn-dark account-operator-open" type="button" data-admin-console><span class="t-label f11">OPEN OPERATOR CONSOLE</span></button></div></section>`;
}

function rightsSectionCopy(state: RightsState, accountState: RightsMarkupInput, normalized: Pick<RightsMarkupInput, 'dueAt'>) {
  if (state === 'pending') {
    const due = safeDate(accountState.dueAt || normalized.dueAt);
    const dueLabel = due ? new Date(due).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'AFTER THE GRACE PERIOD';
    return `Final deletion is scheduled for ${dueLabel}. Profile recovery, export, cancellation, and sign out remain available.`;
  }
  return 'Export a copy, revoke other sessions, or set a verified recovery email. Deletion starts a 30-day recovery period.';
}

function isAdminAccount(accountState: RightsMarkupInput) {
  return accountState.isAdmin === true || accountState.account?.isAdmin === true;
}

// The one projection both renderers print.
function accountRightsModel(accountState: RightsMarkupInput): AccountRightsModel {
  const normalized = accountState.state ? accountState : normalizeAccountRights(accountState);
  const state = normalized.state || 'guest';
  const section = state === 'active' || state === 'pending'
    ? { ...ACCOUNT_RIGHTS_SECTIONS[state], copy: rightsSectionCopy(state, accountState, normalized) }
    : null;
  return { section, operator: isAdminAccount(accountState) && state !== 'guest' };
}

function rightsSectionMarkup(section: AccountRightsSectionModel) {
  const statusId = section.statusId ? ` id="${section.statusId}"` : '';
  const actions = section.actions.map(action => `<button class="${action.className}" type="button" ${action.attribute}>${action.label}</button>`).join('');
  return `<section class="${section.sectionClass}" aria-labelledby="account-rights-heading"><div class="account-rights-head"><span class="t-micro ${section.badgeClass}">${section.badgeLabel}</span><span class="${section.statusClass}" role="status" aria-live="polite"${statusId}>${section.statusLabel}</span></div><h3 class="t-label f12 g100" id="account-rights-heading">${section.heading}</h3><p class="t-micro ink-3">${esc(section.copy)}</p><div class="account-rights-actions">${actions}</div></section>`;
}

export function accountRightsMarkup(accountState: RightsMarkupInput = {}) {
  const { section, operator } = accountRightsModel(accountState);
  return (section ? rightsSectionMarkup(section) : '') + (operator ? operatorSectionMarkup() : '');
}

function assignDeletionState(account: OwnerRightsAccount, { active, dueAt = null, requestedAt = null, requestId = null }: {
  active: boolean; dueAt?: string | null; requestedAt?: string | null; requestId?: string | null;
}) {
  account.accountDeactivated = active;
  account.deletionDueAt = dueAt;
  account.deletionRequestedAt = requestedAt;
  account.deletionRequestId = requestId;
}

function resetAccountSession(target: OwnerRightsState) {
  clearAccountOwnedClientState();
  if (Array.isArray(target.profiles)) target.profiles = [];
}

function resetAccountRecords(target: OwnerRightsState) {
  resetAccountSession(target);
  if (target.achievementRecords instanceof Map) target.achievementRecords.clear();
  if (target.unlockedAchievements instanceof Set) target.unlockedAchievements.clear();
  if (target.social && typeof target.social === 'object') target.social = { friends: [], requests: [], outgoing: [], invites: [], notifications: [], recentPlayers: [] };
  target.account = null;
}

const LIFECYCLE_HANDLERS: Readonly<Record<AccountLifecycleState, LifecycleHandler>> = {
  'deletion-pending': (event, target, account) => assignDeletionState(account, {
    active: true,
    dueAt: event.dueAt || null,
    requestedAt: event.requestedAt || new Date().toISOString(),
    requestId: event.requestId || null
  }),
  'deletion-cancelled': (event, target, account) => assignDeletionState(account, { active: false }),
  'deleted': (event, target) => resetAccountRecords(target),
  'signed-out': (event, target) => {
    resetAccountSession(target);
    target.account = null;
  }
};

const ACCOUNT_LIFECYCLE_STATES: ReadonlySet<AccountLifecycleState> = new Set([
  'deletion-pending', 'deletion-cancelled', 'deleted', 'signed-out'
]);

function isAccountLifecycleState(value: unknown): value is AccountLifecycleState {
  return ACCOUNT_LIFECYCLE_STATES.has(value as AccountLifecycleState);
}

function nullableLifecycleString(value: unknown) {
  return typeof value === 'string' ? value : null;
}

function lifecycleEvent(raw: unknown): AccountLifecycleEvent | null {
  const { state, dueAt, requestedAt, requestId } = readFields(raw);
  if (!isAccountLifecycleState(state)) return null;
  return { state, dueAt: nullableLifecycleString(dueAt), requestedAt: nullableLifecycleString(requestedAt),
    requestId: nullableLifecycleString(requestId) };
}

export function reconcileAccountLifecycleEvent(raw: unknown, target = host.state) {
  const event = lifecycleEvent(raw);
  if (!target || !event) return false;
  const account = target.account?.account || target.account;
  if (!account) return false;
  const handler = LIFECYCLE_HANDLERS[event.state];
  handler(event, target, account);
  host.refresh?.();
  return true;
}

function clearAccountOwnedClientState(storage: Pick<Storage, 'removeItem'> | undefined = globalThis.localStorage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  ACCOUNT_STORAGE_KEYS.forEach(key => { try { storage.removeItem(key); } catch { /* storage may be unavailable */ } });
}

export function configureAccountRights(next: AccountRightsHooks = {}) {
  host = { ...host, ...next };
}

function sessionPayload(): SessionFields;
function sessionPayload<Fields extends object>(extra: Fields): Fields & SessionFields;
function sessionPayload(extra: object = {}) {
  const token = host.state?.account?.sessionToken || '';
  return token ? { sessionToken: token, ...extra } : extra;
}

function setStatus(message: string) {
  const status = $('#account-rights-status');
  if (status) status.textContent = message;
  host.announce?.(message);
}

function broadcastLifecycle(event: RightsBroadcastEvent) {
  try { globalThis.localStorage?.setItem('poorup.account.lifecycle.v1', JSON.stringify({ ...event, nonce: `${Date.now()}-${Math.random()}` })); } catch { /* storage may be unavailable */ }
}

function closeAccountDialog() {
  closeSurface('#account-modal');
}

const PASSWORD_FIELD: AccountRightsFieldModel = {
  label: 'Current password', id: 'account-rights-password', type: 'password', autoComplete: 'current-password'
};

const RIGHTS_FORM_FIELDS: Readonly<Record<RightsFormKind, readonly AccountRightsFieldModel[]>> = {
  delete: [PASSWORD_FIELD, {
    label: 'Type DELETE ACCOUNT', id: 'account-rights-phrase', autoComplete: 'off',
    describedBy: 'account-rights-form-error', placeholder: 'DELETE ACCOUNT'
  }],
  cancel: [PASSWORD_FIELD],
  recovery: [{ label: 'Recovery email', id: 'account-rights-email', type: 'email', autoComplete: 'email' }, PASSWORD_FIELD]
};

function rightsFormModel(kind: RightsFormKind): AccountRightsFormModel {
  return { ...(RIGHTS_FORM_COPY[kind] || RIGHTS_FORM_COPY.recovery), fields: RIGHTS_FORM_FIELDS[kind] || RIGHTS_FORM_FIELDS.recovery };
}

function optionalAttribute(name: string, value: string | undefined) {
  return value ? ` ${name}="${value}"` : '';
}

function rightsFieldMarkup(field: AccountRightsFieldModel) {
  const attributes = `${optionalAttribute('type', field.type)}${optionalAttribute('aria-describedby', field.describedBy)}${optionalAttribute('placeholder', field.placeholder)}`;
  return `<label class="account-field"><span class="t-label f12 g-muted">${esc(field.label)}</span><input class="field" id="${field.id}"${attributes} autocomplete="${field.autoComplete}" required></label>`;
}

function rightsFormMarkup(form: AccountRightsFormModel) {
  return `<div class="account-modal-body account-rights-dialog"><div class="account-modal-head"><div><div class="t-micro ${form.badge}">ACCOUNT DATA DESK</div><h2 class="t-section g100" id="account-rights-dialog-title">${esc(form.title)}</h2></div>${closeButtonHTML({ id: "account-rights-close", label: "Close account data dialog" })}</div><p class="t-body ink-2" id="account-rights-dialog-description">${esc(form.description)}</p><form id="account-rights-form">${form.fields.map(rightsFieldMarkup).join('')}<p class="account-form-error" id="account-rights-form-error" role="alert" aria-live="assertive"></p><button class="${form.submitClass}" type="submit"><span class="${form.submitTextClass}">${esc(form.submitLabel)}</span></button></form></div>`;
}

// A new body per opening, like the legacy markup rewrite: fields always start
// empty, and the sign-in and edit views still replace the whole card.
function paintRightsForm(card: HTMLElement, form: AccountRightsFormModel) {
  if (!hasClientRenderer('accountRightsForm')) {
    card.innerHTML = rightsFormMarkup(form);
    return;
  }
  const body = document.createElement('div');
  body.className = 'account-modal-body account-rights-dialog';
  card.replaceChildren(body);
  renderClientSlot('accountRightsForm', body, form);
}

function openRightsForm(kind: RightsFormKind, trigger: HTMLButtonElement) {
  const card = $('#account-card');
  if (!card) return;
  paintRightsForm(card, rightsFormModel(kind));
  if (trigger instanceof HTMLElement) {
    const { setSurfaceReturnFocus } = host;
    setSurfaceReturnFocus?.(trigger);
  }
  openSurface('#account-modal', '#account-rights-password', { trigger });
  $('#account-rights-close')?.addEventListener('click', closeAccountDialog);
  const form = $<HTMLFormElement>('#account-rights-form');
  form?.addEventListener('submit', (event) => submitRightsForm(event, kind, form));
}

function fieldValue(id: string) {
  // Keep the existing selector contract in this parity-only port.
  return $<HTMLInputElement>(id)?.value || '';
}

function requestFromServer<Event extends keyof RightsRequests>(eventName: Event, payload: RightsRequests[Event]): Promise<RightsAck> {
  return new Promise(resolve => host.emitServer?.(eventName, payload, resolve));
}

function setFormBusy(button: HTMLButtonElement | null, busy: boolean) {
  if (!button) return;
  if (busy) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    return;
  }
  button.disabled = false;
  button.removeAttribute('aria-busy');
}

function rejectRightsForm(error: HTMLElement | null, response: RightsAck, button: HTMLButtonElement | null) {
  if (error) error.textContent = response?.error || 'The server could not process that request.';
  setFormBusy(button, false);
}

function assignPendingDeletion(account: OwnerRightsAccount, response: RightsReply) {
  assignDeletionState(account, {
    active: true,
    dueAt: response.dueAt || null,
    requestedAt: new Date().toISOString(),
    requestId: response.requestId || null
  });
}

function noop() {}

const RIGHTS_FORM_ACTIONS: Readonly<Record<RightsFormKind, FormAction>> = {
  delete: {
    request: (password) => requestFromServer('account-delete-request', sessionPayload({ currentPassword: password, typedPhrase: fieldValue('account-rights-phrase'), requestId: `delete-${Date.now()}` })),
    applyLocal: (response) => {
      const account = host.state?.account?.account;
      if (account) assignPendingDeletion(account, response);
    },
    lifecycle: (response) => ({ state: 'deletion-pending', dueAt: response.dueAt || null, requestId: response.requestId || null }),
    status: 'ACCOUNT DELETION REQUESTED'
  },
  cancel: {
    request: (password) => requestFromServer('account-delete-cancel', sessionPayload({ currentPassword: password, requestId: host.state?.account?.account?.deletionRequestId || '' })),
    applyLocal: () => {
      const account = host.state?.account?.account;
      if (account) assignDeletionState(account, { active: false });
    },
    lifecycle: () => ({ state: 'deletion-cancelled' }),
    status: 'ACCOUNT DELETION CANCELLED'
  },
  recovery: {
    request: (password) => requestFromServer('account-recovery-email-request', sessionPayload({ currentPassword: password, email: fieldValue('account-rights-email') })),
    applyLocal: noop,
    lifecycle: () => ({ state: 'recovery-email-pending' }),
    status: 'CHECK YOUR EMAIL TO VERIFY RECOVERY'
  }
};

function rightsFormAction(kind: RightsFormKind) {
  return RIGHTS_FORM_ACTIONS[kind] || RIGHTS_FORM_ACTIONS.recovery;
}

async function submitRightsForm(event: SubmitEvent, kind: RightsFormKind, form: HTMLFormElement) {
  event.preventDefault();
  const error = $('#account-rights-form-error');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  setFormBusy(button, true);
  const action = rightsFormAction(kind);
  const response = await action.request(fieldValue('account-rights-password'));
  if (!response?.success) {
    rejectRightsForm(error, response, button);
    return;
  }
  action.applyLocal(response);
  closeAccountDialog();
  renderAccountRights();
  host.refresh?.();
  broadcastLifecycle(action.lifecycle(response));
  setStatus(action.status);
}

function exportAccount() {
  host.emitServer?.('account-export', sessionPayload(), handleAccountExport);
}

function handleAccountExport(response: RightsAck) {
  if (!response?.success) { setStatus(response?.error || 'ACCOUNT EXPORT UNAVAILABLE'); return; }
  triggerAccountDownload(response);
  setStatus('ACCOUNT EXPORT READY');
}

function triggerAccountDownload(response: RightsReply) {
  const blob = new Blob([JSON.stringify(response.document) ?? 'undefined'], { type: response.contentType || 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = response.filename || 'poorup-account-export.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let paintRevision = 0;

export function renderAccountRights(account: OwnerRightsAccount | null | undefined = host.state?.account?.account) {
  const root = $('#account-rights-content');
  if (!root) return;
  const rights = normalizeAccountRights(account);
  const view = { ...rights, isAdmin: account?.isAdmin === true };
  if (hasClientRenderer('accountRights')) {
    // Every paint replaces the nodes, as the markup rewrite does: a status
    // message or a disabled button does not outlive it.
    paintRevision += 1;
    renderClientSlot('accountRights', root, { ...accountRightsModel(view), revision: paintRevision });
    return;
  }
  root.innerHTML = accountRightsMarkup(view);
}

function openAdminConsole() {
  const destination = '/admin/analytics';
  if (typeof globalThis.location?.assign === 'function') globalThis.location.assign(destination);
  else if (globalThis.location) globalThis.location.href = destination;
}

function revokeOtherSessions(trigger: HTMLButtonElement) {
  trigger.disabled = true;
  host.emitServer?.('account-revoke-sessions', sessionPayload(), (response) => {
    trigger.disabled = false;
    setStatus(response?.success ? 'OTHER SESSIONS REVOKED' : response?.error || 'SESSION ACTION FAILED');
  });
}

const ACCOUNT_TRIGGER_ACTIONS: readonly (readonly [attribute: string, action: (trigger: HTMLButtonElement) => void])[] = [
  ['data-account-export', () => exportAccount()],
  ['data-account-revoke-sessions', revokeOtherSessions],
  ['data-account-delete', (trigger) => openRightsForm('delete', trigger)],
  ['data-account-cancel-deletion', (trigger) => openRightsForm('cancel', trigger)],
  ['data-recovery-email', (trigger) => openRightsForm('recovery', trigger)]
];
const ACCOUNT_TRIGGER_SELECTOR = ACCOUNT_TRIGGER_ACTIONS.map(([attribute]) => `[${attribute}]`).join(',');

export function bindAccountRights() {
  const root = $('#account-rights-content');
  if (!root || root.dataset.bound === '1') return;
  root.dataset.bound = '1';
  root.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('[data-admin-console]')) {
      event.preventDefault();
      openAdminConsole();
      return;
    }
    const trigger = event.target.closest<HTMLButtonElement>(ACCOUNT_TRIGGER_SELECTOR);
    if (!trigger) return;
    const action = ACCOUNT_TRIGGER_ACTIONS.find(([attribute]) => trigger.hasAttribute(attribute));
    action?.[1](trigger);
  });
}
