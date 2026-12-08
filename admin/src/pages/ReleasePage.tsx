import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ActionResult } from '../components/ui/ActionResult';
import { Button, buttonClassName } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { cn } from '../components/ui/cn';
import { Field, Input, Textarea } from '../components/ui/Input';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { ResourceNotice } from '../components/ui/ResourceNotice';
import { StatusBadge } from '../components/ui/StatusBadge';
import { api, toApiFailure, type ReleaseChange } from '../lib/api';
import { formatCount, formatUtc, labelForState } from '../lib/format';
import { isOlderThan } from '../lib/freshness';
import type { ActionOutcome } from '../lib/types';
import { dataFrom, useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import { DeniedGate, SkeletonBlock, isDenied, isStaleSnapshot } from './pageStates';
import './desk-pages.css';

interface PendingChange {
  label: string;
  detail: string;
  payload: ReleaseChange;
  destructive: boolean;
}

interface FieldProblem { field: 'releaseId' | 'deadline'; text: string }

const POLL_MS = 15_000;
const maxDrainMs = 14 * 24 * 60 * 60 * 1000;

export function ReleasePage() {
  const status = useAdminResource(api.status, POLL_MS);
  const data = dataFrom(status.result);
  const current = data?.maintenance;
  const backup = data?.health.backup;
  const storage = data?.health.checks.find(check => check.id === 'storage');
  const [releaseId, setReleaseId] = useState('');
  const [message, setMessage] = useState('');
  const [deadline, setDeadline] = useState('');
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ label: string; value: ActionOutcome } | null>(null);
  const submitting = useRef(false);
  // A background refresh never disables a control: that drops focus and swallows key presses. Refresh is shown
  // as busy on the region instead. Writes need a current, successful snapshot and are guarded again on confirm.
  const canWrite = status.result.status === 'success' && !busy;
  const stale = isStaleSnapshot(status.result) || isOlderThan(status.updatedAt, POLL_MS * 2);
  useShellStatus({ iso: status.updatedAt, refreshing: status.refreshing, stale, refresh: status.refresh });

  function prepare(action: 'drain' | 'maintenance' | 'lock' | 'unlock' | 'reopen') {
    if (!canWrite || pending) return;
    setProblem(null);
    if (action === 'unlock') {
      setPending({ label: 'Disable public lockout', detail: 'Remove the public lockout screen without changing the current maintenance mode.', payload: { enabled: false }, destructive: false });
      return;
    }
    if (action === 'reopen') {
      setPending({ label: 'Reopen game', detail: 'Return to normal operation and remove the public lockout.', payload: { enabled: false, reopen: true }, destructive: false });
      return;
    }
    const id = releaseId.trim();
    if (id && !/^[A-Za-z0-9._-]{1,80}$/.test(id)) {
      setProblem({ field: 'releaseId', text: 'Use up to 80 letters, digits, dots, dashes or underscores.' });
      return;
    }
    const details = { ...(id ? { releaseId: id } : {}), ...(message.trim() ? { message: message.trim() } : {}) };
    if (action === 'drain') {
      let utcDeadline: string | undefined;
      if (deadline) {
        const timestamp = Date.parse(deadline);
        const remaining = timestamp - Date.now();
        if (!Number.isFinite(remaining) || remaining <= 0 || remaining > maxDrainMs) {
          setProblem({ field: 'deadline', text: 'Choose a time in the next 14 days, or leave it blank.' });
          return;
        }
        utcDeadline = new Date(timestamp).toISOString();
      }
      setPending({ label: 'Start drain', detail: `Pause new rooms and rounds until you reopen the game. Current rounds continue.${utcDeadline ? ` Deadline: ${formatUtc(utcDeadline)}.` : ''}`, payload: { ...details, mode: 'draining', deadline: utcDeadline }, destructive: true });
    } else if (action === 'maintenance') {
      setPending({ label: 'Enter maintenance', detail: 'Enter maintenance immediately instead of waiting for the drain to finish.', payload: { ...details, mode: 'maintenance' }, destructive: true });
    } else {
      setPending({ label: 'Enable public lockout', detail: 'Show the maintenance screen to visitors. Authorized admins and operators can still sign in.', payload: { ...details, enabled: true }, destructive: true });
    }
  }

  async function confirm() {
    if (!pending || submitting.current) return;
    if (!canWrite) {
      setOutcome({ label: pending.label, value: { success: false, effective: false, error: 'The status is not current. Refresh it before changing the release.' } });
      setPending(null);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setOutcome(null);
    try {
      setOutcome({ label: pending.label, value: await api.changeRelease(pending.payload) });
    } catch (error) {
      const failure = toApiFailure(error);
      // Denied, rate-limited and refused writes did not take effect. Anything else is unconfirmed until the status is re-read.
      const notApplied = failure.kind === 'denied' || failure.kind === 'rate-limited' || failure.kind === 'refused';
      setOutcome({ label: pending.label, value: notApplied
        ? { success: false, effective: false, error: failure.message }
        : { success: false, effective: null, error: `${failure.message} Check the refreshed status before retrying.` } });
    } finally {
      status.refresh();
      setPending(null);
      setBusy(false);
      submitting.current = false;
    }
  }

  const header = (
    <PageHeader title="Release" eyebrow="Changes" description="Drain active games, control public access, and verify release changes."
      meta={current ? <StatusBadge state={current.mode} label={labelForState(current.mode)} tone={current.mode === 'normal' ? 'ok' : current.mode === 'draining' ? 'warn' : 'bad'} /> : undefined} />
  );

  if (isDenied(status.result)) {
    return <div className="page-stack">{header}<DeniedGate refresh={status.refresh} /></div>;
  }

  return (
    <div className={cn('page-stack', stale && 'is-stale')}>
      {header}
      <ResourceNotice result={status.result} refresh={status.refresh} />
      {current ? <>
        <div className="two-column">
          <Panel title="Current state" busy={status.refreshing}
            actions={<Link className={buttonClassName({ variant: 'ghost', size: 'small' })} to="/audit?area=release">View release audit</Link>}>
            <dl className="desk-facts">
              <div><dt>Active rounds</dt><dd>{formatCount(current.activeRounds)}</dd></div>
              <div><dt>Public lockout</dt><dd>{current.lockout ? 'Enabled' : 'Disabled'}</dd></div>
              <div><dt>Release ID</dt><dd>{current.releaseId || 'None'}</dd></div>
              <div><dt>Drain deadline</dt><dd>{current.drainDeadline ? formatUtc(current.drainDeadline) : 'None'}</dd></div>
              <div><dt>Player message</dt><dd>{current.message || 'None'}</dd></div>
              <div><dt>Operator password</dt><dd>{current.operatorPassword ? 'Configured' : 'Not configured'}</dd></div>
            </dl>
          </Panel>
          <Panel title="Backup and storage" busy={status.refreshing}>
            <dl className="desk-facts">
              <div><dt>Backup freshness</dt><dd>{!backup?.configured
                ? <StatusBadge state="unknown" label="Not configured" />
                : backup.fresh === null ? <StatusBadge state="unknown" label="Unknown" />
                  : backup.fresh ? <StatusBadge state="fresh" label="Fresh" /> : <StatusBadge state="stale" label="Stale" />}</dd></div>
              <div><dt>Last backup</dt><dd>{formatUtc(backup?.lastRunAt)}</dd></div>
              <div><dt>Backup failures since start</dt><dd>{formatCount(backup?.failures)}</dd></div>
              <div><dt>Storage</dt><dd>{storage?.detail ?? 'Not reported'}</dd></div>
            </dl>
          </Panel>
        </div>
        <Panel title="Release controls" busy={status.refreshing}
          description="All fields are optional. Changes need a current status snapshot and your confirmation.">
          <div className="release-fields">
            <Field id="release-id" label="Release ID" hint="Letters, digits, dots, dashes or underscores. Up to 80 characters."
              error={problem?.field === 'releaseId' ? problem.text : undefined}>
              <Input id="release-id" maxLength={80} value={releaseId} invalid={problem?.field === 'releaseId'}
                onChange={event => setReleaseId(event.target.value)} />
            </Field>
            <Field id="release-deadline" label="Drain deadline (local time)" hint="Within the next 14 days. Blank for no deadline."
              error={problem?.field === 'deadline' ? problem.text : undefined}>
              <Input id="release-deadline" type="datetime-local" value={deadline} invalid={problem?.field === 'deadline'}
                onChange={event => setDeadline(event.target.value)} />
            </Field>
            <div className="release-message">
              <Field id="release-message" label="Player message" hint={`${message.length} of 240 characters. Shown on the maintenance screen.`}>
                <Textarea id="release-message" rows={2} maxLength={240} value={message} onChange={event => setMessage(event.target.value)} />
              </Field>
            </div>
          </div>
          <div className="release-actions" role="group" aria-label="Release actions">
            <Button variant="danger" disabled={!canWrite || current.mode === 'maintenance'} onClick={() => prepare('drain')}>Start drain</Button>
            <Button variant="danger" disabled={!canWrite || current.mode === 'maintenance'} onClick={() => prepare('maintenance')}>Enter maintenance</Button>
            {current.lockout
              ? <Button variant="secondary" disabled={!canWrite} onClick={() => prepare('unlock')}>Disable public lockout</Button>
              : <Button variant="danger" disabled={!canWrite} onClick={() => prepare('lock')}>Enable public lockout</Button>}
            <Button variant="secondary" disabled={!canWrite || (current.mode === 'normal' && !current.lockout)} onClick={() => prepare('reopen')}>Reopen game</Button>
          </div>
        </Panel>
      </> : status.result.status === 'success' ? null : (
        <div className="two-column" aria-hidden="true">
          <Panel title="Current state"><SkeletonBlock rows={6} /></Panel>
          <Panel title="Backup and storage"><SkeletonBlock rows={4} /></Panel>
        </div>
      )}
      <ActionResult title={outcome?.label} outcome={outcome?.value ?? null} />
      <ConfirmDialog
        open={pending !== null}
        title={pending ? `${pending.label}?` : ''}
        description={pending?.detail}
        destructive={pending?.destructive ?? false}
        confirmLabel={busy ? 'Working…' : pending?.label}
        onCancel={() => { if (!submitting.current) setPending(null); }}
        onConfirm={() => { void confirm(); }}
      />
    </div>
  );
}
