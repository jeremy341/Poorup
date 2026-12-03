import dns from 'node:dns/promises';
import http, { type ClientRequest, type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import https from 'node:https';
import net, { type LookupFunction } from 'node:net';
import { isPrivateHost, ProviderConfigError } from './aiProviderModel.js';

type LookupRecord = string | { address?: string; family?: number } | null | undefined;
export type ResolveHost = (
  hostname: string,
  options: { all: true; verbatim: true },
) => Promise<readonly LookupRecord[]>;
export type ProviderDestination = { hostname: string; addresses: string[] };
export type ProviderRequestOptions = {
  method?: string;
  headers?: Headers | OutgoingHttpHeaders | readonly string[];
  signal?: AbortSignal | null;
  redirect?: 'error';
  body?: string | Uint8Array | null;
};
export type ProviderResponse = { ok: boolean; status: number; json(): Promise<unknown> };
export type ProviderRequest = (
  url: string,
  options: ProviderRequestOptions,
  destination: ProviderDestination,
) => Promise<ProviderResponse>;
type Receive = (response: ProviderResponse) => void;
type Reject = (error: unknown) => void;
type Destroy = (error: Error) => void;
type Transport = typeof http | typeof https;
type ResolutionOptions = { resolveHost?: ResolveHost; allowPrivateEndpoints?: boolean };

const MAX_PROVIDER_RESPONSE_BYTES = 1_048_576;

export async function validateProviderResolution(value: string, { resolveHost = dns.lookup, allowPrivateEndpoints = false }: ResolutionOptions = {}): Promise<ProviderDestination> {
  const url = new URL(String(value));
  const hostname = providerHostname(url.hostname);
  if (!allowPrivateEndpoints && isPrivateHost(hostname)) {
    throw new ProviderConfigError('Private or link-local provider endpoints require explicit opt-in.', 'BASE_URL_PRIVATE_HOST');
  }
  if (net.isIP(hostname)) return { hostname, addresses: [hostname] };
  const records = await resolveHost(hostname, { all: true, verbatim: true });
  if (!Array.isArray(records) || records.length === 0) throw new Error('Provider hostname did not resolve.');
  const addresses = records.map(record => providerResolvedAddress(record, allowPrivateEndpoints));
  return { hostname, addresses };
}

export function providerAbortError() {
  const error = new Error('The provider request was aborted.');
  error.name = 'AbortError';
  return error;
}

export function raceProviderResolutionWithAbort<T>(resolution: Promise<T>, signal: AbortSignal | null | undefined) {
  if (!signal) return resolution;
  if (signal.aborted) {
    Promise.resolve(resolution).catch(() => {});
    throw providerAbortError();
  }
  let onAbort!: () => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(providerAbortError());
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
  return Promise.race([resolution, aborted]).finally(() => {
    signal.removeEventListener('abort', onAbort);
  });
}

function providerHostname(hostname: string) {
  return hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
}

function providerResolvedAddress(record: LookupRecord, allowPrivateEndpoints: boolean): string {
  const address = typeof record === 'string' ? record : record?.address;
  const error = resolvedAddressError(address, record, allowPrivateEndpoints);
  if (error) throw error;
  return address!;
}

function resolvedAddressError(address: string | undefined, record: LookupRecord, allowPrivateEndpoints: boolean) {
  const family = net.isIP(address!);
  if (!family) return invalidResolvedAddressError();
  if (declaredAddressFamilyMismatch(record, family)) return invalidResolvedAddressError();
  if (!allowPrivateEndpoints && isPrivateHost(address)) return invalidResolvedAddressError();
  return null;
}

function declaredAddressFamilyMismatch(record: LookupRecord, family: number) {
  const claimed = (record as { family?: number } | null | undefined)?.family;
  return Boolean(claimed) && claimed !== family;
}

function invalidResolvedAddressError() {
  return new ProviderConfigError('Provider hostname resolves to a private or invalid address.', 'BASE_URL_PRIVATE_HOST');
}

function pinnedLookup(addresses: readonly string[]): LookupFunction {
  const results = addresses.map(address => ({ address, family: net.isIP(address) }));
  return (_hostname, options, callback) => {
    const lookupOptions = typeof options === 'function' ? {} : options || {};
    const done = typeof options === 'function' ? options : callback;
    queueMicrotask(() => {
      if (lookupOptions.all) done(null, results);
      else done(null, results[0].address, results[0].family);
    });
  };
}

export function pinnedProviderRequest(input: string, options: ProviderRequestOptions = {}, destination?: ProviderDestination): Promise<ProviderResponse> {
  const url = new URL(String(input));
  const transport = pinnedTransport(url);
  const setupError = pinnedRequestError(transport, options, destination);
  if (setupError) return Promise.reject(setupError);
  const headers = pinnedRequestHeaders(options.headers);

  return new Promise((resolve, reject) => {
    let request: ClientRequest;
    const destroy: Destroy = reason => request.destroy(reason);
    try {
      request = transport!.request(url, {
        method: options.method || 'GET',
        headers,
        signal: options.signal as AbortSignal | undefined,
        lookup: pinnedLookup(destination!.addresses),
        maxHeaderSize: 16 * 1024,
      }, response => consumeProviderResponse(response, resolve, reject, destroy));
    } catch (error) {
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
        try { request.destroy(error); } catch { /* already closed */ }
      };
      if (signal.aborted) rejectAborted();
      else signal.addEventListener('abort', rejectAborted, { once: true });
    }
    if (options.body !== undefined && options.body !== null) request.write(options.body);
    request.end();
  });
}

