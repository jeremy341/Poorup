// Pure chart models: they turn rollup numbers into bars, axis labels, tooltip text, a visible summary and the
// data-table rows. Nothing here imports chart.js, so the mapping rules are unit-tested without a canvas.
import type { WindowSlot } from '../../lib/buckets';
import { formatCount, formatPercent } from '../../lib/format';
import type { RangeKey } from '../../lib/types';

// The window's own words, used in summaries so a 1H, 24H, 7D or 30D chart says which window it shows.
export const WINDOW_NAME: Record<RangeKey, string> = {
  hour: 'the last hour',
  day: 'the last 24 hours',
  week: 'the last 7 days',
  month: 'the last 30 days',
};

// Bucket size and count per window. The axis always has `count` slots (see lib/buckets.ts).
export const WINDOW_BUCKETS: Record<RangeKey, { count: number; unit: 'hour' | 'day' }> = {
  hour: { count: 1, unit: 'hour' },
  day: { count: 24, unit: 'hour' },
  week: { count: 7, unit: 'day' },
  month: { count: 30, unit: 'day' },
};

export interface Coverage {
  expected: number;
  reported: number;
  missing: number;
}

// How much of the axis the server actually reported. A missing bucket is counted as not recorded, never as zero.
export function coverageOf(slots: WindowSlot[]): Coverage {
  const reported = slots.filter(slot => slot.value !== null).length;
  return { expected: slots.length, reported, missing: slots.length - reported };
}

// Per series, the buckets that get a gap mark: this series is not recorded there while another series is. A bucket
// that no series reported is a plain gap and is not marked per series. A zero counts as reported.
export function seriesGapMarks(series: Array<Array<number | null | undefined>>): boolean[][] {
  const reported = (value: number | null | undefined) => value !== null && value !== undefined;
  const length = series.reduce((longest, data) => Math.max(longest, data.length), 0);
  return series.map(data => Array.from({ length }, (_, index) => {
    if (reported(data[index])) return false;
    return series.some(other => reported(other[index]));
  }));
}

// Hourly labels read "HH:00" on the axis; the date is added where the day changes, so a 24-hour axis that
// crosses midnight still reads without guessing. Daily labels already say "MM-DD".
export function axisLabels(labels: string[]): string[] {
  let previousDay: string | undefined;
  return labels.map(label => {
    const [day, time] = label.split(' ');
    if (!time) {
      previousDay = day;
      return label;
    }
    const sameDay = previousDay === day;
    previousDay = day;
    return sameDay ? time : label;
  });
}

// The sample line shown in every tooltip: the value's own denominator in words, or the honest gap wording.
export function sampleFooter(value: number | null, noun: string, bucketWord: string): string {
  if (value === null) return 'Not recorded in the rollup. This is a gap, not zero.';
  return `Sample: ${formatCount(value)} ${noun} in this ${bucketWord}`;
}

function bucketWordFor(range: RangeKey): string {
  return WINDOW_BUCKETS[range].unit;
}

function sumOf(values: Array<number | null>): number {
  return values.reduce<number>((total, value) => (value === null ? total : total + value), 0);
}

// Peak bucket of a series, or undefined when nothing was reported.
function peakOf(labels: string[], values: Array<number | null>): { value: number; label: string } | undefined {
  let peak: { value: number; label: string } | undefined;
  values.forEach((value, index) => {
    if (value === null) return;
    if (!peak || value > peak.value) peak = { value, label: labels[index] ?? '' };
  });
  return peak;
}

// ---- Match activity (Overview and Match health starts) ----------------------------------------------------------

export interface ActivityModel {
  axis: string[];
  values: Array<number | null>;
  titles: string[];
  footers: string[];
  table: Array<{ bucket: string; value: string }>;
  coverage: Coverage;
  summary: string;
}

