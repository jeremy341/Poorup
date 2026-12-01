import type { ActionOutcome } from '../../lib/types';
import { Alert, type AlertTone } from './Alert';
import { StatusBadge } from './StatusBadge';

interface ActionResultProps {
  outcome: ActionOutcome | null;
  title?: string;
}

// A write can take effect in memory yet fail to persist or fail to reach the audit trail.
// Those are three different claims, so they are reported separately, each with its own words. A write that took
// effect but was not saved is a warning, not a success: a restart can undo it.
export function ActionResult({ outcome, title = 'Result' }: ActionResultProps) {
  if (!outcome) return null;
  const summary = outcome.effective === true ? 'applied' : outcome.effective === false ? 'not applied' : 'unconfirmed';
  const tone: AlertTone = !outcome.success
    ? 'error'
    : outcome.persisted === false || outcome.audited === false ? 'warning' : 'success';
  const badge = (value: boolean | null | undefined, yes: string, no: string, unknown: string) =>
    <StatusBadge state="outcome" label={value === true ? yes : value === false ? no : unknown} tone={value === true ? 'ok' : value === false ? 'warn' : 'unknown'} />;
  return (
    <Alert
      tone={tone}
      title={`${title}: ${summary}`}
      role="status"
      testId="action-result"
      compact
    >
      {outcome.error ? <p>{outcome.error}</p> : null}
      <ul className="action-result-list" aria-label="Write outcome">
        <li>{badge(outcome.effective, 'Effective now', 'Not effective', 'Effect unconfirmed')}</li>
        <li>{badge(outcome.persisted, 'Persisted', 'Not saved: may be lost on restart', 'Persistence unconfirmed')}</li>
        <li>{badge(outcome.audited, 'Audit recorded', 'Audit not recorded', 'Audit unconfirmed')}</li>
      </ul>
    </Alert>
  );
}
