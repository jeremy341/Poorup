import { adminRequest } from './clientAdminAiProvider.js';
import { createAdminReleaseWrites } from './typed-client/desktop/adminReleaseRequest.js';
export { MAX_DEADLINE_MINUTES, buildMaintenanceRequest, buildLockoutRequest } from './typed-client/desktop/adminReleaseRequest.js';
import {
  normalizeOpsStatus,
  normalizeOpsRooms, normalizeOpsBots, normalizeOpsAudit,
} from './typed-client/desktop/adminReportModel.js';
import type { AdminReportModels } from '../client-v2/src/desktop/adminReportModel.js';
import type { AdminRequest, AdminRequestOptions } from '../client-v2/src/desktop/adminProviderRequest.js';

export {
  count, plainText, normalizeMaintenance, normalizeOpsStatus, normalizeOpsRooms, normalizeOpsBots, normalizeOpsAudit,
} from './typed-client/desktop/adminReportModel.js';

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

type OpsReadKind = keyof AdminReportModels;
type OpsReadOptions = Pick<AdminRequestOptions, 'signal' | 'fetcher'> & { range?: string };
type OpsReadFailure = { ok: false; status: number; model: null; aborted?: true };
type OpsReadSuccess<K extends OpsReadKind> = { ok: true; status: number; model: AdminReportModels[K] };
type OpsReadResult<K extends OpsReadKind> = OpsReadSuccess<K> | OpsReadFailure;
type ReportNormalizers = { readonly [K in OpsReadKind]: (payload: unknown) => AdminReportModels[K] };

const NORMALIZERS = Object.freeze({ status: normalizeOpsStatus, rooms: normalizeOpsRooms, bots: normalizeOpsBots, audit: normalizeOpsAudit }) as ReportNormalizers;
const request: AdminRequest = adminRequest;
const buildReleaseWrites = createAdminReleaseWrites as typeof import('../client-v2/src/desktop/adminReleaseRequest.js').createAdminReleaseWrites;

function isReadKind(kind: string): kind is OpsReadKind {
  return Object.hasOwn(NORMALIZERS, kind);
}

// Read one ops resource. `model` is null unless the request succeeded.
export function fetchOps<K extends OpsReadKind>(kind: K, options?: OpsReadOptions): Promise<OpsReadResult<K>>;
export function fetchOps(kind: string, options?: OpsReadOptions): Promise<OpsReadResult<OpsReadKind>>;
export async function fetchOps(kind: string, { range = 'day', signal, fetcher }: OpsReadOptions = {}): Promise<OpsReadResult<OpsReadKind>> {
  if (!isReadKind(kind)) return { ok: false, status: 400, model: null };
  const query = kind === 'bots' ? `?range=${encodeURIComponent(range)}` : '';
  try {
    const { ok, status, payload } = await request(`${OPS_ENDPOINTS[kind]}${query}`, { signal, fetcher });
    return ok ? { ok: true, status, model: NORMALIZERS[kind](payload) } : { ok: false, status, model: null };
  } catch (error) {
    if ((error as { name?: unknown } | null | undefined)?.name === 'AbortError') return { ok: false, status: 499, model: null, aborted: true };
    return { ok: false, status: 503, model: null };
  }
}

export const { postMaintenance, postLockout } = buildReleaseWrites({
  request,
  maintenancePath: OPS_ENDPOINTS.maintenance,
  lockoutPath: OPS_ENDPOINTS.lockout,
});
