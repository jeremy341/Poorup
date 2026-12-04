// Both operator routers share the typed authorization and write guard.
import { isAdminAccount } from './analyticsApi.js';
import { createAdminGuard as createTypedAdminGuard } from './typed/adminOpsGuard.js';
export { ADMIN_WRITE_WINDOW_MS, ADMIN_WRITE_LIMIT, sameOrigin, jsonBodyErrorHandler } from './typed/adminOpsGuard.js';

export function createAdminGuard(options) {
  return createTypedAdminGuard({ ...options, isAdminAccount });
}
