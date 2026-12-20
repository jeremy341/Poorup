import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, request } from './api';

function response(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as Response;
}

afterEach(() => vi.unstubAllGlobals());

describe('same-origin API client', () => {
  it('retains independent release outcomes on a server refusal', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(409, {
      success: false, error: 'Finish maintenance first.',
      outcomes: { effective: false, persisted: null, auditRecorded: true },
    })));
    await expect(api.changeRelease({ mode: 'draining' })).resolves.toEqual({
      success: false, effective: false, persisted: null, audited: true, error: 'Finish maintenance first.',
    });
  });
  it('parses a successful payload', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(200, { success: true, value: 7 })));
    await expect(request<{ value: number }>('/x')).resolves.toEqual({ success: true, value: 7 });
  });

  it('requests retained analytics snapshots for the Desk', async () => {
    const fetch = vi.fn(async () => response(200, { success: true, overview: {}, dataQuality: { stale: true } }));
    vi.stubGlobal('fetch', fetch);
    await expect(api.balance('match-health', 'day')).resolves.toMatchObject({ dataQuality: { stale: true } });
    expect(fetch).toHaveBeenCalledWith(
      '/admin/analytics/balance?tab=match-health&range=day&includeStale=true', expect.anything(),
    );
  });

  it('classifies unauthorized and forbidden answers as denied', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(401, { success: false, error: 'Account session required.' })));
    await expect(request('/x')).rejects.toMatchObject({ kind: 'denied', status: 401 });
    vi.stubGlobal('fetch', vi.fn(async () => response(403, { success: false, error: 'Forbidden.' })));
    await expect(request('/x')).rejects.toMatchObject({ kind: 'denied', status: 403 });
  });

  it('classifies rate limiting and carries Retry-After', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(429, { success: false, error: 'Too many changes.' }, { 'Retry-After': '12' })));
    await expect(request('/x')).rejects.toMatchObject({ kind: 'rate-limited', status: 429, retryAfterSeconds: 12 });
  });

  it('classifies unavailable, network and malformed answers independently', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(503, { success: false, error: 'Rollup unavailable.' })));
    await expect(request('/x')).rejects.toMatchObject({ kind: 'unavailable', status: 503 });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(request('/x')).rejects.toMatchObject({ kind: 'network', status: null });
    vi.stubGlobal('fetch', vi.fn(async () => response(200, 'not json')));
    await expect(request('/x')).rejects.toMatchObject({ kind: 'malformed', status: 200 });
  });

  it('classifies a refused write (400, 409, 422 and other 4xx) as refused, with the server message', async () => {
    for (const status of [400, 409, 418, 422]) {
      vi.stubGlobal('fetch', vi.fn(async () => response(status, { success: false, error: 'Finish maintenance first.' })));
      await expect(request('/x')).rejects.toMatchObject({ kind: 'refused', status, message: 'Finish maintenance first.' });
    }
  });

  it('keeps a 2xx answer with an unreadable body as malformed, not refused', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(200, 'not json')));
    await expect(request('/x')).rejects.toMatchObject({ kind: 'malformed', status: 200 });
  });

  it('exposes the parsed body of a failed answer so a failed test result can be shown', async () => {
    const body = { success: false, error: 'Provider test failed.', test: { ok: false, reason: 'HTTP 401' } };
    vi.stubGlobal('fetch', vi.fn(async () => response(502, body)));
    const failure = await request('/x').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).payload).toEqual(body);
  });

  it('treats a false success body as a failure even on HTTP 200', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(200, { success: false, error: 'Refused.' })));
    await expect(request('/x')).rejects.toMatchObject({ message: 'Refused.' });
  });

  it('reports an external abort as cancelled and a timeout as a network failure', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })));
    const pending = request('/x', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: 'cancelled' });

    await expect(request('/x', { timeoutMs: 5 })).rejects.toMatchObject({ kind: 'network', message: 'The request timed out.' });
  });

  it('reports a refused release write as not applied, even when the server did not measure it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(422, { success: false, error: 'Lockout needs a release ID.' })));
    await expect(api.changeRelease({ enabled: true })).resolves.toEqual({
      success: false, effective: false, persisted: null, audited: null, error: 'Lockout needs a release ID.',
    });
  });

  it('keeps an unavailable release write unconfirmed rather than refused', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(503, { success: false, error: 'Store offline.' })));
    await expect(api.changeRelease({ enabled: true })).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('refuses an answer whose required fields are missing instead of handing it to a page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(200, { success: true, health: { state: 'healthy' } })));
    await expect(api.status()).rejects.toMatchObject({ kind: 'malformed', status: 200 });
    vi.stubGlobal('fetch', vi.fn(async () => response(200, { success: true, entries: 'nope' })));
    await expect(api.audit(10)).rejects.toMatchObject({ kind: 'malformed' });
    vi.stubGlobal('fetch', vi.fn(async () => response(200, { success: true, totals: {}, rooms: [] })));
    await expect(api.rooms()).resolves.toMatchObject({ rooms: [] });
  });

  it('keeps the failure shape stable for callers', () => {
    const failure = new ApiError({ kind: 'denied', message: 'No.', status: 401, retryAfterSeconds: null }).toFailure();
    expect(failure).toEqual({ kind: 'denied', message: 'No.', status: 401, retryAfterSeconds: null });
  });
});
