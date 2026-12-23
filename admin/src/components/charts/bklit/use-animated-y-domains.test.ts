import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnimatedYDomains, type UseAnimatedYDomainsOptions } from './use-animated-y-domains';

interface TweenOptions {
  duration: number;
  onUpdate: (progress: number) => void;
  onComplete: () => void;
}

const motion = vi.hoisted(() => ({
  reduced: false,
  runs: [] as { options: TweenOptions; stop: ReturnType<typeof vi.fn> }[],
}));
vi.mock('motion/react', () => ({
  useReducedMotion: () => motion.reduced,
  animate: (_from: number, _to: number, options: TweenOptions) => {
    const run = { options, stop: vi.fn() };
    motion.runs.push(run);
    return run;
  },
}));

beforeEach(() => {
  motion.reduced = false;
  motion.runs.length = 0;
});

const skeleton = { left: [0, 100] as [number, number] };
const target = { left: [0, 200] as [number, number] };
const onSettled = vi.fn();
const base: UseAnimatedYDomainsOptions = {
  enabled: true,
  durationMs: 500,
  chartPhase: 'loading',
  skeletonByAxis: skeleton,
  targetByAxis: target,
  onSettled,
};

function setup(props: Partial<UseAnimatedYDomainsOptions> = {}) {
  onSettled.mockClear();
  return renderHook((next) => useAnimatedYDomains(next), { initialProps: { ...base, ...props } });
}

describe('useAnimatedYDomains', () => {
  it('snaps outside tween phases', () => {
    const hook = setup();
    expect(hook.result.current).toEqual(skeleton);
    hook.rerender({ ...base, chartPhase: 'exiting' });
    expect(hook.result.current).toEqual(skeleton);
    hook.rerender({ ...base, chartPhase: 'exitingReady' });
    expect(hook.result.current).toEqual(target);
    hook.rerender({ ...base, chartPhase: 'ready' });
    expect(hook.result.current).toEqual(target);
    expect(motion.runs).toHaveLength(0);
  });

  it('tweens in a grid tween phase, settles, and stops on phase change', () => {
    const hook = setup();
    hook.rerender({ ...base, chartPhase: 'gridTweenReady' });
    expect(motion.runs).toHaveLength(1);
    expect(motion.runs[0]!.options.duration).toBe(0.5);
    expect(hook.result.current).toEqual(skeleton);
    act(() => motion.runs[0]!.options.onUpdate(0.5));
    expect(hook.result.current).toEqual({ left: [0, 150] });
    act(() => motion.runs[0]!.options.onComplete());
    expect(hook.result.current).toEqual(target);
    expect(onSettled).toHaveBeenCalledTimes(1);
    hook.rerender({ ...base, chartPhase: 'revealing' });
    expect(motion.runs[0]!.stop).toHaveBeenCalled();
  });

  it('settles at once with reduced motion, when disabled, or with nothing to move', () => {
    for (const props of [{ enabled: false }, {}, { targetByAxis: skeleton }]) {
      motion.reduced = Object.keys(props).length === 0;
      const hook = setup(props);
      hook.rerender({ ...base, ...props, chartPhase: 'gridTweenReady' });
      expect(hook.result.current).toEqual(props.targetByAxis ?? target);
      expect(onSettled).toHaveBeenCalledTimes(1);
      expect(motion.runs).toHaveLength(0);
      hook.unmount();
    }
  });

  it('snaps ready-phase target changes unless asked to tween', () => {
    const hook = setup({ chartPhase: 'ready' });
    const wide = { left: [0, 400] as [number, number] };
    hook.rerender({ ...base, chartPhase: 'ready', targetByAxis: wide });
    expect(hook.result.current).toEqual(wide);
    expect(motion.runs).toHaveLength(0);
  });

  it('tweens ready-phase target changes when asked, stopping the previous run', () => {
    const props = { ...base, chartPhase: 'ready' as const, tweenOnTargetChange: true };
    const hook = setup(props);
    const wide = { left: [0, 400] as [number, number] };
    hook.rerender({ ...props, targetByAxis: wide });
    expect(hook.result.current).toEqual(target);
    act(() => motion.runs[0]!.options.onUpdate(0.5));
    expect(hook.result.current).toEqual({ left: [0, 300] });
    hook.rerender({ ...props, targetByAxis: { left: [0, 400] } });
    expect(motion.runs).toHaveLength(1);
    hook.rerender({ ...props, targetByAxis: target });
    expect(motion.runs[0]!.stop).toHaveBeenCalled();
    act(() => motion.runs[1]!.options.onComplete());
    expect(hook.result.current).toEqual(target);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });
});
