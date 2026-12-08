const formatters = new Map<number, Intl.NumberFormat>();
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

// The one number formatter. Whole counts are the default; a decimal place is asked for explicitly.
export function formatNumber(value: number | null | undefined, maximumFractionDigits = 0): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  let formatter = formatters.get(maximumFractionDigits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits });
    formatters.set(maximumFractionDigits, formatter);
  }
  return formatter.format(value);
}

export function formatCount(value: number | null | undefined): string {
  return formatNumber(value, 0);
}

export function formatPercent(ratio: number | null | undefined, digits = 1): string {
  return typeof ratio === 'number' && Number.isFinite(ratio)
    ? `${(ratio * 100).toFixed(digits)}%`
    : '—';
}

export function formatMs(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${formatCount(Math.round(value))} ms` : '—';
}

// Round first, then pick the unit, so a value that rounds up to a minute never prints as "60s".
export function formatSeconds(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const seconds = Math.round(value);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

export function formatUptime(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const days = Math.floor(value / 86_400);
  const hours = Math.floor((value % 86_400) / 3_600);
  const minutes = Math.floor((value % 3_600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function formatRelative(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return '—';
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '—';
  const deltaSeconds = Math.round((at - nowMs) / 1_000);
  const absolute = Math.abs(deltaSeconds);
  if (absolute < 45) return 'just now';
  if (absolute < 3_600) return relative.format(Math.round(deltaSeconds / 60), 'minute');
  if (absolute < 86_400) return relative.format(Math.round(deltaSeconds / 3_600), 'hour');
  return relative.format(Math.round(deltaSeconds / 86_400), 'day');
}

export function formatUtc(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export function labelForState(state: string): string {
  const labels: Record<string, string> = {
    healthy: 'Healthy', degraded: 'Degraded', down: 'Down', ok: 'OK', warn: 'Warning',
    bad: 'Failing', unknown: 'Unknown', fresh: 'Fresh', stale: 'Stale', unreadable: 'Unreadable', corrupt: 'Corrupt',
  };
  return labels[state] ?? (state ? state.replace(/(^|-)([a-z])/g, (_match, dash: string, letter: string) => `${dash ? ' ' : ''}${letter.toUpperCase()}`) : 'Unknown');
}