export function activityModel(range: RangeKey, slots: WindowSlot[], noun = 'matches'): ActivityModel {
  const bucketWord = bucketWordFor(range);
  const labels = slots.map(slot => slot.label);
  const values = slots.map(slot => slot.value);
  const coverage = coverageOf(slots);
  const peak = peakOf(labels, values);
  const window = WINDOW_NAME[range];
  let summary: string;
  if (coverage.reported === 0) {
    summary = `No ${noun} were recorded in ${window}: none of the ${coverage.expected} ${bucketWord} buckets was reported. Missing buckets are gaps, not zero.`;
  } else {
    const gaps = coverage.missing > 0 ? ` ${coverage.missing} ${coverage.missing === 1 ? 'bucket is' : 'buckets are'} not recorded and shown as gaps, not zero.` : '';
    summary = `${formatCount(sumOf(values))} ${noun} started in ${window}. Peak ${formatCount(peak?.value)} in the ${bucketWord} of ${peak?.label ?? ''} UTC. ${coverage.reported} of ${coverage.expected} ${bucketWord} buckets reported.${gaps}`;
  }
  return {
    axis: axisLabels(labels),
    values,
    titles: labels.map(label => `${label} UTC`),
    footers: values.map(value => sampleFooter(value, noun, bucketWord)),
    table: slots.map(slot => ({ bucket: `${slot.label} UTC`, value: slot.value === null ? 'Not recorded' : formatCount(slot.value) })),
    coverage,
    summary,
  };
}

// ---- Match health (starts and completions per bucket) -----------------------------------------------------------

export interface HealthModel {
  axis: string[];
  starts: Array<number | null>;
  // Null when the server sends no completions per bucket: the series is then not drawn at all.
  completions: Array<number | null> | null;
  titles: string[];
  footers: string[];
  table: Array<{ bucket: string; starts: string; completions: string }>;
  coverage: Coverage;
  summary: string;
}

export function healthModel(range: RangeKey, slots: WindowSlot[]): HealthModel {
  const starts = activityModel(range, slots, 'matches');
  const completionsReported = slots.some(slot => slot.completed !== null);
  const completions = completionsReported ? slots.map(slot => slot.completed) : null;
  const completedTotal = completions ? sumOf(completions) : null;
  const tail = completedTotal === null
    ? ' Completions per bucket are not in this server\'s rollup series, so no completion bars are drawn.'
    : ` ${formatCount(completedTotal)} completed in the same buckets.`;
  return {
    axis: starts.axis,
    starts: starts.values,
    completions,
    titles: starts.titles,
    footers: starts.footers,
    table: slots.map(slot => ({
      bucket: `${slot.label} UTC`,
      starts: slot.value === null ? 'Not recorded' : formatCount(slot.value),
      completions: slot.completed === null ? (completionsReported ? 'Not recorded' : 'Not reported') : formatCount(slot.completed),
    })),
    coverage: starts.coverage,
    summary: `${starts.summary}${tail}`,
  };
}

// ---- Economy feature adoption (horizontal bars) -----------------------------------------------------------------

export interface AdoptionInput {
  feature: string;
  value: number | null | undefined;
  numerator?: number;
  denominator?: number;
  suppressed: boolean;
  reason?: string;
}

export interface AdoptionBar {
  feature: string;
  value: number;
  numerator: number | undefined;
  denominator: number | undefined;
  label: string;
}

export interface AdoptionModel {
  bars: AdoptionBar[];
  // Withheld for privacy: shown as their own state, never as a bar or as zero.
  withheld: Array<{ feature: string; reason: string }>;
  // Measured but with no eligible matches, or with no rate reported: named, not drawn.
  unmeasured: Array<{ feature: string; reason: string }>;
  table: Array<{ feature: string; state: string; adoption: string; used: string; eligible: string }>;
  summary: string;
}

// A bar's label carries its numerator and denominator, so the share can be checked against the counts.
function measureAdoption(row: AdoptionInput): AdoptionBar | null {
  if (row.value === null || row.value === undefined || !Number.isFinite(row.value)) return null;
  const counts = row.numerator !== undefined && row.denominator !== undefined
    ? `${formatCount(row.numerator)} of ${formatCount(row.denominator)} eligible`
    : 'denominator not reported';
  return { feature: row.feature, value: row.value, numerator: row.numerator, denominator: row.denominator, label: `${row.feature}: ${counts}` };
}

function withheldText(count: number, minimumCohort: number | undefined): string {
  if (!count) return '';
  const minimum = minimumCohort === undefined ? '' : ` below the minimum cohort of ${formatCount(minimumCohort)}`;
  return ` ${count} ${count === 1 ? 'cohort is' : 'cohorts are'} withheld${minimum}`;
}

function adoptionSummary(range: RangeKey, top: AdoptionBar | undefined, withheld: string): string {
  const windowName = WINDOW_NAME[range];
  if (!top) return `No feature adoption was measured in ${windowName}.${withheld ? `${withheld}, not zero.` : ''}`;
  const topLabel = top.label.split(': ')[1] ?? '';
  const omission = withheld ? `${withheld}; not drawn and not zero.` : '';
  return `Feature adoption as a share of eligible matches in ${windowName}. Highest: ${top.feature} at ${formatPercent(top.value)} (${topLabel}).${omission}`;
}

