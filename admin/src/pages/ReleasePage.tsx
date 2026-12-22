import { useRef, useState } from 'react';
import { Archive, History, Rocket, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';
import { ActionResult } from '../components/ui/ActionResult';
import { Button, buttonClassName } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { cn } from '../components/ui/cn';
import { Field, Input, Textarea } from '../components/ui/Input';
import { DefinitionGrid, Grid, Stack } from '../components/ui/Layout';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { ResourceNotice } from '../components/ui/ResourceNotice';
import { StatusBadge } from '../components/ui/StatusBadge';
import { api, toApiFailure, type ReleaseChange } from '../lib/api';
import { formatCount, formatUtc, labelForState } from '../lib/format';
import { isOlderThan } from '../lib/freshness';
import type { ActionOutcome, OpsStatus } from '../lib/types';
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

type ReleaseAction = 'drain' | 'maintenance' | 'lock' | 'unlock' | 'reopen';
type ReleaseMode = OpsStatus['maintenance']['mode'];
interface ReleaseFields { releaseId: string; message: string; deadline: string }

const RELEASE_TONE = { normal: 'ok', draining: 'warn', maintenance: 'bad' } as const;

const SAFE_CHANGES = {
  unlock: { label: 'Disable public lockout', detail: 'Remove the public lockout screen without changing the current maintenance mode.', payload: { enabled: false }, destructive: false },
  reopen: { label: 'Reopen game', detail: 'Return to normal operation and remove the public lockout.', payload: { enabled: false, reopen: true }, destructive: false },
} satisfies Record<'unlock' | 'reopen', PendingChange>;

function drainDeadline(deadline: string): { value: string | undefined } | { problem: FieldProblem } {
  if (!deadline) return { value: undefined };
  const timestamp = Date.parse(deadline);
  const remaining = timestamp - Date.now();
  if (!Number.isFinite(remaining) || remaining <= 0 || remaining > maxDrainMs) {
    return { problem: { field: 'deadline', text: 'Choose a time in the next 14 days, or leave it blank.' } };
  }
  return { value: new Date(timestamp).toISOString() };
}

type PreparedChange = { pending: PendingChange } | { problem: FieldProblem };
type PublicCopy = { releaseId?: string; message?: string };

function prepareDrain(details: PublicCopy, deadline: string): PreparedChange {
  const parsed = drainDeadline(deadline);
  if ('problem' in parsed) return parsed;
  const date = parsed.value;
  const detail = 'Pause new rooms and rounds until you reopen the game. Current rounds continue.';
  return { pending: { label: 'Start drain', detail: date ? `${detail} Deadline: ${formatUtc(date)}.` : detail,
    payload: { ...details, mode: 'draining', deadline: date }, destructive: true } };
}

function prepareChange(action: ReleaseAction, fields: ReleaseFields): PreparedChange {
  if (action === 'unlock' || action === 'reopen') return { pending: SAFE_CHANGES[action] };
  const id = fields.releaseId.trim();
  if (id && !/^[A-Za-z0-9._-]{1,80}$/.test(id)) {
    return { problem: { field: 'releaseId', text: 'Use up to 80 letters, digits, dots, dashes or underscores.' } };
  }
  const message = fields.message.trim();
  const details = { ...(id ? { releaseId: id } : {}), ...(message ? { message } : {}) };
  if (action === 'drain') return prepareDrain(details, fields.deadline);
  if (action === 'maintenance') {
    return { pending: { label: 'Enter maintenance', detail: 'Enter maintenance immediately instead of waiting for the drain to finish.',
      payload: { ...details, mode: 'maintenance' }, destructive: true } };
  }
  return { pending: { label: 'Enable public lockout', detail: 'Show the maintenance screen to visitors. Authorized admins and operators can still sign in.',
    payload: { ...details, enabled: true }, destructive: true } };
}

function failedWrite(error: unknown): ActionOutcome {
  const failure = toApiFailure(error);
  // These responses mean the write did not take effect; others need a status re-read.
  if (['denied', 'rate-limited', 'refused'].includes(failure.kind)) {
    return { success: false, effective: false, error: failure.message };
  }
  return { success: false, effective: null, error: `${failure.message} Check the refreshed status before retrying.` };
}

function BackupFreshness({ backup }: { backup: OpsStatus['health']['backup'] | undefined }) {
  if (!backup?.configured) return <StatusBadge state="unknown" label="Not configured" />;
  if (backup.fresh === null) return <StatusBadge state="unknown" label="Unknown" />;
  return backup.fresh ? <StatusBadge state="fresh" label="Fresh" /> : <StatusBadge state="stale" label="Stale" />;
}

const HEALTH_LABEL = { healthy: 'Ready', degraded: 'Degraded', down: 'Down' } as const;

function stateTone({ mode, lockout }: OpsStatus['maintenance']) {
  if (mode === 'maintenance') return 'danger';
  return mode === 'draining' || lockout ? 'warning' : 'default';
}

function CurrentState({ data, refreshing }: { data: OpsStatus; refreshing: boolean }) {
  const current = data.maintenance;
  const health = data.health;
  const count = (value: number | null | undefined) => typeof value === 'number' ? formatCount(value) : undefined;
  return (
    <Panel title="Current state" busy={refreshing} icon={ShieldAlert} tone={stateTone(current)}
      actions={<Link className={buttonClassName({ variant: 'ghost', size: 'small' })} to="/audit?area=release">View release audit</Link>}>
      <DefinitionGrid className="release-headline" items={[
        { term: 'Active rounds', value: count(current.activeRounds), detail: 'A drain waits for these.' },
        { term: 'Open rooms', value: count(health.rooms) },
        { term: 'Connections', value: count(health.sockets) },
        { term: 'Readiness', value: health.state ? <StatusBadge state={health.state} label={HEALTH_LABEL[health.state] ?? labelForState(health.state)} /> : undefined },
        { term: 'Public lockout', value: current.lockout ? 'Enabled' : 'Disabled' },
      ]} />
      <DefinitionGrid className="release-details" items={[
        { term: 'Release ID', value: current.releaseId || 'None' },
        { term: 'Drain deadline', value: current.drainDeadline ? formatUtc(current.drainDeadline) : 'None' },
        { term: 'Player message', value: current.message || 'None' },
        { term: 'Operator password', value: current.operatorPassword ? 'Configured' : 'Not configured' },
      ]} />
    </Panel>
  );
}

function BackupPanel({ data, refreshing }: { data: OpsStatus; refreshing: boolean }) {
  const backup = data.health.backup;
  const storage = data.health.checks.find(check => check.id === 'storage');
  return (
    <Panel title="Backup and storage" icon={Archive} busy={refreshing}>
      <DefinitionGrid layout="rows" items={[
        { term: 'Backup freshness', value: <BackupFreshness backup={backup} /> },
        { term: 'Last backup', value: backup?.lastRunAt ? formatUtc(backup.lastRunAt) : undefined },
        { term: 'Backup failures since start', value: typeof backup?.failures === 'number' ? formatCount(backup.failures) : undefined },
        { term: 'Storage', value: storage?.detail },
      ]} />
    </Panel>
  );
}

const loadReleaseAudit = (signal: AbortSignal) => api.audit(100, signal);
const RECENT = 5;

// The last few mode and lockout changes, so an operator sees what was just done before doing more.
function RecentChanges() {
  const { result } = useAdminResource(loadReleaseAudit, 60_000);
  const entries = result.data?.entries.filter(entry => entry.area === 'release').slice(0, RECENT);
  return (
    <Panel title="Recent release changes" icon={History}>
      {entries ? entries.length === 0 ? <p className="subsection-note">No release changes in the fetched audit window.</p> : (
        <ul className="release-history">
          {entries.map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
              <span className="release-history-what">
                {entry.action === 'lockout' ? 'Lockout' : 'Mode'}
                {entry.target && entry.target !== 'unknown' ? `: ${entry.target}` : ''}
              </span>
              <StatusBadge state={entry.outcome === 'failed' ? 'bad' : entry.outcome ?? 'unknown'} label={labelForState(entry.outcome ?? 'unknown')} />
              <span className="release-history-when">{formatUtc(entry.at)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="subsection-note">{result.status === 'failure' ? 'Release history could not be loaded.' : 'Loading history…'}</p>}
    </Panel>
  );
}

interface ReleaseActionProps {
  mode: ReleaseMode;
  lockout: boolean;
  canWrite: boolean;
  prepare: (action: ReleaseAction) => void;
}

function ReleaseActions({ mode, lockout, canWrite, prepare }: ReleaseActionProps) {
  const nothingToReopen = mode === 'normal' && !lockout;
  return (
    <div className="release-actions" role="group" aria-label="Release actions">
      <div className="release-action-group">
        <p className="release-action-title">Take the game down</p>
        <p className="subsection-note">A drain lets current rounds finish. Maintenance starts at once.</p>
        <div className="button-row">
          <Button variant="danger" disabled={!canWrite || mode === 'maintenance'} onClick={() => prepare('drain')}>Start drain</Button>
          <Button variant="danger" disabled={!canWrite || mode === 'maintenance'} onClick={() => prepare('maintenance')}>Enter maintenance</Button>
        </div>
      </div>
      <div className="release-action-group">
        <p className="release-action-title">Public access</p>
        <p className="subsection-note">The lockout screen hides the site from visitors.</p>
        <div className="button-row">
          {lockout
            ? <Button variant="secondary" disabled={!canWrite} onClick={() => prepare('unlock')}>Disable public lockout</Button>
            : <Button variant="danger" disabled={!canWrite} onClick={() => prepare('lock')}>Enable public lockout</Button>}
        </div>
      </div>
      <div className="release-action-group">
        <p className="release-action-title">Return to normal</p>
        <p className="subsection-note">{nothingToReopen ? 'The game is open.' : 'Opens new rooms and removes the lockout.'}</p>
        <div className="button-row">
          <Button variant={nothingToReopen ? 'secondary' : 'primary'} disabled={!canWrite || nothingToReopen} onClick={() => prepare('reopen')}>Reopen game</Button>
        </div>
      </div>
    </div>
  );
}

function ReleaseControls({ fields, problem, refreshing, setReleaseId, setDeadline, setMessage, ...actions }: ReleaseActionProps & {
  fields: ReleaseFields; problem: FieldProblem | null; refreshing: boolean;
  setReleaseId: (value: string) => void; setDeadline: (value: string) => void; setMessage: (value: string) => void;
}) {
  const { releaseId, message, deadline } = fields;
  return (
    <Panel title="Release controls" icon={Rocket} busy={refreshing}
      description="All fields are optional. Changes need a current status snapshot and your confirmation.">
      <fieldset className="form-group">
        <legend>Change details</legend>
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
              <Textarea id="release-message" rows={3} maxLength={240} value={message} onChange={event => setMessage(event.target.value)} />
            </Field>
          </div>
        </div>
      </fieldset>
      <ReleaseActions {...actions} />
    </Panel>
  );
}

export function ReleasePage() {
  const status = useAdminResource(api.status, POLL_MS);
  const data = dataFrom(status.result);
  const current = data?.maintenance;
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

  function prepare(action: ReleaseAction) {
    if (!canWrite || pending) return;
    setProblem(null);
    const change = prepareChange(action, { releaseId, message, deadline });
    if ('problem' in change) setProblem(change.problem);
    else setPending(change.pending);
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
      setOutcome({ label: pending.label, value: failedWrite(error) });
    } finally {
      status.refresh();
      setPending(null);
      setBusy(false);
      submitting.current = false;
    }
  }

  const header = (
    <PageHeader title="Release" eyebrow="Changes" description="Drain active games, control public access, and verify release changes."
      meta={current ? <StatusBadge state={current.mode} label={labelForState(current.mode)} tone={RELEASE_TONE[current.mode] ?? 'bad'} /> : undefined} />
  );

  if (isDenied(status.result)) {
    return <div className="page-stack">{header}<DeniedGate refresh={status.refresh} /></div>;
  }

  return (
    <div className={cn('page-stack', stale && 'is-stale')}>
      {header}
      <ResourceNotice result={status.result} refresh={status.refresh} />
      {current ? <>
        <CurrentState data={data} refreshing={status.refreshing} />
        <ActionResult title={outcome?.label} outcome={outcome?.value ?? null} />
        <Grid layout="main-aside" align="start">
          <ReleaseControls fields={{ releaseId, message, deadline }} problem={problem} refreshing={status.refreshing}
            mode={current.mode} lockout={current.lockout} canWrite={canWrite}
            setReleaseId={setReleaseId} setDeadline={setDeadline} setMessage={setMessage} prepare={prepare} />
          <Stack>
            <BackupPanel data={data} refreshing={status.refreshing} />
            <RecentChanges />
          </Stack>
        </Grid>
      </> : status.result.status === 'success' ? null : (
        <div className="two-column" aria-hidden="true">
          <Panel title="Current state"><SkeletonBlock rows={6} /></Panel>
          <Panel title="Backup and storage"><SkeletonBlock rows={4} /></Panel>
        </div>
      )}
      {current ? null : <ActionResult title={outcome?.label} outcome={outcome?.value ?? null} />}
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
