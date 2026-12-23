import { act, renderHook } from '@testing-library/react';
import { scaleLinear, scaleTime } from 'd3-scale';
import type { MouseEvent, TouchEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChartInteraction } from './use-chart-interaction';

interface ClientPoint {
  clientX?: number;
}

vi.mock('./local-point', () => ({
  localPoint: (first: ClientPoint, second?: ClientPoint) => {
    const source = second ?? first;
    return source.clientX === undefined ? null : { x: source.clientX, y: 0 };
  },
}));

const day = (n: number) => new Date(Date.UTC(2026, 0, n));
const data = [1, 2, 3, 4, 5].map((n) => ({ date: day(n), a: n * 10, a_top: n * 20, lo: n, hi: n * 2 }));
const xScale = scaleTime().domain([day(1), day(5)]).range([0, 400]);
const yScale = scaleLinear().domain([0, 100]).range([100, 0]);
const right = scaleLinear().domain([0, 10]).range([100, 0]);
const bisectDate = (rows: Record<string, unknown>[], date: Date, lo: number) => {
  let index = lo;
  while (index < rows.length && (rows[index]!.date as Date) < date) index++;
  return index;
};
const base = {
  xScale,
  yScale,
  yScales: { left: yScale, right },
  data,
  lines: [{ dataKey: 'a', plotKey: 'a_top', stroke: 'red', strokeWidth: 1 }],
  bands: [
    { yAxisId: 'right', upperKey: 'hi', lowerKey: 'lo', color: 'x', label: 'x', showInTooltip: true },
    { yAxisId: 'right', upperKey: 'a_top', lowerKey: 'a', color: 'x', label: 'x', showInTooltip: false },
  ],
  margin: { top: 0, right: 0, bottom: 0, left: 10 },
  xAccessor: (d: Record<string, unknown>) => d.date as Date,
  bisectDate,
  canInteract: true,
};

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames[id - 1] = () => undefined;
  });
});
afterEach(() => vi.unstubAllGlobals());

const flush = () => act(() => frames.splice(0).forEach((cb) => cb(0)));

function setup(overrides: Partial<typeof base> = {}) {
  const hook = renderHook((props) => useChartInteraction(props), { initialProps: { ...base, ...overrides } });
  const snapshot = () => hook.result.current.hoverStore.getSnapshot();
  const on = () => hook.result.current.interactionHandlers;
  return { hook, snapshot, on };
}

const mouse = (x: number) =>
  ({ clientX: x + 10, preventDefault: vi.fn() }) as unknown as MouseEvent<SVGGElement>;
const touch = (...xs: (number | undefined)[]) =>
  ({
    touches: xs.map((x) => ({ clientX: x === undefined ? undefined : x + 10 })),
    currentTarget: { ownerSVGElement: {} },
    preventDefault: vi.fn(),
  }) as unknown as TouchEvent<SVGGElement>;

describe('useChartInteraction', () => {
  it('hovers the nearest row, with line and band positions', () => {
    const { snapshot, on } = setup();
    act(() => on().onMouseMove!(mouse(160)));
    flush();
    expect(snapshot().tooltipData).toEqual({
      point: data[2],
      index: 2,
      x: 200,
      yPositions: { hi: 40, lo: 70, a: 40 },
    });
    act(() => on().onMouseMove!(mouse(140)));
    flush();
    expect(snapshot().tooltipData?.index).toBe(1);
    act(() => on().onMouseLeave!());
    expect(snapshot().tooltipData).toBeNull();
  });

  it('turns a drag into a selection and drops it on mouse up', () => {
    const { snapshot, on } = setup();
    const down = mouse(300);
    act(() => on().onMouseDown!(down));
    expect(down.preventDefault).toHaveBeenCalled();
    act(() => on().onMouseMove!(mouse(90)));
    expect(snapshot().selection).toEqual({ startX: 90, endX: 300, startIndex: 1, endIndex: 3, active: true });
    act(() => on().onMouseUp!());
    expect(snapshot().selection).toBeNull();
    act(() => on().onMouseMove!(mouse(0)));
    flush();
    expect(snapshot().tooltipData?.index).toBe(0);
    expect(snapshot().selection).toBeNull();
  });

  it('ends a drag on mouse leave', () => {
    const { snapshot, on } = setup();
    act(() => on().onMouseDown!(mouse(100)));
    act(() => on().onMouseLeave!());
    act(() => on().onMouseMove!(mouse(200)));
    expect(snapshot().selection).toBeNull();
  });

  it('handles one touch as hover and two as a selection', () => {
    const { snapshot, on } = setup();
    const one = touch(100);
    act(() => on().onTouchStart!(one));
    flush();
    expect(one.preventDefault).toHaveBeenCalled();
    expect(snapshot().tooltipData?.index).toBe(1);
    act(() => on().onTouchStart!(touch(390, 10)));
    expect(snapshot().tooltipData).toBeNull();
    expect(snapshot().selection).toEqual({ startX: 10, endX: 390, startIndex: 0, endIndex: 4, active: true });
    act(() => on().onTouchMove!(touch(200, 300)));
    expect(snapshot().selection).toMatchObject({ startX: 200, endX: 300, startIndex: 2, endIndex: 3 });
    act(() => on().onTouchMove!(touch(200, undefined)));
    expect(snapshot().selection).toMatchObject({ startX: 200, endX: 300 });
    act(() => on().onTouchMove!(touch(300)));
    flush();
    expect(snapshot().tooltipData?.index).toBe(3);
    act(() => on().onTouchEnd!());
    expect(snapshot().tooltipData).toBeNull();
    expect(snapshot().selection).toBeNull();
  });

  it('ignores three fingers and leaves the browser default alone', () => {
    const { snapshot, on } = setup();
    const three = touch(1, 2, 3);
    act(() => {
      on().onTouchStart!(three);
      on().onTouchMove!(three);
    });
    expect(three.preventDefault).not.toHaveBeenCalled();
    expect(snapshot().selection).toBeNull();
  });

  it('re-anchors under a still cursor when data or a series moves', () => {
    const { hook, snapshot, on } = setup();
    act(() => on().onMouseMove!(mouse(200)));
    flush();
    const next = data.map((row) => ({ ...row, a_top: row.a_top / 2 }));
    hook.rerender({ ...base, data: next });
    flush();
    expect(snapshot().tooltipData?.yPositions.a).toBe(70);
    act(() => {
      snapshot();
      hook.result.current.hoverStore.seriesY!.set('a', (index, x) => index + x);
      hook.result.current.hoverStore.seriesY!.invalidate();
    });
    flush();
    expect(snapshot().tooltipData?.yPositions.a).toBe(202);
    hook.rerender({ ...base, data: [] });
    expect(snapshot().tooltipData).toBeNull();
  });

  it('exposes no handlers when interaction is off', () => {
    const { hook, on } = setup({ canInteract: false });
    expect(on()).toEqual({});
    expect(hook.result.current.interactionStyle).toEqual({ cursor: 'default', touchAction: 'none' });
  });
});
