import type { ActionOutcome } from '../../lib/types';
import { Alert, type AlertTone } from './Alert';
import { StatusBadge } from './StatusBadge';

interface ActionResultProps {
  outcome: ActionOutcome | null;
  title?: string;
}

function outcomeLabel(value: boolean | null | undefined): 'yes' | 'no' | 'unknown' {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return 'unknown';
}

const OUTCOME_TONE = { yes: 'ok', no: 'warn', unknown: 'unknown' } as const;
const EFFECT_SUMMARY = { yes: 'applied', no: 'not applied', unknown: 'unconfirmed' };

function outcomeTone(outcome: ActionOutcome): AlertTone {
  if (!outcome.success) return 'error';
  if (outcome.persisted === false || outcome.audited === false) return 'warning';
  return 'success';
}

function OutcomeBadge({ value, labels }: { value: boolean | null | undefined; labels: Record<'yes' | 'no' | 'unknown', string> }) {
  const kind = outcomeLabel(value);
  return <StatusBadge state="outcome" label={labels[kind]} tone={OUTCOME_TONE[kind]} />;
}

// A write can take effect in memory yet fail to persist or fail to reach the audit trail.
// Those are three different claims, so they are reported separately, each with its own words. A write that took
// effect but was not saved is a warning, not a success: a restart can undo it.
export function ActionResult({ outcome, title = 'Result' }: ActionResultProps) {
  if (!outcome) return null;
  const summary = EFFECT_SUMMARY[outcomeLabel(outcome.effective)];
  return (
    <Alert
      tone={outcomeTone(outcome)}
      title={`${title}: ${summary}`}
      role="status"
      testId="action-result"
      compact
    >
      {outcome.error ? <p>{outcome.error}</p> : null}
      <ul className="action-result-list" aria-label="Write outcome">
        <li><OutcomeBadge value={outcome.effective} labels={{ yes: 'Effective now', no: 'Not effective', unknown: 'Effect unconfirmed' }} /></li>
        <li><OutcomeBadge value={outcome.persisted} labels={{ yes: 'Persisted', no: 'Not saved: may be lost on restart', unknown: 'Persistence unconfirmed' }} /></li>
        <li><OutcomeBadge value={outcome.audited} labels={{ yes: 'Audit recorded', no: 'Audit not recorded', unknown: 'Audit unconfirmed' }} /></li>
      </ul>
    </Alert>
  );
}
