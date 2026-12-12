// Generated from client-ts/clientAdminOps.ts. Do not edit directly.
import { adminRequest } from './clientAdminAiProvider.js';
import { createAdminReleaseWrites } from './typed-client/desktop/adminReleaseRequest.js';
export { MAX_DEADLINE_MINUTES, buildMaintenanceRequest, buildLockoutRequest } from './typed-client/desktop/adminReleaseRequest.js';
import { normalizeOpsStatus, normalizeOpsRooms, normalizeOpsBots, normalizeOpsAudit, } from './typed-client/desktop/adminReportModel.js';
export { count, plainText, normalizeMaintenance, normalizeOpsStatus, normalizeOpsRooms, normalizeOpsBots, normalizeOpsAudit, } from './typed-client/desktop/adminReportModel.js';
// Client side of the /admin/ops/* endpoints. Every payload is rebuilt field by field from an
// explicit allowlist, so nothing the server did not promise reaches the page. Room ids that are
// not one-way hashes, actors that are not pseudonyms and stray fields are dropped here.
export const OPS_ENDPOINTS = Object.freeze({
    status: '/admin/ops/status',
    rooms: '/admin/ops/rooms',
    bots: '/admin/ops/bots',
    audit: '/admin/ops/audit',
    maintenance: '/admin/ops/maintenance',
    lockout: '/admin/ops/lockout',
});
const NORMALIZERS = Object.freeze({ status: normalizeOpsStatus, rooms: normalizeOpsRooms, bots: normalizeOpsBots, audit: normalizeOpsAudit });
const request = adminRequest;
const buildReleaseWrites = createAdminReleaseWrites;
function isReadKind(kind) {
    return Object.hasOwn(NORMALIZERS, kind);
}
export async function fetchOps(kind, { range = 'day', signal, fetcher } = {}) {
    if (!isReadKind(kind))
        return { ok: false, status: 400, model: null };
    const query = kind === 'bots' ? `?range=${encodeURIComponent(range)}` : '';
    try {
        const { ok, status, payload } = await request(`${OPS_ENDPOINTS[kind]}${query}`, { signal, fetcher });
        return ok ? { ok: true, status, model: NORMALIZERS[kind](payload) } : { ok: false, status, model: null };
    }
    catch (error) {
        if (error?.name === 'AbortError')
            return { ok: false, status: 499, model: null, aborted: true };
        return { ok: false, status: 503, model: null };
    }
}
export const { postMaintenance, postLockout } = buildReleaseWrites({
    request,
    maintenancePath: OPS_ENDPOINTS.maintenance,
    lockoutPath: OPS_ENDPOINTS.lockout,
});
