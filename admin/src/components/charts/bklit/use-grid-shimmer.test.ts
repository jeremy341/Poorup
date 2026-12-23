import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGridShimmer, type UseGridShimmerOptions } from './use-grid-shimmer';
import { LINE_LOADING_LOOP_PAUSE_MS } from './line-loading-timing';

interface SweepOptions {
  duration: number;
  repeat?: number;
  onComplete?: () => void;
}

const runs = vi.hoisted(() => [] as { options: SweepOptions; stop: ReturnType<typeof vi.fn> }[]);
vi.mock('motion/react', async (original) => ({
  ...(await original<object>()),
  useReducedMotion: () => false,
  animate: (_value: unknown, _to: number, options: SweepOptions) => {
    const run = { options, stop: vi.fn() };
    runs.push(run);
    return run;
  },
}));

beforeEach(() => {
  runs.length = 0;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const base: UseGridShimmerOptions = {
  innerWidth: 100,
  shimmer: true,
  shimmerLength: 20,
  shimmerSpeed: 1,
  shimmerSync: true,
  active: true,
};
const setup = (props: Partial<UseGridShimmerOptions> = {}) =>
  renderHook(() => useGridShimmer({ ...base, ...props }));

describe('useGridShimmer', () => {
  it('does nothing when disabled', () => {
    expect(setup({ active: false }).result.current.shimmerEnabled).toBe(false);
    setup({ innerWidth: 0 });
    expect(runs).toHaveLength(0);
  });

  it('loops synced sweeps with a pause, until unmounted', () => {
    const hook = setup();
    runs[0]!.options.onComplete!();
    vi.advanceTimersByTime(LINE_LOADING_LOOP_PAUSE_MS);
    expect(runs).toHaveLength(2);
    runs[1]!.options.onComplete!();
    hook.unmount();
    vi.advanceTimersByTime(LINE_LOADING_LOOP_PAUSE_MS * 2);
    expect(runs).toHaveLength(2);
    expect(runs[1]!.stop).toHaveBeenCalled();
  });

  it('runs one half-length sweep for the one-shot handoff', () => {
    setup();
    const hook = setup({ oneShot: true });
    expect(runs[1]!.options.duration).toBe(runs[0]!.options.duration / 2);
    expect(runs[1]!.options.onComplete).toBeUndefined();
    hook.unmount();
    expect(runs[1]!.stop).toHaveBeenCalled();
  });

  it('repeats forever when not synced', () => {
    const hook = setup({ shimmerSync: false, oneShot: true });
    expect(runs[0]!.options.repeat).toBe(Number.POSITIVE_INFINITY);
    hook.unmount();
    expect(runs[0]!.stop).toHaveBeenCalled();
  });
});
