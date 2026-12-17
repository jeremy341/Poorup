import { MODES, oneOf, plainText, isoText, normalizeMaintenance } from './adminReportModel.js';
function fields(payload) {
    return payload && typeof payload === 'object' ? payload : {};
}
export function isReleaseMode(value) {
    return MODES.some(mode => mode === value);
}
// What the server accepts (see parseReleaseId / parseDeadline in adminOpsRoutes.js): the same
// rules here only save the operator a round trip; the server stays the authority.
const RELEASE_ID_PATTERN = /^[A-Za-z0-9._-]{1,80}$/;
export const MAX_DEADLINE_MINUTES = 14 * 24 * 60;
const RELEASE_ID_ERROR = 'The release ID may use letters, digits, dots, dashes and underscores, up to 80 characters.';
const MINUTE_MS = 60_000;
function refuse(field, error) { return { ok: false, field, error }; }
function minutesDeadline(text, nowMs) {
    if (!/^[0-9]+$/.test(text))
        return refuse('deadlineMinutes', 'Drain minutes must be a whole number, 1 or more.');
    const minutes = Number(text);
    if (minutes < 1 || minutes > MAX_DEADLINE_MINUTES)
        return refuse('deadlineMinutes', 'Drain minutes must be between 1 and 20160 (14 days).');
    return { ok: true, deadline: new Date(nowMs + minutes * MINUTE_MS).toISOString() };
}
function dateDeadline(text, nowMs) {
    const at = Date.parse(text);
    if (!Number.isFinite(at))
        return refuse('deadlineAt', 'The drain deadline is not a valid date and time.');
    if (at <= nowMs)
        return refuse('deadlineAt', 'The drain deadline must be in the future.');
    if (at - nowMs > MAX_DEADLINE_MINUTES * MINUTE_MS)
        return refuse('deadlineAt', 'The drain deadline must be within the next 14 days.');
    return { ok: true, deadline: new Date(at).toISOString() };
}
// The form's fields become a request body, or one reason and the field to blame.
// A datetime-local value has no zone, so Date.parse reads it as the operator's local time.
// An id or deadline the chosen mode does not use never blocks the change.
// Returns a refusal, or null when the release id is absent or does not apply.
function applyReleaseId(body, chosen, releaseId) {
    const id = String(releaseId ?? '').trim();
    if (!id || chosen === 'normal')
        return null;
    if (!RELEASE_ID_PATTERN.test(id))
        return refuse('releaseId', RELEASE_ID_ERROR);
    body.releaseId = id;
    return null;
}
// Returns { ok: true, deadline } (deadline may be absent), or a refusal.
function drainDeadlineFor(chosen, deadlineMinutes, deadlineAt, nowMs) {
    const minutes = String(deadlineMinutes ?? '').trim();
    const at = String(deadlineAt ?? '').trim();
    if (chosen !== 'draining' || (!minutes && !at))
        return { ok: true };
    if (minutes && at)
        return refuse('deadlineMinutes', 'Set the drain deadline as minutes from now or as a date and time, not both.');
    return minutes ? minutesDeadline(minutes, nowMs) : dateDeadline(at, nowMs);
}
export function buildMaintenanceRequest({ mode, message = '', releaseId = '', deadlineAt = '', deadlineMinutes = '' } = {}, nowMs = Date.now()) {
    const chosen = oneOf(mode, MODES, '');
    if (!chosen)
        return refuse('mode', 'Choose normal, draining, or maintenance.');
    const body = { mode: chosen };
    const note = plainText(message, 200).trim();
    if (note && chosen !== 'normal')
        body.message = note;
    const releaseRefusal = applyReleaseId(body, chosen, releaseId);
    if (releaseRefusal)
        return releaseRefusal;
    const deadline = drainDeadlineFor(chosen, deadlineMinutes, deadlineAt, nowMs);
    if (!deadline.ok)
        return deadline;
    if (deadline.deadline !== undefined)
        body.deadline = deadline.deadline;
    return { ok: true, body };
}
// The public "under maintenance" panel. `enabled: true` closes the site (message and release id are
// optional); `enabled: false` lifts the panel. `reopen` goes with enabled:false only and also returns
// the table to normal. The same refusal rules as the server, so a bad id never costs a round trip.
export function buildLockoutRequest({ enabled, reopen = false, message = '', releaseId = '' } = {}) {
    if (typeof enabled !== 'boolean')
        return refuse('enabled', 'Choose whether the maintenance panel is on or off.');
    if (!enabled)
        return { ok: true, body: reopen === true ? { enabled: false, reopen: true } : { enabled: false } };
    const body = { enabled: true };
    const note = plainText(message, 200).trim();
    if (note)
        body.message = note;
    const id = String(releaseId ?? '').trim();
    if (id) {
        if (!RELEASE_ID_PATTERN.test(id))
            return refuse('releaseId', RELEASE_ID_ERROR);
        body.releaseId = id;
    }
    return { ok: true, body };
}
function maintenanceWriteBody({ mode, message = '', releaseId = '', deadline = '' }) {
    const chosen = oneOf(mode, MODES, '');
    if (!chosen)
        return refuse('mode', 'Choose normal, draining, or maintenance.');
    const body = { mode: chosen };
    const note = plainText(message, 200).trim();
    if (note)
        body.message = note;
    const id = String(releaseId ?? '').trim();
    if (id) {
        if (!RELEASE_ID_PATTERN.test(id))
            return refuse('releaseId', RELEASE_ID_ERROR);
        body.releaseId = id;
    }
    const until = isoText(deadline);
    if (until)
        body.deadline = until;
    return { ok: true, body };
}
export function createAdminReleaseWrites(host) {
    // Change the release mode. The caller re-reads status afterwards; nothing here is optimistic.
    async function postMaintenance({ mode, message = '', releaseId = '', deadline = '' }, { fetcher } = {}) {
        const built = maintenanceWriteBody({ mode, message, releaseId, deadline });
        if (!built.ok)
            return { ok: false, status: 400, error: built.error };
        try {
            const { ok, status, payload: reply } = await host.request(host.maintenancePath, { method: 'POST', body: built.body, fetcher });
            const payload = fields(reply);
            return { ok, status, error: ok ? '' : plainText(payload.error, 160) || 'The change was not applied.', maintenance: ok ? normalizeMaintenance(payload.maintenance) : null, audited: payload.audited !== false };
        }
        catch {
            return { ok: false, status: 503, error: 'The server could not be reached. Nothing was changed.' };
        }
    }
    async function postLockout(request, { fetcher } = {}) {
        const built = buildLockoutRequest(request);
        if (!built.ok)
            return { ok: false, status: 400, error: built.error, field: built.field, maintenance: null };
        try {
            const { ok, status, payload: reply } = await host.request(host.lockoutPath, { method: 'POST', body: built.body, fetcher });
            const payload = fields(reply);
            return { ok, status, error: ok ? '' : plainText(payload.error, 160) || 'The change was not applied.', maintenance: ok ? normalizeMaintenance(payload.maintenance) : null, audited: payload.audited !== false };
        }
        catch {
            return { ok: false, status: 503, error: 'The server could not be reached. Nothing was changed.', maintenance: null };
        }
    }
    return { postMaintenance, postLockout };
}
