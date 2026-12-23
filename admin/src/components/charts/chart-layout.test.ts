import { describe, expect, it } from 'vitest';
import { barRows, countScale, gapRuns, horizontalLayout, axisTicks, type CanvasSeries } from './chart-layout';

const series = (data: Array<number | null>): CanvasSeries => ({ label: 'Starts', data, tone: 'primary' });

describe('value scale', () => {
  it('uses four whole-number steps, even for tiny counts', () => {
    expect(countScale({ series: [series([1])], percent: false }).ticks).toEqual([0, 1, 2, 3, 4]);
    expect(countScale({ series: [series([9, null])], percent: false }).max).toBe(20);
    expect(countScale({ series: [series([42])], percent: false }).max).toBe(80);
  });

  it('runs shares to 100, not to the largest share', () => {
    expect(countScale({ series: [series([64.3])], percent: true }).max).toBe(100);
  });
});

describe('gaps', () => {
  it('leaves a bucket that was not reported out of the row, and keeps a reported zero', () => {
    expect(barRows({ count: 2, series: [series([0, null])] })).toEqual([{ key: '0', s0: 0 }, { key: '1' }]);
  });

  it('merges neighbouring unreported buckets and ignores ones another series reported', () => {
    expect(gapRuns({ count: 4, series: [series([null, null, 1, null]), series([null, null, null, 2])] })).toEqual([{ start: 0, end: 1 }]);
  });
});

describe('layout', () => {
  it('keeps a single provider compact', () => {
    expect(horizontalLayout({ count: 1, series: [series([40]), series([5])] }).height).toBeLessThan(80);
  });

  it('never places two axis labels over each other, including the long dated one', () => {
    const labels = ['11-22 11:00', ...Array.from({ length: 23 }, () => '12:00')];
    const ticks = axisTicks({ labels, centre: index => index * 11 + 5, innerWidth: 270 });
    const boxes = ticks.map(tick => {
      const width = (labels[tick.index] ?? '').length * 6.7;
      const left = tick.anchor === 'start' ? tick.x : tick.x - width / 2;
      return [left, left + width] as const;
    });
    expect(ticks.length).toBeGreaterThan(1);
    boxes.slice(1).forEach((box, index) => expect(box[0]).toBeGreaterThan(boxes[index]?.[1] ?? 0));
  });
});
