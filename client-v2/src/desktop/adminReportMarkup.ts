// Escaped, view-only operator report markup. Null counts are not recorded.
import type { AdminReportModels } from "./adminReportModel.js";

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, character => ESCAPES[character] ?? character);
}

const NOT_RECORDED = '<span class="admin-null">not recorded</span>';

export function formatCount(value: unknown) {
  return value === null || value === undefined ? NOT_RECORDED : escapeHtml(Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 }));
}

// A live counter nothing has incremented yet is unknown, which is not the same as zero.
function formatSinceStart(value: unknown) {
  return value === null || value === undefined ? '<span class="admin-null">not recorded yet</span>' : formatCount(value);
}

function formatRate(value: unknown) {
  if (value === null || value === undefined) return NOT_RECORDED;
  return escapeHtml(`${(Number(value) * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`);
}

export function formatDuration(seconds: unknown) {
  if (seconds === null || seconds === undefined) return '-';
  const total = Math.max(0, Math.floor(Number(seconds)));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes) return `${minutes}m ${String(total % 60).padStart(2, '0')}s`;
  return `${total}s`;
}

export function formatClock(iso: string | null | undefined) {
  const time = Date.parse(iso || '');
  if (Number.isNaN(time)) return '-';
  return `${new Date(time).toISOString().slice(11, 19)} UTC`;
}

export function formatStamp(iso: string | null | undefined) {
  const time = Date.parse(iso || '');
  if (Number.isNaN(time)) return '-';
  return new Date(time).toISOString().slice(0, 16).replace('T', ' ');
}

function fact(label: string, value: string) { return `<div><dt class="t-micro ink-3">${escapeHtml(label)}</dt><dd class="t-label f12">${value}</dd></div>`; }

const HEALTH_WORDS = Object.freeze({ healthy: 'HEALTHY', degraded: 'DEGRADED', down: 'DOWN', unknown: 'NO READING' });
const CHECK_WORDS = Object.freeze({ ok: 'OK', warn: 'WARN', bad: 'FAILING', unknown: 'NO DATA' });

// One slim line: the verdict, then only the checks that are not fine. A healthy server is just the pill.
export function healthMarkup(status: AdminReportModels["status"]) {
  const health = status.health;
  const issues = health.checks.filter(check => check.state === 'warn' || check.state === 'bad');
  const list = issues.map(check => `<li class="admin-issue" data-check-state="${escapeHtml(check.state)}"${check.detail ? ` title="${escapeHtml(check.detail)}"` : ''}><span class="t-label f12">${escapeHtml(check.label || check.id)}</span> <span class="t-label f11 admin-issue-state">${CHECK_WORDS[check.state]}</span>${check.detail ? `<span class="sr-only"> ${escapeHtml(check.detail)}</span>` : ''}</li>`).join('');
  return `<div class="admin-health-line" data-health-state="${escapeHtml(health.state)}"><span class="admin-verdict-badge t-label f12" data-health-badge>${HEALTH_WORDS[health.state]}</span>${list ? `<ul class="admin-issues" aria-label="Checks that need attention">${list}</ul>` : ''}</div>`;
}

const ROOM_COLUMNS = Object.freeze(['Room', 'Phase', 'Visibility', 'Humans', 'Bots', 'Round', 'Age', 'Idle', 'State']);

function plural(count: number, word: string) { return `${count} ${word}${count === 1 ? '' : 's'}`; }

function reconnectsSpan(value: unknown) {
  return value === null || value === undefined ? `<span>reconnects since start: ${formatSinceStart(value)}</span>` : `<span><b>${formatCount(value)}</b> reconnects since start</span>`;
}

export function roomsMarkup(model: AdminReportModels["rooms"]) {
  const totals = model.totals;
  const rows = model.rooms.map(room => `<tr data-room-id="${escapeHtml(room.id)}"${room.stalled ? ' data-stalled="true"' : ''}><th scope="row" class="admin-mono">${escapeHtml(room.id)}</th><td>${escapeHtml(room.phase)}</td><td>${escapeHtml(room.visibility)}</td><td class="admin-num">${formatCount(room.humans)}</td><td class="admin-num">${formatCount(room.bots)}</td><td class="admin-num">${room.round === null ? '-' : formatCount(room.round)}</td><td class="admin-num">${escapeHtml(formatDuration(room.ageSeconds))}</td><td class="admin-num">${escapeHtml(formatDuration(room.idleSeconds))}</td><td>${room.stalled ? '<span class="admin-flag">STALLED</span>' : 'ok'}</td></tr>`).join('');
  return {
    // One line, not a sidebar of five tiles.
    totals: `<p class="t-label f12 admin-totals-line">${[['rooms', totals.rooms], ['lobby', totals.lobby], ['playing', totals.playing], ['humans', totals.humans], ['bots', totals.bots]].map(([name, value]) => `<span><b>${formatCount(value)}</b> ${name}</span>`).join('')}${reconnectsSpan(model.sinceStart?.reconnects)}</p>`,
    table: `<table class="admin-table"><caption class="sr-only">Live rooms, newest first. Room ids are one-way hashes, not invite codes.</caption><thead><tr>${ROOM_COLUMNS.map(column => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`,
    count: model.rooms.length,
    noun: plural(model.rooms.length, 'room'),
  };
}

// Usage is one slim line of totals. A number the rollup does not record says so.
export function botsMarkup(model: AdminReportModels["bots"]) {
  const totals = model.totals;
  return {
    line: `<dl class="admin-usage-line">${fact('BOT MATCHES', formatCount(totals.botMatches))}${fact('AI DECISIONS', formatCount(totals.decisions))}${fact('FALLBACKS', formatCount(totals.fallbacks))}${fact('FALLBACK RATE', formatRate(totals.fallbackRate))}${fact('SAMPLE', formatCount(totals.sampleSize))}${fact('FALLBACKS SINCE START', formatSinceStart(model.sinceStart?.fallbacks))}</dl>`,
  };
}

export const AUDIT_LIMIT = 10;

// Shown above the audit list whenever the server reports a corrupt or unreadable audit file.
export function auditHealthMarkup(health: AdminReportModels["audit"]["health"] | null | undefined) {
  if (!health || health.state === 'ok' || !health.message) return '';
  return `<p class="t-body admin-log-warning" role="status">${escapeHtml(health.message)}</p>`;
}

export function auditMarkup(entries: readonly AdminReportModels["audit"]["entries"][number][]) {
  return `<ol class="admin-log">${entries.slice(0, AUDIT_LIMIT).map(entry => `<li class="admin-log-entry" data-outcome="${escapeHtml(entry.outcome)}"><span class="t-label f12 admin-log-what">${escapeHtml(entry.action.toUpperCase())}${entry.target ? ` · ${escapeHtml(entry.target)}` : ''}</span><span class="t-label f11 admin-log-result">${entry.outcome === 'failed' ? 'FAILED' : 'OK'}</span><span class="t-micro ink-3 admin-log-meta"><time datetime="${escapeHtml(entry.at)}">${escapeHtml(formatStamp(entry.at))} UTC</time> · ${escapeHtml(entry.actor)}</span></li>`).join('')}</ol>`;
}
