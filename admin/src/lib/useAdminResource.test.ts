import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_BACKOFF_MS, nextPollDelayMs, useAdminResource } from './useAdminResource';
import type { ApiFailure } from './types';

const failure = (overrides: Partial<ApiFailure>): ApiFailure => ({ kind: 'network', message: 'x', status: null, retryAfterSeconds: null, ...overrides });

describe('poll pacing', () => {
  it('waits for Retry-After on a rate-limited answer, and never less than the normal interval', () => {
    expect(nextPollDelayMs(failure({ kind: 'rate-limited', status: 429, retryAfterSeconds: 120 }), 15_000, 0)).toEqual({ delayMs: 120_000, backoffMs: 0 });
    expect(nextPollDelayMs(failure({ kind: 'rate-limited', status: 429, retryAfterSeconds: 2 }), 15_000, 0)).toEqual({ delayMs: 15_000, backoffMs: 0 });
  });

  it('doubles the wait on unavailable answers, caps it at five minutes', () => {
    let backoff = 0;
    const delays: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const next = nextPollDelayMs(failure({ kind: 'unavailable', status: 503 }), 30_000, backoff);
      delays.push(next.delayMs);
      backoff = next.backoffMs;
    }
    expect(delays).toEqual([60_000, 120_000, 240_000, MAX_BACKOFF_MS, MAX_BACKOFF_MS, MAX_BACKOFF_MS]);
  });

  it('treats a 5xx as unavailable even when classified otherwise', () => {
    expect(nextPollDelayMs(failure({ kind: 'malformed', status: 502 }), 30_000, 0).delayMs).toBe(60_000);
  });

  it('keeps the normal interval for network and denied answers', () => {
    expect(nextPollDelayMs(failure({ kind: 'network' }), 30_000, 240_000)).toEqual({ delayMs: 30_000, backoffMs: 0 });
    expect(nextPollDelayMs(failure({ kind: 'denied', status: 403 }), 30_000, 0).delayMs).toBe(30_000);
  });
});

describe('useAdminResource polling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not poll again inside a rate-limit window, then resumes after Retry-After', async () => {
    const load = vi.fn(async () => {
      throw failure({ kind: 'rate-limited', status: 429, retryAfterSeconds: 120 });
    });
    renderHook(() => useAdminResource(load, 30_000));
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(90_000);
    expect(load).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('lets an in-flight load finish even when several background polls become due', async () => {
    let complete = () => {};
    const slow = new Promise<string>(resolve => { complete = () => resolve('loaded'); });
    const load = vi.fn((_signal: AbortSignal) => Promise.resolve('next'))
      .mockImplementationOnce(() => slow);
    const { result } = renderHook(() => useAdminResource(load, 30_000));
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    const signal = load.mock.calls[0]?.[0];

    await act(async () => { await vi.advanceTimersByTimeAsync(90_000); });
    expect(load).toHaveBeenCalledTimes(1);
    expect(signal?.aborted).toBe(false);

    await act(async () => { complete(); });
    expect(result.current.result).toEqual({ status: 'success', data: 'loaded' });
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.current.result).toEqual({ status: 'success', data: 'next' });
  });

  it('backs off while the server is unavailable and resets after a success', async () => {
    let healthy = false;
    const load = vi.fn(async () => {
      if (healthy) return { ok: true };
      throw failure({ kind: 'unavailable', status: 503 });
    });
    const { result } = renderHook(() => useAdminResource(load, 30_000));
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);

    // First failure: next poll after 60 s, not the 30 s interval.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load).toHaveBeenCalledTimes(2);

    // Second failure: 120 s.
    await vi.advanceTimersByTimeAsync(90_000);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load).toHaveBeenCalledTimes(3);

    // Recovery returns to the normal cadence.
    healthy = true;
    await vi.advanceTimersByTimeAsync(240_000);
    const calls = load.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load.mock.calls.length).toBe(calls + 1);
    expect(result.current.result.status).toBe('success');
  });
});
