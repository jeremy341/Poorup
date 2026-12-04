import { state } from './clientState.js';
import { openConfirmModal } from './clientSurfaces.js';
import { mountAdminAiProvider } from './typed-client/desktop/adminProviderController.js';
import { adminRequest as request, sessionHeaders as headers } from './typed-client/desktop/adminProviderRequest.js';
import type { AdminReply, AdminRequestOptions } from '../client-v2/src/desktop/adminProviderRequest.js';

export { providerBadge, mergeProviderHealth } from './typed-client/desktop/adminProviderModel.js';

// Browser imports use the emitted modules; the canonical source owns their signatures.
type ProviderRequests = typeof import('../client-v2/src/desktop/adminProviderRequest.js');
type ProviderMount = typeof import('../client-v2/src/desktop/adminProviderController.js').mountAdminAiProvider;
type ProviderHost = Parameters<ProviderMount>[0];
type ProviderRuntime = Parameters<ProviderHost['expose']>[0];
type SessionState = Pick<typeof import('../client-entry/clientState.js').state, 'account'>;

declare global {
  var __poorupAdminAiProvider: ProviderRuntime | undefined;
}

export function sessionHeaders(json = false): ReturnType<ProviderRequests['sessionHeaders']> {
  return (headers as unknown as ProviderRequests['sessionHeaders'])((state as SessionState).account?.sessionToken, json);
}

export function adminRequest(path: string, options?: AdminRequestOptions): Promise<AdminReply> {
  return (request as ProviderRequests['adminRequest'])(path, sessionHeaders, options);
}

export function initAdminAiProvider({ confirm = openConfirmModal }: { confirm?: ProviderHost['confirm'] } = {}) {
  return (mountAdminAiProvider as ProviderMount)({
    request: adminRequest,
    confirm,
    expose(runtime) { globalThis.__poorupAdminAiProvider = runtime; },
  });
}
