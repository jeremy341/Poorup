import { providerFields } from './adminProviderModel.js';

type Fetcher = (path: string, init?: RequestInit) => unknown;

export interface AdminRequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  fetcher?: Fetcher;
}

export interface AdminReply {
  ok: boolean;
  status: number;
  payload: unknown;
}

export type AdminRequest = (path: string, options?: AdminRequestOptions) => Promise<AdminReply>;

export function sessionHeaders(token: string | null | undefined, json = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (token) headers['x-poorup-session-token'] = token;
  if (json) headers['content-type'] = 'application/json';
  return headers;
}

// All operator panels keep the original cookie plus optional session-token transport.
export async function adminRequest(
  path: string, readHeaders: (json: boolean) => HeadersInit,
  { method = 'GET', body, signal, fetcher }: AdminRequestOptions = {},
): Promise<AdminReply> {
  const send = fetcher || globalThis.fetch?.bind(globalThis);
  if (typeof send !== 'function') return { ok: false, status: 503, payload: {} };
  const init: RequestInit = { method, headers: readHeaders(body !== undefined), credentials: 'include', cache: 'no-store', signal };
  if (body !== undefined) init.body = JSON.stringify(body);
  const response = await send(path, init);
  const envelope = providerFields(response);
  const payload: unknown = await (typeof envelope.json === 'function' ? (envelope.json() as Promise<unknown>).catch(() => ({})) : response) || {};
  const data = providerFields(payload);
  const status = Number(envelope.status ?? data.status) || 200;
  return { ok: envelope.ok !== false && data.success !== false, status, payload };
}
