import { escapeHtml, formatCount, formatStamp } from './adminReportMarkup.js';
import type { ReleaseMaintenance, ReleaseMode } from './adminReleaseRequest.js';

export type LockoutAction = 'on' | 'off';

// Time left on a drain, to the second: 1h 02m 03s, 5m 07s, 42s.
export function formatCountdown(milliseconds: unknown) {
  const total = Math.max(0, Math.ceil(Number(milliseconds) / 1000)) || 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m ${seconds}s`;
  if (minutes) return `${minutes}m ${seconds}s`;
  return `${total}s`;
}

const MODE_WORDS = Object.freeze({ normal: 'OPEN', draining: 'DRAINING', maintenance: 'MAINTENANCE' });
const MODE_HINTS = Object.freeze({
  normal: 'New rooms and rounds are accepted.',
  draining: 'No new rooms or rounds. Rounds in progress can finish.',
  maintenance: 'No new rooms or rounds. The server is closed to play.',
});

const LOCKOUT_HINT = 'The site is closed. Visitors see the maintenance panel; operators and admin accounts can still sign in.';

// A drain with a future deadline shows a live countdown (the controller ticks it); a deadline
// already passed says so, which also keeps the countdown from re-arming after it ends.
function deadlineSpan(maintenance: ReleaseMaintenance, nowMs: number) {
  if (!maintenance.drainDeadline) return '';
  const stamp = `${escapeHtml(formatStamp(maintenance.drainDeadline))} UTC`;
  const remaining = Date.parse(maintenance.drainDeadline) - nowMs;
  if (maintenance.mode !== 'draining') return `<span>drain deadline <b>${stamp}</b></span>`;
  if (remaining > 0) return `<span>closes in <b data-release-countdown data-deadline="${escapeHtml(maintenance.drainDeadline)}">${escapeHtml(formatCountdown(remaining))}</b> at <b>${stamp}</b></span>`;
  return `<span>deadline reached <b>${stamp}</b></span>`;
}

export function releaseMarkup(maintenance: ReleaseMaintenance, nowMs = Date.now()) {
  const extras = [
    `<span><b>${formatCount(maintenance.activeRounds)}</b> active ${maintenance.activeRounds === 1 ? 'round' : 'rounds'}</span>`,
    maintenance.releaseId ? `<span>release <b>${escapeHtml(maintenance.releaseId)}</b></span>` : '',
    maintenance.lockout ? '<span>public panel <b>ON</b></span>' : '',
    deadlineSpan(maintenance, nowMs),
  ].filter(Boolean).join('');
  return `<div class="admin-release-mode" data-release-mode="${escapeHtml(maintenance.mode)}"><span class="admin-verdict-badge t-label f12" data-release-badge>${MODE_WORDS[maintenance.mode]}</span><p class="t-body ink-2">${escapeHtml(maintenance.lockout ? LOCKOUT_HINT : MODE_HINTS[maintenance.mode])}</p></div><p class="t-label f12 admin-totals-line">${extras}</p>${maintenance.message ? `<p class="t-body ink-2 admin-release-message">Players see: ${escapeHtml(maintenance.message)}</p>` : ''}`;
}

// Which release actions make sense from each mode.
export function releaseActions(mode: ReleaseMode) {
  return { draining: mode === 'normal', maintenance: mode !== 'maintenance', normal: mode !== 'normal' };
}

export const RELEASE_COPY = Object.freeze({
  draining: { label: 'DRAIN', title: 'Start draining?', message: 'No new rooms or rounds are accepted. Rounds in progress can finish.', confirm: 'START DRAIN' },
  maintenance: { label: 'MAINTENANCE', title: 'Enter maintenance?', message: 'No new rooms or rounds are accepted. Check active rounds first; Drain lets them finish.', confirm: 'ENTER MAINTENANCE' },
  normal: { label: 'RESUME', title: 'Resume normal service?', message: 'New rooms and rounds are accepted again.', confirm: 'RESUME SERVICE' },
});

// The public maintenance panel switch: what it says now, what pressing it does, and the confirmation.
export const LOCKOUT_COPY = Object.freeze({
  on: { title: 'Show the maintenance panel?', message: 'Visitors see the under-maintenance panel and cannot create or join rooms. Players already seated keep playing. Operators and admin accounts can still sign in.', confirm: 'SHOW PANEL', label: 'SHOW MAINTENANCE PANEL', applied: 'PANEL ON · CONFIRMED BY SERVER' },
  off: { title: 'Turn the maintenance panel off?', message: 'The panel goes away and the site reopens to everyone: new rooms and rounds are accepted again.', confirm: 'TURN OFF AND REOPEN', label: 'TURN PANEL OFF · REOPEN SITE', applied: 'PANEL OFF · SITE OPEN · CONFIRMED BY SERVER' },
});

export function lockoutView(maintenance: ReleaseMaintenance) {
  const locked = maintenance.lockout === true;
  const state = locked ? 'ON · VISITORS ARE LOCKED OUT' : 'OFF';
  const note = maintenance.operatorPassword === true ? 'Operator password is set; operators can sign in on the panel.' : 'No operator password set; only admin accounts can pass the lockout.';
  const action: LockoutAction = locked ? 'off' : 'on';
  return { locked, state, note, action };
}
