import { renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ChartProvider, type ChartContextValue, useChartHover, useChartStable } from './chart-context';

describe('ChartProvider', () => {
  it('splits stable and hover slices and keeps the stable one across hover changes', () => {
    let value = { data: [], width: 10, nearestPointHover: true, tooltipData: null, extra: 1 } as unknown as ChartContextValue;
    const wrapper = ({ children }: { children: ReactNode }) => createElement(ChartProvider, { value, children });
    const hook = renderHook(() => ({ stable: useChartStable(), hover: useChartHover() }), { wrapper });
    const first = hook.result.current;
    expect(first.stable).toMatchObject({ data: value.data, width: 10, nearestPointHover: true });
    expect(Object.keys(first.stable)).toHaveLength(45);
    expect(first.stable).not.toHaveProperty('tooltipData');
    expect(first.stable).not.toHaveProperty('extra');

    value = { ...value, tooltipData: { index: 1 } as ChartContextValue['tooltipData'] };
    hook.rerender();
    expect(hook.result.current.stable).toBe(first.stable);
    expect(hook.result.current.hover.tooltipData).toEqual({ index: 1 });

    value = { ...value, width: 20 };
    hook.rerender();
    expect(hook.result.current.stable).not.toBe(first.stable);
    expect(hook.result.current.stable.width).toBe(20);
  });
});
