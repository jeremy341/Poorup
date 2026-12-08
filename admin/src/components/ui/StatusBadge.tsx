import { labelForState } from '../../lib/format';
import { cn } from './cn';

// Status tones. Each one has a colour and a word; the dot is decoration and the label is never omitted.
// ok -> success (green = healthy), warn -> warning (amber = degraded or in progress), bad -> error (red = broken),
// info -> blue (queued or informational), unknown and neutral -> grey (not reported or stopped).
type Tone = 'ok' | 'warn' | 'bad' | 'unknown' | 'neutral' | 'info';

interface StatusBadgeProps {
  state: string;
  tone?: Tone;
  label?: string;
  className?: string;
}

const TONES: Record<string, Tone> = {
  healthy: 'ok', ok: 'ok', fresh: 'ok', normal: 'ok', effective: 'ok', audited: 'ok', persisted: 'ok',
  degraded: 'warn', warn: 'warn', stale: 'warn', draining: 'warn', partial: 'warn', cooldown: 'warn',
  down: 'bad', bad: 'bad', fail: 'bad', maintenance: 'bad', unavailable: 'bad', denied: 'bad',
  unknown: 'unknown', unobserved: 'unknown', unconfigured: 'unknown',
};

export function StatusBadge({ state, tone, label, className }: StatusBadgeProps) {
  const resolved = tone ?? TONES[state.toLowerCase()] ?? 'neutral';
  const text = label ?? labelForState(state);
  return (
    <span className={cn('status-badge', `status-badge--${resolved}`, className)} data-state={state}>
      <span className="status-dot" aria-hidden="true" />
      {text}
    </span>
  );
}
