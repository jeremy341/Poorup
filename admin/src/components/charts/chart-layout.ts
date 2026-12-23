// Pure geometry for the bar charts: the value scale, the row layout and the gap runs. No React, so it is unit-tested.
export interface CanvasSeries {
  label: string;
  data: Array<number | null>;
  tone: 'primary' | 'secondary';
}

// The categories on the axis and the series drawn over them.
export interface ChartData {
  count: number;
  series: CanvasSeries[];
}

export interface CountScale {
  max: number;
  ticks: number[];
}

const reported = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

// Four equal whole-number steps that cover the data, so a count axis never shows a fraction. Shares run to 100.
export function countScale({ series, percent }: { series: CanvasSeries[]; percent: boolean }): CountScale {
  const peak = Math.max(4, ...series.flatMap(item => item.data.filter(reported)));
  const rough = (percent ? 100 : peak) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = percent ? 25 : [1, 2, 5, 10].map(factor => factor * power).find(candidate => candidate >= rough && Number.isInteger(candidate)) ?? Math.ceil(rough);
  return { max: step * 4, ticks: [0, 1, 2, 3, 4].map(index => index * step) };
}

// One row object per category. The key is the position, because two providers may share a name. A value that was
// not reported is left out of the row, so no bar can be drawn for it.
export function barRows({ count, series }: ChartData): Array<Record<string, unknown>> {
  return Array.from({ length: count }, (_, index) => {
    const row: Record<string, unknown> = { key: String(index) };
    series.forEach((item, position) => {
      const value = item.data[index];
      if (reported(value)) row[`s${position}`] = value;
    });
    return row;
  });
}

const BAR_THICKNESS = 10;
const ROW_GAP = 5;
const LABEL_SPACE = 22;

// Rows: a label line above each group of thin bars, and a value printed past the end of each bar.
export function horizontalLayout({ count, series }: ChartData) {
  const band = series.length * BAR_THICKNESS + (series.length - 1) * ROW_GAP;
  const step = band + LABEL_SPACE;
  const padding = LABEL_SPACE / step;
  const gaps = series.some(item => item.data.some(value => !reported(value)));
  return { padding, height: Math.ceil(step * (count + padding)), margin: { top: 0, right: gaps ? 88 : 56, bottom: 0, left: 0 } };
}

// Widest a group of upright bars may be, so a few buckets in a wide panel do not turn into slabs.
export function verticalPadding({ innerWidth, count, series }: ChartData & { innerWidth: number }): number {
  const widest = series.length > 1 ? 44 : 32;
  const padding = (innerWidth - widest * count) / (innerWidth + widest);
  return Math.min(0.9, Math.max(0.25, padding));
}

export interface GapRun {
  start: number;
  end: number;
}

// Neighbouring buckets that no series reported, merged so the chart can say "not recorded" once over each run.
export function gapRuns({ count, series }: ChartData): GapRun[] {
  const runs: GapRun[] = [];
  for (let index = 0; index < count; index += 1) {
    if (series.some(item => reported(item.data[index]))) continue;
    const last = runs[runs.length - 1];
    if (last && last.end === index - 1) last.end = index;
    else runs.push({ start: index, end: index });
  }
  return runs;
}

export interface AxisLabel {
  index: number;
  x: number;
  anchor: 'start' | 'middle';
}

const LABEL_CHAR = 6.7;
const LABEL_CLEARANCE = 12;

// Evenly stepped labels under their buckets. A label that would run into the one before it is skipped, which
// matters because hourly labels carry the date where the day changes and are then much longer than the rest.
export interface AxisSlots {
  labels: string[];
  centre: (index: number) => number;
  innerWidth: number;
}

export function axisTicks({ labels, centre, innerWidth }: AxisSlots): AxisLabel[] {
  const usual = (labels.map(label => label.length).sort((a, b) => a - b)[Math.floor(labels.length / 2)] ?? 1) * LABEL_CHAR + LABEL_CLEARANCE;
  const every = Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor(innerWidth / usual))));
  const placed: AxisLabel[] = [];
  let edge = Number.NEGATIVE_INFINITY;
  labels.forEach((label, index) => {
    if (index % every !== 0) return;
    const width = label.length * LABEL_CHAR;
    const middle = centre(index);
    // The first label may not spill into the value axis.
    const anchor = middle - width / 2 < -12 ? 'start' : 'middle';
    const left = anchor === 'start' ? -12 : middle - width / 2;
    if (left < edge + LABEL_CLEARANCE) return;
    edge = left + width;
    placed.push({ index, x: anchor === 'start' ? -12 : middle, anchor });
  });
  return placed;
}

export function clipLabel({ label, width }: { label: string; width: number }): string {
  const room = Math.max(4, Math.floor(width / 7));
  return label.length > room ? `${label.slice(0, room - 1)}…` : label;
}