function pinnedTransport(url: URL) {
  if (url.protocol === 'https:') return https;
  if (url.protocol === 'http:') return http;
  return null;
}

function pinnedRequestError(transport: Transport | null, options: ProviderRequestOptions, destination: ProviderDestination | undefined) {
  if (!transport) return new ProviderConfigError('Provider request destination is invalid.', 'BASE_URL_INVALID');
  if (!destination?.addresses?.length) return new ProviderConfigError('Provider request destination is invalid.', 'BASE_URL_INVALID');
  if (unsupportedRequestBody(options.body)) return new ProviderConfigError('Provider request body is unsupported.', 'REQUEST_BODY_INVALID');
  return null;
}

function unsupportedRequestBody(body: unknown) {
  if (typeof body === 'function') return true;
  if (!body) return false;
  if (typeof body === 'string') return false;
  if (Buffer.isBuffer(body)) return false;
  return !(body instanceof Uint8Array);
}

function pinnedRequestHeaders(headers: ProviderRequestOptions['headers']) {
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  return headers;
}

function consumeProviderResponse(response: IncomingMessage, resolve: Receive, reject: Reject, destroy: Destroy) {
  const declaredSize = Number(response.headers['content-length']);
  if (Number.isFinite(declaredSize) && declaredSize > MAX_PROVIDER_RESPONSE_BYTES) {
    destroy(new Error('Provider response exceeded the size limit.'));
    return;
  }
  const chunks: Buffer[] = [];
  let receivedBytes = 0;
  let ended = false;
  // Destroying the request is not enough once the response has started: reject the promise as well, so a
  // dropped or oversized body can never leave the caller pending.
  const fail = (error: Error) => { destroy(error); reject(error); };
  response.on('data', (chunk: Buffer) => {
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_PROVIDER_RESPONSE_BYTES) {
      fail(new Error('Provider response exceeded the size limit.'));
      return;
    }
    chunks.push(chunk);
  });
  response.on('aborted', () => fail(new Error('Provider response ended prematurely.')));
  response.on('error', fail);
  response.on('close', () => { if (!ended) fail(new Error('Provider response ended prematurely.')); });
  response.on('end', () => { ended = true; finishProviderResponse(response, chunks, resolve, reject); });
}

function finishProviderResponse(response: IncomingMessage, chunks: Buffer[], resolve: Receive, reject: Reject) {
  try {
    const status = Number(response.statusCode);
    const body = [204, 205, 304].includes(status) ? null : Buffer.concat(chunks);
    resolve(new Response(body, { status, headers: response.headers as HeadersInit }));
  } catch (error) {
    reject(error);
  }
}

export async function safePinnedProviderFetch(
  input: string, options: ProviderRequestOptions,
  { resolveHost, allowPrivateEndpoints, requestImpl }: ResolutionOptions & { requestImpl: ProviderRequest },
) {
  const signal = options?.signal;
  if (signal?.aborted) throw providerAbortError();
  const destination = await raceProviderResolutionWithAbort(
    validateProviderResolution(input, { resolveHost, allowPrivateEndpoints }),
    signal
  );
  if (signal?.aborted) throw providerAbortError();
  return requestImpl(input, { ...options, redirect: 'error' }, destination);
}
