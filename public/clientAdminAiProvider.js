// Generated from client-ts/clientAdminAiProvider.ts. Do not edit directly.
import { state } from './clientState.js';
import { openConfirmModal } from './clientSurfaces.js';
import { mountAdminAiProvider } from './typed-client/desktop/adminProviderController.js';
import { adminRequest as request, sessionHeaders as headers } from './typed-client/desktop/adminProviderRequest.js';
export { providerBadge, mergeProviderHealth } from './typed-client/desktop/adminProviderModel.js';
export function sessionHeaders(json = false) {
    return headers(state.account?.sessionToken, json);
}
export function adminRequest(path, options) {
    return request(path, sessionHeaders, options);
}
export function initAdminAiProvider({ confirm = openConfirmModal } = {}) {
    return mountAdminAiProvider({
        request: adminRequest,
        confirm,
        expose(runtime) { globalThis.__poorupAdminAiProvider = runtime; },
    });
}
