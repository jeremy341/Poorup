import { describe, expect, it } from 'vitest';
import { windowBuckets } from '../../lib/buckets';
import { activityModel, adoptionModel, axisLabels, botModel, coverageOf, healthModel, sampleFooter, seriesGapMarks } from './chart-data';

const ANCHOR = '2026-11-23T10:30:00.000Z';

describe('axis labels', () => {
  it('shows the hour on each hourly tick and adds the date where the day changes', () => {
    expect(axisLabels(['11-22 23:00', '11-23 00:00', '11-23 01:00'])).toEqual(['11-22 23:00', '11-23 00:00', '01:00']);
  });

  it('leaves daily labels as they are', () => {
    expect(axisLabels(['11-22', '11-23'])).toEqual(['11-22', '11-23']);
  });
});

describe('axis length per window', () => {
  it.each([
    ['hour', 1],
    ['day', 24],
    ['week', 7],
    ['month', 30],
  ] as const)('%s draws %i buckets on its axis, the window it names', (range, count) => {
    const slots = windowBuckets(range, [{ label: range === 'hour' || range === 'day' ? '11-23 10:00' : '11-23', value: 1 }], ANCHOR);
    const model = activityModel(range, slots);
    expect(model.axis).toHaveLength(count);
    expect(model.values).toHaveLength(count);
    expect(model.coverage.expected).toBe(count);
  });

  it('keeps the full axis when the server returned fewer buckets, and says how many were reported', () => {
    const slots = windowBuckets('day', [{ label: '11-23 09:00', value: 3 }], ANCHOR);
    const model = activityModel('day', slots);
    expect(model.axis).toHaveLength(24);
    expect(model.coverage).toEqual({ expected: 24, reported: 1, missing: 23 });
    expect(model.summary).toContain('1 of 24 hour buckets reported');
    expect(model.summary).toContain('23 buckets are not recorded and shown as gaps, not zero.');
  });
});

describe('zero versus missing', () => {
  it('draws a reported zero as a value, and a missing bucket as a gap with no value', () => {
    const slots = windowBuckets('day', [{ label: '11-23 09:00', value: 0 }], ANCHOR);
    const model = activityModel('day', slots);
    const zeroIndex = model.axis.indexOf('09:00');
    const gapIndex = model.axis.indexOf('08:00');
    expect(model.values[zeroIndex]).toBe(0);
    expect(model.values[gapIndex]).toBeNull();
    expect(model.table.find(row => row.bucket === '11-23 08:00 UTC')?.value).toBe('Not recorded');
    expect(model.table.find(row => row.bucket === '11-23 09:00 UTC')?.value).toBe('0');
  });

  it('labels a gap tooltip as not recorded and a zero tooltip with its sample', () => {
    expect(sampleFooter(null, 'matches', 'hour')).toBe('Not recorded in the rollup. This is a gap, not zero.');
    expect(sampleFooter(0, 'matches', 'hour')).toBe('Sample: 0 matches in this hour');
  });

  it('says nothing was recorded, not zero, when no bucket was reported', () => {
    const model = activityModel('day', windowBuckets('day', [{ label: '11-20 09:00', value: 2 }], ANCHOR));
    expect(model.coverage.reported).toBe(0);
    const empty = activityModel('day', Array.from({ length: 24 }, (_, index) => ({ label: `s${index}`, value: null, completed: null })));
    expect(empty.summary).toContain('none of the 24 hour buckets was reported');
    expect(empty.summary).toContain('gaps, not zero');
  });

  it('gives the peak bucket and total from reported values only', () => {
    const model = activityModel('day', windowBuckets('day', [
      { label: '11-23 08:00', value: 4 },
      { label: '11-23 09:00', value: 9 },
    ], ANCHOR));
    expect(model.summary).toContain('13 matches started in the last 24 hours');
    expect(model.summary).toContain('Peak 9 in the hour of 11-23 09:00 UTC');
  });
});

describe('match health starts and completions', () => {
  it('draws no completion series when the server sends none per bucket', () => {
    const model = healthModel('day', windowBuckets('day', [{ label: '11-23 09:00', value: 4 }], ANCHOR));
    expect(model.completions).toBeNull();
    expect(model.summary).toContain('Completions per bucket are not in this server\'s rollup series');
    expect(model.table[0]?.completions).toBe('Not reported');
  });

  it('draws completions per bucket, and keeps a bucket with no completions as a gap', () => {
    const slots = windowBuckets('day', [{ label: '11-23 09:00', value: 4, completed: 3 }], ANCHOR);
    const model = healthModel('day', slots);
    expect(model.completions?.[model.axis.indexOf('09:00')]).toBe(3);
    expect(model.completions?.[model.axis.indexOf('08:00')]).toBeNull();
    expect(model.summary).toContain('3 completed in the same buckets');
  });
});

