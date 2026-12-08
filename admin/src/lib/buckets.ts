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
export function windowBuckets(range: RangeKey, points: SeriesPoint[], anchorIso: string | null | undefined): WindowSlot[] {
  if (points.length === 0) return [];
  const anchor = anchorIso ? Date.parse(anchorIso) : Number.NaN;
  const unit = points.find(point => point.unit)?.unit;
  if (!Number.isFinite(anchor)) {
    return points.map(point => ({
      label: point.label,
      value: Number.isFinite(point.value) ? point.value : null,
      completed: typeof point.completed === 'number' && Number.isFinite(point.completed) ? point.completed : null,
      ...(unit ? { unit } : {}),
    }));
  }
  const spec = WINDOW[range];
  const end = spec.daily ? Math.floor(anchor / DAY_MS) * DAY_MS : Math.floor(anchor / HOUR_MS) * HOUR_MS;
  const started = new Map<string, number>();
  const completed = new Map<string, number>();
  for (const point of points) {
    if (Number.isFinite(point.value)) started.set(point.label, (started.get(point.label) ?? 0) + point.value);
    if (typeof point.completed === 'number' && Number.isFinite(point.completed)) {
      completed.set(point.label, (completed.get(point.label) ?? 0) + point.completed);
    }
  }
  const slots: WindowSlot[] = [];
  for (let index = 0; index < spec.count; index += 1) {
    const at = new Date(end - (spec.count - 1 - index) * spec.step);
    const label = bucketLabel(at, spec.daily);
    slots.push({
      label,
      value: started.get(label) ?? null,
      completed: completed.get(label) ?? null,
      ...(unit ? { unit } : {}),
    });
  }
  return slots;
}
