import { plainText } from './adminReportModel.js';
import type { AdminReportModels } from './adminReportModel.js';
import { isUnauthorizedStatus } from './adminPanelState.js';
import { formatClock, formatStamp } from './adminReportMarkup.js';
import { releaseMarkup, releaseActions, RELEASE_COPY, LOCKOUT_COPY, lockoutView, formatCountdown } from './adminReleaseMarkup.js';
import type { LockoutAction } from './adminReleaseMarkup.js';
import { buildMaintenanceRequest, buildLockoutRequest, isReleaseMode } from './adminReleaseRequest.js';
import type { AdminReleaseWrites, ReleaseBody, ReleaseMaintenance, ReleaseMode, ReleaseRefusal, ReleaseWriteResult } from './adminReleaseRequest.js';

type Fetcher = (path: string, init?: RequestInit) => unknown;
type StatusModel = AdminReportModels['status'];
type ReleaseRead = { failed: true; status: number } | { failed: false; model: StatusModel };
interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm(): void;
}

interface ReleaseHost extends AdminReleaseWrites {
  root: ParentNode;
  fetcher?: Fetcher;
  clock(): number;
  countdownTickMs: number;
  getActiveTab(): string | null;
  isDestroyed(): boolean;
  getMode(): ReleaseMode | undefined;
  readStatus(onModel: (model: StatusModel) => void, retry: () => void): Promise<ReleaseRead | null>;
  readAudit(): unknown;
  chip(text: string, tone?: string, title?: string): void;
  announce(message: string): void;
  confirm(options: Confirmation): unknown;
}

const AUDIT_UNSAVED = 'Done, but the audit log could not be saved. Check the audit log file.';

function find<T extends HTMLElement = HTMLElement>(root: ParentNode | null, selector: string) {
  return root?.querySelector?.<T>(selector) || null;
}

