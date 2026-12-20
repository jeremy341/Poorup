import { describe, expect, it } from 'vitest';
import { windowBuckets } from './buckets';

describe('windowBuckets', () => {
  it('lays a 24-hour window out in 24 hourly slots; an unreported hour is not recorded, not zero', () => {
    const slots = windowBuckets('day', [
      { label: '11-22 11:00', value: 2, unit: 'matches' },
      { label: '11-23 10:00', value: 3, unit: 'matches' },
    ], '2026-11-23T10:30:00.000Z');
    expect(slots).toHaveLength(24);
    expect(slots[0]).toEqual({ label: '11-22 11:00', value: 2, completed: null, unit: 'matches' });
    expect(slots[1]).toEqual({ label: '11-22 12:00', value: null, completed: null, unit: 'matches' });
    expect(slots.at(-1)).toEqual({ label: '11-23 10:00', value: 3, completed: null, unit: 'matches' });
  });

  it('keeps a reported zero as zero, distinct from a missing bucket', () => {
    const slots = windowBuckets('day', [{ label: '11-23 09:00', value: 0 }], '2026-11-23T10:00:00.000Z');
    expect(slots.find(slot => slot.label === '11-23 09:00')?.value).toBe(0);
    expect(slots.find(slot => slot.label === '11-23 08:00')?.value).toBeNull();
  });

  it('keeps the reported bucket intersecting the lower edge of the aggregate window', () => {
    const slots = windowBuckets('day', [
      { label: '11-22 10:00', value: 1 },
      { label: '11-22 11:00', value: 2 },
      { label: '11-23 10:00', value: 3 },
    ], '2026-11-23T10:30:00.000Z');
    expect(slots).toHaveLength(25);
    expect(slots[0]).toEqual({ label: '11-22 10:00', value: 1, completed: null });
    expect(slots.at(-1)?.label).toBe('11-23 10:00');
  });

  it('drops points that fall outside the window and sums duplicate labels', () => {
    const slots = windowBuckets('day', [
      { label: '11-20 08:00', value: 9, unit: 'matches' },
      { label: '11-23 09:00', value: 1, unit: 'matches' },
      { label: '11-23 09:00', value: 4, unit: 'matches' },
    ], '2026-11-23T10:00:00.000Z');
    expect(slots.find(slot => slot.label === '11-23 09:00')?.value).toBe(5);
    expect(slots.some(slot => slot.label === '11-20 08:00')).toBe(false);
  });

  it('sums completions per bucket when the server sends them, and leaves them null when it does not', () => {
    const anchor = '2026-11-23T10:00:00.000Z';
    const withCompletions = windowBuckets('day', [{ label: '11-23 09:00', value: 4, completed: 3 }], anchor);
    expect(withCompletions.find(slot => slot.label === '11-23 09:00')?.completed).toBe(3);
    expect(windowBuckets('day', [{ label: '11-23 09:00', value: 4 }], anchor).every(slot => slot.completed === null)).toBe(true);
  });

  it('uses one slot per day for the week and month windows', () => {
    const anchor = '2026-11-23T10:00:00.000Z';
    expect(windowBuckets('week', [{ label: '11-23', value: 4 }], anchor)).toHaveLength(7);
    expect(windowBuckets('month', [{ label: '11-23', value: 4 }], anchor)).toHaveLength(30);
    expect(windowBuckets('week', [{ label: '11-23', value: 4 }], anchor).at(-1)?.value).toBe(4);
  });

  it('uses one slot for the one-hour window', () => {
    const slots = windowBuckets('hour', [{ label: '11-23 10:00', value: 2 }], '2026-11-23T10:20:00.000Z');
    expect(slots).toEqual([{ label: '11-23 10:00', value: 2, completed: null }]);
  });

  it('returns nothing when the rollup recorded no points, so the chart says so', () => {
    expect(windowBuckets('day', [], '2026-11-23T10:00:00.000Z')).toEqual([]);
  });

  it('keeps the server points when the anchor time is unreadable', () => {
    const slots = windowBuckets('day', [{ label: '11-23 09:00', value: 1 }], 'not a date');
    expect(slots).toEqual([{ label: '11-23 09:00', value: 1, completed: null }]);
  });
});
