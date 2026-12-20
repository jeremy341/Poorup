import type { RangeKey, SeriesPoint } from './types';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

// One slot per bucket the selected window should show. The chart axis always has these slots, so a window that
// the server answers only partly still spans its full length and never stretches what was recorded.
const WINDOW: Record<RangeKey, { count: number; step: number; daily: boolean }> = {
  hour: { count: 1, step: HOUR_MS, daily: false },
  day: { count: 24, step: HOUR_MS, daily: false },
  week: { count: 7, step: DAY_MS, daily: true },
  month: { count: 30, step: DAY_MS, daily: true },
};

// A slot is a bucket of the window. `value` is null when the rollup reported no bucket for it: that is "not
// recorded", a gap, and never zero. A reported zero stays 0. `completed` follows the same rule, and is null for
// every slot when the server does not send completions per bucket at all.
export interface WindowSlot {
  label: string;
  value: number | null;
  completed: number | null;
  unit?: string;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

// The same UTC labels the server writes: "MM-DD HH:00" for hourly buckets, "MM-DD" for daily ones.
function bucketLabel(at: Date, daily: boolean): string {
  const day = `${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
  return daily ? day : `${day} ${pad(at.getUTCHours())}:00`;
}

// Lays the server's points onto every slot of the window, ending at the rollup's own timestamp. Points outside
// the window are dropped; duplicate labels are summed. With no points at all the result is empty, so the chart
// can say nothing was recorded instead of drawing an axis of gaps.
type SeriesUnit = SeriesPoint['unit'];

function finiteCount(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function windowSlot(label: string, value: number | null, completed: number | null, unit: SeriesUnit): WindowSlot {
  return { label, value, completed, ...(unit ? { unit } : {}) };
}

function countsByLabel(points: SeriesPoint[], readCount: (point: SeriesPoint) => number | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const point of points) {
    const count = readCount(point);
    if (count !== null) counts.set(point.label, (counts.get(point.label) ?? 0) + count);
  }
  return counts;
}

export function windowBuckets(range: RangeKey, points: SeriesPoint[], anchorIso: string | null | undefined): WindowSlot[] {
  if (points.length === 0) return [];
  const anchor = anchorIso ? Date.parse(anchorIso) : Number.NaN;
  const unit = points.find(point => point.unit)?.unit;
  if (!Number.isFinite(anchor)) {
    return points.map(point => windowSlot(point.label, finiteCount(point.value), finiteCount(point.completed), unit));
  }
  const { count, step, daily } = WINDOW[range];
  const end = Math.floor(anchor / step) * step;
  // The aggregate endpoint includes the bucket intersecting the window's lower
  // bound. Keep that partial leading bucket when the server actually reported it.
  const leadingLabel = bucketLabel(new Date(end - count * step), daily);
  const hasLeadingBucket = points.some(point => point.label === leadingLabel);
  const slotCount = count + (hasLeadingBucket ? 1 : 0);
  const started = countsByLabel(points, point => finiteCount(point.value));
  const completed = countsByLabel(points, point => finiteCount(point.completed));
  return Array.from({ length: slotCount }, (_, index) => {
    const at = new Date(end - (slotCount - 1 - index) * step);
    const label = bucketLabel(at, daily);
    return windowSlot(label, started.get(label) ?? null, completed.get(label) ?? null, unit);
  });
}
