import type { ReactNode } from 'react';
import { CircleAlert, CircleDashed, CircleDot, CircleOff, Clock, EyeOff, FileX, Inbox, Loader, Lock, TriangleAlert, type LucideIcon } from 'lucide-react';
import { Alert, type AlertTone } from './Alert';
import { cn } from './cn';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';

export type ViewState = 'loading' | 'zero' | 'unobserved' | 'empty' | 'partial' | 'suppressed' | 'stale' | 'unavailable'
  | 'denied' | 'malformed' | 'degraded';

// Each state has one word, one icon and one tone, so the states stay distinct without colour.
// The word is shown before the title; the title can be overridden with a more specific sentence.
const COPY: Record<ViewState, { word: string; title: string; detail: string }> = {
  loading: { word: 'Loading', title: 'Loading', detail: 'Reading the latest data.' },
  zero: { word: 'Zero', title: 'Zero recorded', detail: 'The server measured this and recorded none.' },
  unobserved: { word: 'Not recorded', title: 'Not recorded yet', detail: 'No value has been reported since the process started.' },
  empty: { word: 'Empty', title: 'Nothing to measure yet', detail: 'No matching events in this window.' },
  partial: { word: 'Partial', title: 'Partial data', detail: 'Some checks could not be read, so values are incomplete.' },
  suppressed: { word: 'Suppressed', title: 'Suppressed for privacy', detail: 'The group is below the minimum size.' },
  stale: { word: 'Stale', title: 'Data is stale', detail: 'The last recorded window is quiet.' },
  unavailable: { word: 'Unavailable', title: 'Unavailable', detail: "This can't be read right now." },
  denied: { word: 'Denied', title: 'Access denied', detail: 'This session is not signed in as an admin.' },
  malformed: { word: 'Malformed', title: 'Unexpected response', detail: 'The response could not be read as data, so nothing is shown.' },
  degraded: { word: 'Degraded', title: 'Degraded', detail: 'Some checks are failing. Values shown are the latest reading.' },
};

// One icon per state, so no two states share a glyph: loading spins, zero is a filled dot, not recorded is a dashed
// ring, partial is an alert ring (amber), unavailable is a struck ring (red), stale is a clock.
const ICON: Record<ViewState, LucideIcon> = {
  loading: Loader, zero: CircleDot, unobserved: CircleDashed, empty: Inbox, partial: CircleAlert, suppressed: EyeOff,
  stale: Clock, unavailable: CircleOff, denied: Lock, malformed: FileX, degraded: TriangleAlert,
};

// Amber for states that need a look (partial, stale, degraded); red for states that block the data;
// neutral for states that are facts rather than problems (zero, not recorded, empty, suppressed).
const TONE: Record<ViewState, AlertTone> = {
  loading: 'neutral', zero: 'neutral', unobserved: 'neutral', empty: 'neutral', suppressed: 'neutral',
  partial: 'warning', stale: 'warning', degraded: 'warning',
  unavailable: 'error', denied: 'error', malformed: 'error',
};

interface StateDisplayProps {
  state: ViewState;
  title?: string;
  detail?: string | ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function StateDisplay({ state, title, detail, action, compact = false, className }: StateDisplayProps) {
  const copy = COPY[state];
  const heading = title ?? copy.title;
  const kind = copy.word !== heading ? copy.word : undefined;
  const body = detail ?? copy.detail;
  const testId = `state-${state}`;

  if (state === 'loading') {
    // Loading shows its words, a spinning icon and a placeholder line. The placeholder fades in after 160ms (CSS), so a fast load never flashes it.
    // The spin is the shared .spin utility, which reduced motion collapses to a static icon (base.css).
    const LoadingIcon = ICON.loading;
    return (
      <div className={cn('state-display', 'state-display--loading', compact && 'state-display--compact', className)} data-testid={testId} role="status">
        <LoadingIcon className="alert-icon spin" size={18} aria-hidden="true" />
        <div className="alert-body">
          <p className="state-title">{heading}</p>
          <p className="state-detail">{body}</p>
          <Skeleton className="skeleton--line" />
        </div>
      </div>
    );
  }

  if (state === 'empty') {
    return (
      <EmptyState
        title={heading}
        kind={kind}
        description={body}
        icon={ICON[state]}
        action={action}
        className={className}
        testId={testId}
      />
    );
  }

  return (
    <Alert
      tone={TONE[state]}
      title={heading}
      kind={kind}
      icon={ICON[state]}
      action={action}
      compact={compact}
      className={cn('state-display', `state-display--${state}`, className)}
      testId={testId}
    >
      {body}
    </Alert>
  );
}
