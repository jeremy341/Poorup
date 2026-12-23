import { render } from '@testing-library/react';
import { scaleBand, scaleLinear } from 'd3-scale';
import { motionValue } from 'motion/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Grid, type GridProps } from './grid';

const chart = vi.hoisted(() => ({ value: {} as Record<string, unknown>, shimmer: false }));

vi.mock('./chart-context', () => ({
  chartCssVars: { grid: 'grid', foregroundMuted: 'muted' },
  useChartStable: () => chart.value,
  useYScale: () => scaleLinear().domain([0, 100]).range([50, 0]),
}));
vi.mock('./use-grid-shimmer', () => ({
  useGridShimmer: () => ({ shimmerEnabled: chart.shimmer, shimmerTransform: motionValue('translate(0 0)') }),
}));

const markup = (props: GridProps) => render(<svg><Grid {...props} /></svg>).container.innerHTML.replace(/(grid-[a-z-]+-)[^-")]*_r_[^-")]*/g, '$1ID');
const xLinear = scaleLinear().domain([0, 10]).range([0, 200]);

describe('Grid markup', () => {
  beforeEach(() => {
    chart.shimmer = false;
    chart.value = { xScale: xLinear, innerWidth: 200, innerHeight: 50, orientation: 'vertical', barScale: null, chartPhase: 'ready' };
  });

  it('draws default rows', () => {
    expect(markup({})).toMatchSnapshot();
  });

  it('draws columns, both fades, highlights and trimmed edges', () => {
    expect(markup({ vertical: true, fadeVertical: true, hideHorizontalEdgeLines: true, hideVerticalEdgeLines: true, highlightRowValues: [0, 50, Number.NaN] })).toMatchSnapshot();
  });

  it('honours custom ticks, strokes and no rows', () => {
    expect(markup({ rowTickValues: [10, 20], fadeHorizontal: false, stroke: 'red', strokeWidth: 2, strokeOpacity: 0.5, strokeDasharray: '1,2' })).toMatchSnapshot();
    expect(markup({ horizontal: false, vertical: true, numTicksColumns: 3, highlightRowValues: [50] })).toMatchSnapshot();
  });

  it('draws the shimmer layer and the loading stroke', () => {
    chart.shimmer = true;
    chart.value = { ...chart.value, chartPhase: 'loading' };
    expect(markup({ shimmer: true, loadingStroke: 'blue' })).toMatchSnapshot();
  });

  it('puts highlights along x on horizontal bar charts', () => {
    chart.value = { ...chart.value, orientation: 'horizontal', barScale: scaleBand(), xScale: null };
    expect(markup({ horizontal: false, vertical: true, highlightRowValues: [25], highlightRowStroke: 'green', highlightRowStrokeDasharray: '2' })).toMatchSnapshot();
  });
});
