import { providerFields } from './adminProviderModel.js';
export function sessionHeaders(token, json = false) {
    const headers = {};
    if (token)
        headers['x-poorup-session-token'] = token;
    if (json)
        headers['content-type'] = 'application/json';
    return headers;
}
// All operator panels keep the original cookie plus optional session-token transport.
export async function adminRequest(path, readHeaders, { method = 'GET', body, signal, fetcher } = {}) {
    const send = fetcher || globalThis.fetch?.bind(globalThis);
    if (typeof send !== 'function')
        return { ok: false, status: 503, payload: {} };
    const init = { method, headers: readHeaders(body !== undefined), credentials: 'include', cache: 'no-store', signal };
    if (body !== undefined)
        init.body = JSON.stringify(body);
    const response = await send(path, init);
    const envelope = providerFields(response);
    const payload = await (typeof envelope.json === 'function' ? envelope.json().catch(() => ({})) : response) || {};
    const data = providerFields(payload);
    const status = Number(envelope.status ?? data.status) || 200;
    return { ok: envelope.ok !== false && data.success !== false, status, payload };
}
