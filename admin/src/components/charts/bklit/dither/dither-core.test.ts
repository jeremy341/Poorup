import { describe, expect, it } from 'vitest';
import {
  arcProgress, areaDitherPath, barDitherPath, bayerMatrix, cellPath, d3Angle, ditherFieldPath,
  ditherThreshold, rampDensity, resolveDither, shapeDensity,
} from './dither-core';

describe('dither maths', () => {
  it('builds the Bayer matrix and wraps thresholds', () => {
    expect(bayerMatrix(2)).toEqual([[0.125, 0.625], [0.875, 0.375]]);
    expect(bayerMatrix(8)).toMatchSnapshot();
    expect([ditherThreshold({ col: 0, row: 0 }), ditherThreshold({ col: -1, row: -1 }), ditherThreshold({ col: 9, row: 3 }), ditherThreshold({ col: 5, row: 6 }, 4)]).toMatchSnapshot();
  });

  it('clamps and shapes density', () => {
    expect([shapeDensity(-1), shapeDensity(0.5), shapeDensity(0.5, 2), shapeDensity(3, 2)]).toEqual([0, 0.5, 0.25, 1]);
    expect([rampDensity(0.5, { from: 0, to: 1 }), rampDensity(2, { from: 1, to: 0.5 }), rampDensity(0.5, { from: 0, to: 1, gamma: 2 })]).toEqual([0.5, 0.5, 0.25]);
  });

  it('writes cells and measures arcs', () => {
    expect([cellPath({ x: 1, y: 2, size: 3 }), cellPath({ x: 1, y: 2, size: 3, height: 4 })]).toEqual(['M1 2h3v3h-3z', 'M1 2h3v4h-3z']);
    expect([d3Angle({ x: 0, y: -1 }), d3Angle({ x: 1, y: 0 }), d3Angle({ x: -1, y: 0 })]).toEqual([0, Math.PI / 2, (3 * Math.PI) / 2]);
    expect([arcProgress(1, { start: 0, span: 2 }), arcProgress(0, { start: 1, span: 0 }), arcProgress(0, { start: Math.PI, span: 2 * Math.PI })]).toEqual([0.5, 0, 0.5]);
  });

  it('resolves options', () => {
    expect(resolveDither(false)).toBeNull();
    expect(resolveDither(true)).toMatchSnapshot();
    expect(resolveDither({ cell: 0, gap: -1, tint: 4, color: 'red', matrix: 4, gamma: 2 })).toMatchSnapshot();
  });
});

describe('dither paths', () => {
  it('fills a field, anchored to the origin', () => {
    const density = (cx: number, cy: number) => (cx + cy) / 40;
    expect(ditherFieldPath({ x: 3, y: 5, width: 17, height: 11, cell: 3, gap: 1, matrix: 4, density })).toMatchSnapshot();
    expect(ditherFieldPath({ x: 0, y: 0, width: 0, height: 5, cell: 3, density })).toBe('');
  });

  it('dithers an area', () => {
    const points = [{ x: 0, y: 20, y0: 40 }, { x: 12, y: 5, y0: 40 }, { x: 12, y: 8, y0: 38 }, { x: 30, y: 30, y0: 40 }];
    expect(areaDitherPath(points, { width: 36, cell: 3 })).toMatchSnapshot();
    expect(areaDitherPath(points, { width: 36, cell: 4, gap: 1, gamma: 1.5, matrix: 4, relative: 0.9 })).toMatchSnapshot();
    expect(areaDitherPath(points.slice(0, 1), { width: 36, cell: 3 })).toBe('');
  });

  it('dithers bars toward each dense edge', () => {
    for (const dense of ['top', 'bottom', 'left', 'right'] as const) {
      expect(barDitherPath({ x: 4, y: 4, width: 15, height: 21, dense }, { cell: 3 })).toMatchSnapshot();
    }
    expect(barDitherPath({ x: 0, y: 0, width: 12, height: 12, dense: 'top' }, { cell: 2, gap: 1, gamma: 2, matrix: 4, from: 0.8, to: 0.2 })).toMatchSnapshot();
  });
});