describe('economy adoption (suppressed handling and denominators)', () => {
  const rows = [
    { feature: 'auction', value: 27 / 42, numerator: 27, denominator: 42, suppressed: false },
    { feature: 'margin', value: 9 / 42, numerator: 9, denominator: 42, suppressed: false },
    { feature: 'contracts', value: undefined, suppressed: true, reason: 'MIN_COHORT' },
    { feature: 'options', value: null, numerator: 0, denominator: 0, suppressed: false },
  ];

  it('draws a bar per measured feature, labelled with numerator and denominator, highest first', () => {
    const model = adoptionModel('day', rows);
    expect(model.bars.map(bar => bar.feature)).toEqual(['auction', 'margin']);
    expect(model.bars[0]?.label).toBe('auction: 27 of 42 eligible');
  });

  it('shows a suppressed cohort as its own state, never as a bar or as zero', () => {
    const model = adoptionModel('day', rows, 8);
    expect(model.withheld).toEqual([{ feature: 'contracts', reason: 'MIN_COHORT' }]);
    expect(model.bars.some(bar => bar.feature === 'contracts')).toBe(false);
    expect(model.table.find(row => row.feature === 'contracts')?.state).toBe('Withheld (MIN_COHORT)');
    expect(model.summary).toContain('1 cohort is withheld below the minimum cohort of 8; not drawn and not zero.');
  });

  it('names a feature with no eligible matches as undefined, not 0%', () => {
    const model = adoptionModel('day', rows);
    const options = model.unmeasured.find(row => row.feature === 'options');
    expect(options?.reason).toContain('undefined rather than 0%');
  });
});

describe('bot usage (fallback denominator)', () => {
  it('states that the fallback rate divides by decisions attempted', () => {
    const model = botModel([
      { provider: 'Fixture provider', botMode: 'ai', decisions: 40, fallbacks: 5, fallbackRate: 0.125 },
    ]);
    expect(model.footers[0]).toBe('Attempted 40 decisions; fallbacks 5; rate 12.5%');
    expect(model.summary).toContain('Fallback rate 12.5%: fallbacks divided by decisions attempted.');
    expect(model.table[0]).toEqual({ provider: 'Fixture provider', mode: 'ai', attempted: '40', fallbacks: '5', rate: '12.5%' });
  });

  it('marks unrecorded decisions and fallbacks as not recorded rather than zero', () => {
    const model = botModel([{ provider: 'P', botMode: 'ai', decisions: null, fallbacks: null, fallbackRate: null }]);
    expect(model.decisions).toEqual([null]);
    expect(model.footers[0]).toBe('Decisions attempted: not recorded.');
    expect(model.table[0]?.rate).toBe('Not recorded');
  });
});

describe('per-series gap marks', () => {
  it('marks a series only where it is missing and another series is reported', () => {
    const marks = seriesGapMarks([
      [1, null, null],
      [2, 3, null],
    ]);
    expect(marks[0]).toEqual([false, true, false]);
    expect(marks[1]).toEqual([false, false, false]);
  });

  it('treats a reported zero as reported, so a missing neighbour is marked beside it', () => {
    const marks = seriesGapMarks([
      [0, null],
      [null, 0],
    ]);
    expect(marks[0]).toEqual([false, true]);
    expect(marks[1]).toEqual([true, false]);
  });

  it('treats a short series and an undefined value as not recorded', () => {
    const marks = seriesGapMarks([
      [4, undefined, 6],
      [null],
    ]);
    expect(marks[0]).toEqual([false, false, false]);
    expect(marks[1]).toEqual([true, false, true]);
  });

  it('leaves a bucket that no series reported unmarked, since it is a plain gap', () => {
    expect(seriesGapMarks([[null, 1], [null, null]])).toEqual([[false, false], [false, true]]);
  });
});

describe('coverage', () => {
  it('counts a null value as missing, never as reported', () => {
    expect(coverageOf([
      { label: 'a', value: 0, completed: null },
      { label: 'b', value: null, completed: null },
    ])).toEqual({ expected: 2, reported: 1, missing: 1 });
  });
});
