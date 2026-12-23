import { render } from '@testing-library/react';
import { scaleBand, scaleLinear } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import { GridColumns, GridRows } from './grid-lines';

const markup = (node: React.ReactNode) => render(<svg>{node}</svg>).container.innerHTML;

describe('grid lines', () => {
  it('passes styles and extra attributes to each line, inside an offset group', () => {
    const scale = scaleLinear().domain([0, 4]).range([40, 0]);
    expect(markup(<GridRows className="rows" left={3} lineStyle={{ opacity: 0.5 }} numTicks={2} opacity={0.7} scale={scale} strokeDasharray="2" top={4} width={90} />)).toMatchSnapshot();
  });

  it('centres columns on bands and lets extra attributes win', () => {
    const scale = scaleBand<string>().domain(['a', 'b', 'c']).range([0, 90]);
    expect(markup(<GridColumns fill="red" height={30} offset={2} scale={scale} shapeRendering="auto" stroke="blue" strokeWidth={2} />)).toMatchSnapshot();
  });
});
