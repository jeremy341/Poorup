import { area, curveBasis, curveLinear, curveMonotoneX, curveNatural, curveStep, line } from 'd3-shape';
import { describe, expect, it } from 'vitest';
import { fastShapePath } from './fast-path';

type Datum = [number, number];
const data: Datum[] = [[0, 10], [1.23456, -0.0004], [2.5, 1000.05], [3.001, -7.1], [4.01, 0.29], [1e10, 5]];
const curves = [curveLinear, curveStep, curveBasis, curveMonotoneX, curveNatural];

describe('fastShapePath', () => {
  it('builds the same string as d3 for lines and areas on every curve', () => {
    for (const curve of curves) {
      const generators = [line<Datum>().curve(curve), area<Datum>().curve(curve)];
      for (const generator of generators) {
        const expected = generator(data);
        expect(fastShapePath(generator, data)).toBe(expected);
        expect(generator.context()).toBeNull();
      }
    }
  });

  it('keeps d3 formatting for values that are not finite, and returns "" for no data', () => {
    const odd: Datum[] = [[Number.NaN, 1], [Number.POSITIVE_INFINITY, -0.001]];
    expect(fastShapePath(line<Datum>(), odd)).toBe('MNaN,1LInfinity,-0.001');
    expect(fastShapePath(line<Datum>(), [])).toBe('');
  });

  it('falls back to d3 when a curve needs a call it does not implement', () => {
    const arcCurve: Parameters<ReturnType<typeof line<Datum>>['curve']>[0] = context => ({
      lineStart() {},
      lineEnd() {},
      point: (x: number, y: number) => context.arc(x, y, 1, 0, 1),
    });
    const generator = line<Datum>().curve(arcCurve);
    expect(fastShapePath(generator, data)).toBe(generator(data));
  });
});
