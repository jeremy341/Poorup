import { render } from '@testing-library/react';
import { curveLinear } from 'd3-shape';
import type * as Motion from 'motion/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BarLoadingSkeleton, getSkeletonHeights, LineLoadingSweep, type LineLoadingSweepProps } from './loading-sweep';

const state = vi.hoisted(() => ({ reduced: false, width: 200 }));

vi.mock('./chart-context', () => ({
  chartCssVars: { foreground: 'ink' },
  useChartStable: () => ({ innerWidth: state.width, innerHeight: 80 }),
}));
vi.mock('motion/react', async original => ({
  ...(await original<typeof Motion>()),
  useReducedMotion: () => state.reduced,
}));

const markup = (node: React.ReactNode) => render(<svg>{node}</svg>).container.innerHTML.replace(/((?:line|bar)-sweep-)[a-zA-Z0-9_]+/g, '$1ID');
const sweep = (props: Partial<LineLoadingSweepProps> = {}) => <LineLoadingSweep curve={curveLinear} {...props} />;

describe('loading sweeps', () => {
  beforeEach(() => {
    state.reduced = false;
    state.width = 200;
  });

  it('keeps seeded heights', () => {
    expect(getSkeletonHeights(5, 3)).toMatchSnapshot();
  });

  it('draws the line and area silhouettes in every mode', () => {
    for (const mode of ['loop', 'exit', 'enter'] as const) {
      expect(markup(sweep({ mode }))).toMatchSnapshot();
      expect(markup(sweep({ mode, withArea: true, stroke: 'red', strokeOpacity: 0.2, strokeWidth: 3, pointCount: 4 }))).toMatchSnapshot();
    }
  });

  it('draws still silhouettes and hands off at once with reduced motion', () => {
    state.reduced = true;
    const done = vi.fn();
    expect(markup(sweep({ mode: 'exit', withArea: true, onTransitionComplete: done }))).toMatchSnapshot();
    expect(done).toHaveBeenCalledTimes(1);
    expect(markup(sweep())).toMatchSnapshot();
    expect(markup(<BarLoadingSkeleton innerHeight={80} innerWidth={200} />)).toMatchSnapshot();
  });

  it('draws nothing without room', () => {
    state.width = 0;
    expect(markup(sweep())).toBe('<svg></svg>');
    expect(markup(sweep({ pointCount: 1 }))).toBe('<svg></svg>');
  });

  it('draws swept bars from the bottom and the centre', () => {
    expect(markup(<BarLoadingSkeleton innerHeight={80} innerWidth={200} />)).toMatchSnapshot();
    expect(markup(<BarLoadingSkeleton barCount={5} barFraction={0.5} baseline="center" fill="red" fillOpacity={1} innerHeight={80} innerWidth={200} />)).toMatchSnapshot();
  });
});