function readAdoption(row: AdoptionInput): { bar: AdoptionBar } | { reason: string } {
  if (row.denominator === 0) return { reason: 'No eligible matches, so the rate is undefined rather than 0%' };
  const bar = measureAdoption(row);
  return bar ? { bar } : { reason: 'No rate recorded' };
}

export function adoptionModel(range: RangeKey, rows: AdoptionInput[], minimumCohort?: number): AdoptionModel {
  const bars: AdoptionBar[] = [];
  const withheld: AdoptionModel['withheld'] = [];
  const unmeasured: AdoptionModel['unmeasured'] = [];
  for (const row of rows) {
    const { feature } = row;
    if (row.suppressed) {
      withheld.push({ feature, reason: row.reason ?? 'MIN_COHORT' });
      continue;
    }
    const measurement = readAdoption(row);
    if ('bar' in measurement) bars.push(measurement.bar);
    else unmeasured.push({ feature, reason: measurement.reason });
  }
  bars.sort((left, right) => right.value - left.value || left.feature.localeCompare(right.feature));
  const summary = adoptionSummary(range, bars[0], withheldText(withheld.length, minimumCohort));
  const table = [
    ...bars.map(bar => ({ feature: bar.feature, state: 'Measured', adoption: formatPercent(bar.value), used: formatCount(bar.numerator), eligible: formatCount(bar.denominator) })),
    ...unmeasured.map(row => ({ feature: row.feature, state: row.reason, adoption: '—', used: '—', eligible: '—' })),
    ...withheld.map(row => ({ feature: row.feature, state: `Withheld (${row.reason})`, adoption: '—', used: '—', eligible: '—' })),
  ];
  return { bars, withheld, unmeasured, table, summary };
}

// ---- Bot usage (decisions and fallbacks per provider) -----------------------------------------------------------

export interface BotProviderInput {
  provider: string;
  botMode: string;
  decisions: number | null;
  fallbacks: number | null;
  fallbackRate: number | null;
}

export interface BotModel {
  labels: string[];
  decisions: Array<number | null>;
  fallbacks: Array<number | null>;
  titles: string[];
  footers: string[];
  table: Array<{ provider: string; mode: string; attempted: string; fallbacks: string; rate: string }>;
  summary: string;
}

// The fallback rate's denominator is decisions attempted: a fallback is a decision that fell back, so the rate is
// fallbacks over attempted decisions, and that denominator is named in every footer and in the summary.
export function botModel(rows: BotProviderInput[]): BotModel {
  const decisions = rows.map(row => row.decisions);
  const fallbacks = rows.map(row => row.fallbacks);
  const attempted = sumOf(decisions);
  const fellBack = sumOf(fallbacks);
  const rate = attempted > 0 ? fellBack / attempted : null;
  const summary = rows.length === 0
    ? 'No bot decisions were recorded in this window.'
    : `${formatCount(attempted)} AI decisions attempted across ${rows.length} ${rows.length === 1 ? 'provider' : 'providers'}, ${formatCount(fellBack)} fell back to the house engine. Fallback rate ${formatPercent(rate)}: fallbacks divided by decisions attempted.`;
  return {
    labels: rows.map(row => row.provider),
    decisions,
    fallbacks,
    titles: rows.map(row => `${row.provider} (${row.botMode})`),
    footers: rows.map(row => {
      if (row.decisions === null) return 'Decisions attempted: not recorded.';
      const rateText = row.fallbackRate === null ? 'rate not recorded' : `rate ${formatPercent(row.fallbackRate)}`;
      return `Attempted ${formatCount(row.decisions)} decisions; fallbacks ${row.fallbacks === null ? 'not recorded' : formatCount(row.fallbacks)}; ${rateText}`;
    }),
    table: rows.map(row => ({
      provider: row.provider,
      mode: row.botMode,
      attempted: row.decisions === null ? 'Not recorded' : formatCount(row.decisions),
      fallbacks: row.fallbacks === null ? 'Not recorded' : formatCount(row.fallbacks),
      rate: row.fallbackRate === null ? 'Not recorded' : formatPercent(row.fallbackRate),
    })),
    summary,
  };
}
