import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { isPrivateHost, ProviderConfigError } from './aiProviderModel.js';
const MAX_PROVIDER_RESPONSE_BYTES = 1_048_576;
export async function validateProviderResolution(value, { resolveHost = dns.lookup, allowPrivateEndpoints = false } = {}) {
    const url = new URL(String(value));
    const hostname = providerHostname(url.hostname);
    if (!allowPrivateEndpoints && isPrivateHost(hostname)) {
        throw new ProviderConfigError('Private or link-local provider endpoints require explicit opt-in.', 'BASE_URL_PRIVATE_HOST');
    }
    if (net.isIP(hostname))
        return { hostname, addresses: [hostname] };
    const records = await resolveHost(hostname, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0)
        throw new Error('Provider hostname did not resolve.');
    const addresses = records.map(record => providerResolvedAddress(record, allowPrivateEndpoints));
    return { hostname, addresses };
}
export function providerAbortError() {
    const error = new Error('The provider request was aborted.');
    error.name = 'AbortError';
    return error;
}
export function raceProviderResolutionWithAbort(resolution, signal) {
    if (!signal)
        return resolution;
    if (signal.aborted) {
        Promise.resolve(resolution).catch(() => { });
        throw providerAbortError();
    }
    let onAbort;
    const aborted = new Promise((_resolve, reject) => {
        onAbort = () => reject(providerAbortError());
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted)
            onAbort();
    });
    return Promise.race([resolution, aborted]).finally(() => {
        signal.removeEventListener('abort', onAbort);
    });
}
function providerHostname(hostname) {
    return hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
}
function providerResolvedAddress(record, allowPrivateEndpoints) {
    const address = typeof record === 'string' ? record : record?.address;
    const error = resolvedAddressError(address, record, allowPrivateEndpoints);
    if (error)
        throw error;
    return address;
}
function resolvedAddressError(address, record, allowPrivateEndpoints) {
    const family = net.isIP(address);
    if (!family)
        return invalidResolvedAddressError();
    if (declaredAddressFamilyMismatch(record, family))
        return invalidResolvedAddressError();
    if (!allowPrivateEndpoints && isPrivateHost(address))
        return invalidResolvedAddressError();
    return null;
}
function declaredAddressFamilyMismatch(record, family) {
    const claimed = record?.family;
    return Boolean(claimed) && claimed !== family;
}
function invalidResolvedAddressError() {
    return new ProviderConfigError('Provider hostname resolves to a private or invalid address.', 'BASE_URL_PRIVATE_HOST');
}
function pinnedLookup(addresses) {
    const results = addresses.map(address => ({ address, family: net.isIP(address) }));
    return (_hostname, options, callback) => {
        const lookupOptions = typeof options === 'function' ? {} : options || {};
        const done = typeof options === 'function' ? options : callback;
        queueMicrotask(() => {
            if (lookupOptions.all)
                done(null, results);
            else
                done(null, results[0].address, results[0].family);
        });
    };
}
export function pinnedProviderRequest(input, options = {}, destination) {
    const url = new URL(String(input));
    const transport = pinnedTransport(url);
    const setupError = pinnedRequestError(transport, options, destination);
    if (setupError)
        return Promise.reject(setupError);
    const headers = pinnedRequestHeaders(options.headers);
    return new Promise((resolve, reject) => {
        let request;
        const destroy = reason => request.destroy(reason);
        try {
            request = transport.request(url, {
                method: options.method || 'GET',
                headers,
                signal: options.signal,
                lookup: pinnedLookup(destination.addresses),
                maxHeaderSize: 16 * 1024,
            }, response => consumeProviderResponse(response, resolve, reject, destroy));
        }
        catch (error) {
            reject(error);
            return;
        }
        request.on('error', reject);
        // The request's own abort handling stops reporting once the response has started, so the promise
        // would stay pending on a body that never ends. Settle it from the signal as well.
        const signal = options.signal;
        if (signal) {
            const rejectAborted = () => {
                const error = signal.reason instanceof Error ? signal.reason : Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
                reject(error);
                try {
                    request.destroy(error);
                }
                catch { /* already closed */ }
            };
            if (signal.aborted)
                rejectAborted();
            else
                signal.addEventListener('abort', rejectAborted, { once: true });
        }
        if (options.body !== undefined && options.body !== null)
            request.write(options.body);
        request.end();
    });
}
function pinnedTransport(url) {
    if (url.protocol === 'https:')
        return https;
    if (url.protocol === 'http:')
        return http;
    return null;
}
function pinnedRequestError(transport, options, destination) {
    if (!transport)
        return new ProviderConfigError('Provider request destination is invalid.', 'BASE_URL_INVALID');
    if (!destination?.addresses?.length)
        return new ProviderConfigError('Provider request destination is invalid.', 'BASE_URL_INVALID');
    if (unsupportedRequestBody(options.body))
        return new ProviderConfigError('Provider request body is unsupported.', 'REQUEST_BODY_INVALID');
    return null;
}
function unsupportedRequestBody(body) {
    if (typeof body === 'function')
        return true;
    if (!body)
        return false;
    if (typeof body === 'string')
        return false;
    if (Buffer.isBuffer(body))
        return false;
    return !(body instanceof Uint8Array);
}
function pinnedRequestHeaders(headers) {
    if (headers instanceof Headers)
        return Object.fromEntries(headers.entries());
    return headers;
}
function consumeProviderResponse(response, resolve, reject, destroy) {
    const declaredSize = Number(response.headers['content-length']);
    if (Number.isFinite(declaredSize) && declaredSize > MAX_PROVIDER_RESPONSE_BYTES) {
        destroy(new Error('Provider response exceeded the size limit.'));
        return;
    }
    const chunks = [];
    let receivedBytes = 0;
    let ended = false;
    // Destroying the request is not enough once the response has started: reject the promise as well, so a
    // dropped or oversized body can never leave the caller pending.
    const fail = (error) => { destroy(error); reject(error); };
    response.on('data', (chunk) => {
        receivedBytes += chunk.length;
        if (receivedBytes > MAX_PROVIDER_RESPONSE_BYTES) {
            fail(new Error('Provider response exceeded the size limit.'));
            return;
        }
        chunks.push(chunk);
    });
    response.on('aborted', () => fail(new Error('Provider response ended prematurely.')));
    response.on('error', fail);
    response.on('close', () => { if (!ended)
        fail(new Error('Provider response ended prematurely.')); });
    response.on('end', () => { ended = true; finishProviderResponse(response, chunks, resolve, reject); });
}
function finishProviderResponse(response, chunks, resolve, reject) {
    try {
        const status = Number(response.statusCode);
        const body = [204, 205, 304].includes(status) ? null : Buffer.concat(chunks);
        resolve(new Response(body, { status, headers: response.headers }));
    }
    catch (error) {
        reject(error);
    }
}
export async function safePinnedProviderFetch(input, options, { resolveHost, allowPrivateEndpoints, requestImpl }) {
    const signal = options?.signal;
    if (signal?.aborted)
        throw providerAbortError();
    const destination = await raceProviderResolutionWithAbort(validateProviderResolution(input, { resolveHost, allowPrivateEndpoints }), signal);
    if (signal?.aborted)
        throw providerAbortError();
    return requestImpl(input, { ...options, redirect: 'error' }, destination);
}