export function createAdminReleaseController(host: ReleaseHost) {
  const { root, clock, fetcher, countdownTickMs } = host;
  let countdownTimer: ReturnType<typeof setInterval> | null = null;
  let releaseBusy = false;
  let lockoutAction: LockoutAction | null = null;
  const cleanups: Array<() => void> = [];

  // ---- Release ---------------------------------------------------------------
  function renderRelease(model: StatusModel) {
    const maintenance = model.maintenance;
    const summary = find(root, '[data-release-summary]');
    if (summary) summary.innerHTML = releaseMarkup(maintenance, clock());
    renderLockout(maintenance);
    syncReleaseButtons(maintenance.mode);
    startCountdown();
  }

  // The public maintenance panel switch. It shows what the server reports and offers the one
  // change that makes sense next; nothing is optimistic.
  function renderLockout(maintenance: ReleaseMaintenance) {
    const view = lockoutView(maintenance);
    lockoutAction = view.action;
    const badge = find(root, '[data-lockout-badge]');
    if (badge) { badge.textContent = view.state; badge.setAttribute('data-lockout-state', view.locked ? 'on' : 'off'); }
    const note = find(root, '[data-lockout-note]');
    if (note) note.textContent = view.note;
    const button = find(root, '[data-lockout-action]');
    if (button) {
      button.setAttribute('data-lockout-action', view.action);
      const label = find(button, '[data-lockout-label]');
      if (label) label.textContent = LOCKOUT_COPY[view.action].label;
      button.setAttribute('aria-pressed', String(view.locked));
    }
  }

  // The drain countdown reads its target from the markup, so it only counts a deadline the
  // server reported. At zero it reads the state back once. The server ends the drain itself, and
  // a read that still says draining is drawn without a countdown, which stops this from looping.
  function stopCountdown() { if (countdownTimer !== null) { clearInterval(countdownTimer); countdownTimer = null; } }

  function tickCountdown() {
    const target = find(find(root, '[data-release-summary]'), '[data-release-countdown]');
    const deadline = Date.parse(target?.getAttribute('data-deadline') || '');
    if (!target || host.isDestroyed() || host.getActiveTab() !== 'release' || !Number.isFinite(deadline)) { stopCountdown(); return; }
    const remaining = deadline - clock();
    target.textContent = formatCountdown(remaining);
    if (remaining > 0) return;
    stopCountdown();
    void loadRelease();
  }

  function startCountdown() {
    stopCountdown();
    if (host.isDestroyed() || host.getActiveTab() !== 'release') return;
    if (!find(find(root, '[data-release-summary]'), '[data-release-countdown]')) return;
    countdownTimer = setInterval(tickCountdown, countdownTickMs);
    if (typeof countdownTimer === 'object') countdownTimer?.unref?.();
    tickCountdown();
  }

  function syncReleaseButtons(mode = host.getMode() || 'normal') {
    const allowed = releaseActions(mode);
    root.querySelectorAll?.<HTMLButtonElement>('[data-release-action]').forEach(button => {
      const action = button.getAttribute('data-release-action');
      button.disabled = releaseBusy || !isReleaseMode(action) || !allowed[action];
    });
    const lockout = find<HTMLButtonElement>(root, '[data-lockout-action]');
    if (lockout) lockout.disabled = releaseBusy || lockoutAction === null;
  }

  function releaseStatus(text: string, tone = '') {
    const target = find(root, '[data-release-status]');
    if (!target) return;
    target.textContent = text;
    target.classList.remove('green', 'warning');
    if (tone) target.classList.add(tone);
    target.setAttribute('role', tone === 'warning' ? 'alert' : 'status');
  }

  async function loadRelease() {
    const outcome = await host.readStatus(renderRelease, () => { void loadRelease(); });
    if (!outcome) return;
    if (outcome.failed) host.chip(isUnauthorizedStatus(outcome.status) ? 'ADMIN ACCESS REQUIRED' : 'RELEASE STATE UNAVAILABLE · RETRY', 'warning');
    else host.chip(`SYNCED · ${formatClock(outcome.model.generatedAt)}`, 'green', outcome.model.generatedAt);
  }

  // Returns false when a release action is already running or the panel has been torn down.
  function beginReleaseAction() {
    if (host.isDestroyed() || releaseBusy) return false;
    releaseBusy = true;
    syncReleaseButtons();
    releaseStatus('APPLYING…');
    return true;
  }

  // Puts the server verdict in the status line. An unaudited change still counts as applied, but says so.
  function showVerdict(result: ReleaseWriteResult, appliedText: string) {
    if (!result.ok) releaseStatus(`NOT APPLIED · ${isUnauthorizedStatus(result.status) ? 'ADMIN ACCESS REQUIRED' : result.error}`, 'warning');
    else if (result.audited === false) releaseStatus(AUDIT_UNSAVED, 'warning');
    else releaseStatus(appliedText, 'green');
  }

  // Moves focus to the fallback control when the focused one was removed or disabled by the refresh.
  function restoreFocusAfterRelease(fallbackSelector: string) {
    const active = globalThis.document?.activeElement as (HTMLElement & { disabled?: boolean }) | null | undefined;
    if (!active || active === globalThis.document.body || active.disabled) find(root, fallbackSelector)?.focus?.();
  }

  // Shared tail of both release actions: shows the verdict, then reads the state back from the server.
  async function settleRelease(result: ReleaseWriteResult, { appliedText, announcement, fallbackSelector }: {
    appliedText: string; announcement: string; fallbackSelector: string;
  }) {
    releaseBusy = false;
    if (host.isDestroyed()) return;
    showVerdict(result, appliedText);
    if (result.ok) host.announce(announcement);
    // Read the state back from the server either way.
    await Promise.all([loadRelease(), host.readAudit()]);
    restoreFocusAfterRelease(fallbackSelector);
  }

  async function applyMode(mode: ReleaseMode) {
    if (!beginReleaseAction()) return;
    // Read the fields again now: "minutes from now" counts from the moment of the change, not from the click.
    const request = buildMaintenanceRequest({ mode, ...readReleaseFields() }, clock());
    if (!request.ok) { releaseBusy = false; syncReleaseButtons(); markInvalid(request); return; }
    const result = await host.postMaintenance({ mode, message: request.body.message, releaseId: request.body.releaseId, deadline: request.body.deadline }, { fetcher });
    await settleRelease(result, {
      appliedText: `${RELEASE_COPY[mode].label} APPLIED · CONFIRMED BY SERVER`,
      announcement: 'Release mode changed.',
      fallbackSelector: '[data-release-summary]',
    });
  }

  const RELEASE_FIELDS = Object.freeze({
    releaseId: '[data-release-id]',
    deadlineMinutes: '[data-release-minutes]',
    deadlineAt: '[data-release-at]',
  });

  function readReleaseFields() {
    const value = (selector: string) => String(find<HTMLInputElement>(root, selector)?.value ?? '');
    return {
      message: plainText(value('[data-release-message]'), 200),
      releaseId: value(RELEASE_FIELDS.releaseId),
      deadlineMinutes: value(RELEASE_FIELDS.deadlineMinutes),
      deadlineAt: value(RELEASE_FIELDS.deadlineAt),
    };
  }

  function clearInvalid() {
    Object.values(RELEASE_FIELDS).forEach(selector => find(root, selector)?.removeAttribute?.('aria-invalid'));
  }

  // Names the field, says why in the status line and puts the cursor there. Nothing was sent.
  function markInvalid(refusal: ReleaseRefusal) {
    clearInvalid();
    const field = refusal.field === 'mode' || refusal.field === 'enabled' ? null : find(root, RELEASE_FIELDS[refusal.field]);
    field?.setAttribute?.('aria-invalid', 'true');
    releaseStatus(`NOT APPLIED · ${refusal.error}`, 'warning');
    field?.focus?.();
  }

  // The confirmation spells out what will be sent, so the operator sees the id and the deadline.
  function confirmDetail(body: ReleaseBody) {
    return [
      body.releaseId ? `Release ${body.releaseId}.` : '',
      body.deadline ? `Maintenance starts by itself at ${formatStamp(body.deadline)} UTC if rounds are still running.` : '',
    ].filter(Boolean).join(' ');
  }

  function requestMode(mode: unknown) {
    if (!isReleaseMode(mode) || releaseBusy) return;
    const request = buildMaintenanceRequest({ mode, ...readReleaseFields() }, clock());
    if (!request.ok) { markInvalid(request); return; }
    clearInvalid();
    const copy = RELEASE_COPY[mode];
    const detail = confirmDetail(request.body);
    // Cancel closes the dialog and does nothing; only the accept button reaches applyMode.
    void host.confirm({ title: copy.title, message: detail ? `${copy.message} ${detail}` : copy.message, confirmLabel: copy.confirm, onConfirm: () => { void applyMode(mode); } });
  }

  // ---- Public maintenance panel -------------------------------------------------
  // The request body for the public maintenance panel: "on" carries the message, "off" reopens the site.
  function lockoutPayload(action: LockoutAction, fields: ReturnType<typeof readReleaseFields>) {
    return action === 'on' ? { enabled: true, message: fields.message, releaseId: fields.releaseId } : { enabled: false, reopen: true };
  }

  async function applyLockout(action: LockoutAction) {
    if (!beginReleaseAction()) return;
    const result = await host.postLockout(lockoutPayload(action, readReleaseFields()), { fetcher });
    await settleRelease(result, {
      appliedText: LOCKOUT_COPY[action].applied,
      announcement: action === 'on' ? 'Maintenance panel is on.' : 'Maintenance panel is off. The site is open.',
      fallbackSelector: '[data-lockout-action]',
    });
  }

  function requestLockout() {
    if (releaseBusy || lockoutAction === null) return;
    const action = lockoutAction;
    const request = buildLockoutRequest(lockoutPayload(action, readReleaseFields()));
    if (!request.ok) { markInvalid(request); return; }
    clearInvalid();
    const copy = LOCKOUT_COPY[action];
    const detail = [request.body.enabled && request.body.releaseId ? `Release ${request.body.releaseId}.` : '', request.body.enabled && request.body.message ? `Visitors read: ${request.body.message}` : ''].filter(Boolean).join(' ');
    void host.confirm({ title: copy.title, message: detail ? `${copy.message} ${detail}` : copy.message, confirmLabel: copy.confirm, onConfirm: () => { void applyLockout(action); } });
  }

  function listen(button: HTMLElement, handler: () => void) {
    button.addEventListener?.('click', handler);
    cleanups.push(() => button.removeEventListener?.('click', handler));
  }

  root.querySelectorAll?.<HTMLButtonElement>('[data-release-action]').forEach(button => {
    listen(button, () => requestMode(button.getAttribute('data-release-action')));
  });
  const lockoutButton = find(root, '[data-lockout-action]');
  if (lockoutButton) listen(lockoutButton, requestLockout);

  function destroy() {
    stopCountdown();
    cleanups.splice(0).forEach(remove => remove());
  }

  return { loadRelease, stopCountdown, destroy };
}
