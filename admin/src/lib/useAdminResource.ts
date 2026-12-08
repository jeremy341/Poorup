import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { ApiFailure, LoadResult } from './types';

interface ResourceState<T> {
  result: LoadResult<T>;
  updatedAt: string | null;
  refreshing: boolean;
}

const loading = { result: { status: 'loading' }, updatedAt: null, refreshing: false } as const;
export const MAX_BACKOFF_MS = 5 * 60_000;

// The delay before the next background poll. A rate-limited answer waits for the server's Retry-After.
// An unavailable or 5xx answer doubles the wait (up to five minutes); any success resets it.
export function nextPollDelayMs(failure: ApiFailure, intervalMs: number, previousBackoffMs: number): { delayMs: number; backoffMs: number } {
  if (failure.kind === 'rate-limited') {
    return { delayMs: Math.max(intervalMs, (failure.retryAfterSeconds ?? 0) * 1_000), backoffMs: 0 };
  }
  const unavailable = failure.kind === 'unavailable' || (failure.status !== null && failure.status >= 500);
  if (unavailable) {
    const backoffMs = Math.min(MAX_BACKOFF_MS, (previousBackoffMs || intervalMs) * 2);
    return { delayMs: backoffMs, backoffMs };
  }
  return { delayMs: intervalMs, backoffMs: 0 };
}

type ResourceLoader<T> = (signal: AbortSignal) => Promise<T>;
type LoadState<T> = ResourceState<T> & { loader: ResourceLoader<T> };

function loadFailure(error: unknown): ApiFailure {
  if (error && typeof error === 'object' && 'kind' in error) return error as ApiFailure;
  return { kind: 'malformed', message: 'The response could not be read.', status: null, retryAfterSeconds: null };
}

function failedLoad<T>(previous: LoadState<T>, loader: ResourceLoader<T>, error: ApiFailure): LoadState<T> {
  const retained = previous.loader === loader && error.kind !== 'denied' ? previous : loading;
  return {
    loader,
    result: { status: 'failure', error, data: 'data' in retained.result ? retained.result.data : undefined },
    updatedAt: retained.updatedAt,
    refreshing: false,
  };
}

function useBackgroundPoll(
  intervalMs: number, run: (isRefresh: boolean) => Promise<void>,
  controller: RefObject<AbortController | null>, nextPollAt: RefObject<number>,
): void {
  useEffect(() => {
    if (intervalMs <= 0) return;
    const pollIfDue = (): void => {
      if (controller.current || document.visibilityState !== 'visible') return;
      if (Date.now() >= nextPollAt.current) void run(true);
    };
    document.addEventListener('visibilitychange', pollIfDue);
    const timer = window.setInterval(pollIfDue, intervalMs);
    return () => {
      document.removeEventListener('visibilitychange', pollIfDue);
      window.clearInterval(timer);
    };
  }, [intervalMs, run, controller, nextPollAt]);
}

interface LoadSession<T> {
  load: ResourceLoader<T>;
  intervalMs: number;
  controller: RefObject<AbortController | null>;
  nextPollAt: RefObject<number>;
  backoffMs: RefObject<number>;
  setState: (value: LoadState<T> | ((previous: LoadState<T>) => LoadState<T>)) => void;
}

async function loadResource<T>(isRefresh: boolean, session: LoadSession<T>): Promise<void> {
  const { load, intervalMs, controller, nextPollAt, backoffMs, setState } = session;
  controller.current?.abort();
  const current = new AbortController();
  controller.current = current;
  if (isRefresh) setState(previous => ({ ...(previous.loader === load ? previous : loading), loader: load, refreshing: true }));
  try {
    const data = await load(current.signal);
    if (current.signal.aborted) return;
    backoffMs.current = 0;
    nextPollAt.current = Date.now() + intervalMs;
    setState({ loader: load, result: { status: 'success', data }, updatedAt: new Date().toISOString(), refreshing: false });
  } catch (error) {
    if (current.signal.aborted) return;
    const failure = loadFailure(error);
    if (failure.kind === 'cancelled') return;
    const pacing = nextPollDelayMs(failure, intervalMs, backoffMs.current);
    backoffMs.current = pacing.backoffMs;
    nextPollAt.current = Date.now() + pacing.delayMs;
    setState(previous => failedLoad(previous, load, failure));
  } finally {
    if (controller.current === current) controller.current = null;
  }
}

function useInitialLoad(run: (isRefresh: boolean) => Promise<void>, controller: RefObject<AbortController | null>): void {
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void run(false); });
    return () => {
      active = false;
      controller.current?.abort();
      controller.current = null;
    };
  }, [run, controller]);
}

// One loader per mounted view. Polling only runs while the tab is visible, and a refresh aborts the
// previous in-flight request so a slow answer can never overwrite a newer one. Background polls
// wait for the active load instead of repeatedly cancelling a slow request. Callers pass a stable
// loader (a module-level function or useCallback) so changing a filter starts a fresh load.
export function useAdminResource<T>(load: ResourceLoader<T>, intervalMs = 30_000): ResourceState<T> & {
  refresh: () => void;
} {
  const controller = useRef<AbortController | null>(null);
  const nextPollAt = useRef(0);
  const backoffMs = useRef(0);
  const [state, setState] = useState<LoadState<T>>({ ...loading, loader: load });

  const run = useCallback((isRefresh: boolean) => loadResource(isRefresh, {
    load, intervalMs, controller, nextPollAt, backoffMs, setState,
  }), [intervalMs, load]);

  useInitialLoad(run, controller);

  useBackgroundPoll(intervalMs, run, controller, nextPollAt);

  const refresh = useCallback(() => { void run(true); }, [run]);
  return { ...(state.loader === load ? state : loading), refresh };
}

export function dataFrom<T>(result: LoadResult<T>): T | undefined {
  return result.data;
}
