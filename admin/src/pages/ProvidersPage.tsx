import { useState } from 'react';
import { ApiError, api, request } from '../lib/api';
import { formatCount, formatMs, formatUtc, labelForState } from '../lib/format';
import { Activity, History, KeyRound, Server } from 'lucide-react';
import { isOlderThan } from '../lib/freshness';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import { Alert, type AlertTone } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { cn } from '../components/ui/cn';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DataTable, type Column } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { Field, Input, Select } from '../components/ui/Input';
import { DefinitionGrid, Grid, type Definition } from '../components/ui/Layout';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { ResourceNotice } from '../components/ui/ResourceNotice';
import { StateDisplay } from '../components/ui/StateDisplay';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DeniedGate, SkeletonBlock, isDenied, isStaleSnapshot } from './pageStates';
import { blockReason, emptyProviderForm, profileBody } from './providerHelpers';
import type { OpsAudit } from '../lib/types';
import type { ProviderForm, ProviderHealth, ProviderProfile, ProviderStorage } from './providerHelpers';
import './providers.css';
import './desk-pages.css';

interface ProviderResponse { providers: ProviderProfile[]; active: ProviderProfile | null; provider?: ProviderHealth | null; storage?: ProviderStorage | null }
interface ProviderTest { ok: boolean; reason?: string }
interface WriteResponse { audited?: boolean; test?: ProviderTest }
interface ProviderAudit { area?: string; action?: string; target?: string; outcome?: string; at?: string; timestamp?: string }
type ConfirmAction = 'activate' | 'delete';
type ProviderAction = 'test' | ConfirmAction;
interface Confirmation { action: ConfirmAction; profile: ProviderProfile }
interface WriteKind { label: string; test?: boolean }
interface Notice { tone: AlertTone; text: string }
const POLL_MS = 30_000;
const loadProviders = (signal: AbortSignal) => request<ProviderResponse>('/admin/ai/providers', { signal });
const loadAudit = (signal: AbortSignal) => api.audit(100, signal);

// A test answer is reported as what it measured, never as a generic "completed".
function testSentence(test: ProviderTest | undefined): string | null {
  if (!test) return null;
  return test.ok ? 'Test passed' : `Test failed: ${test.reason || 'no reason reported'}`;
}

function testFrom(payload: Record<string, unknown> | undefined): ProviderTest | undefined {
  const test = payload?.test;
  return test && typeof test === 'object' && typeof (test as ProviderTest).ok === 'boolean' ? test as ProviderTest : undefined;
}

// A refused write did not take effect; a failed test answers with its measured reason. Anything else is unconfirmed.
function describeFailure(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === 'refused') return `Not applied: ${error.message}`;
    const test = testFrom(error.payload);
    if (test) return testSentence(test) ?? 'Test failed.';
  }
  return 'Action failed or could not be confirmed. Refresh and check the audit history before retrying.';
}

function lastTestText(profile: ProviderProfile): string {
  const test = profile.lastTest;
  if (!test) return 'Not tested';
  const reason = test.ok || !test.reason ? null : test.reason;
  const facts = [test.testedAt ? formatUtc(test.testedAt) : null, typeof test.latencyMs === 'number' ? formatMs(test.latencyMs) : null, reason];
  return [test.ok ? 'Passed' : 'Failed', ...facts.filter(Boolean)].join(' · ');
}

const protocolLabel = (profile: ProviderProfile): string => profile.detectedProtocol && profile.detectedProtocol !== profile.protocol
  ? `${profile.protocol} (detected ${profile.detectedProtocol})` : profile.protocol;

const stamp = (value: string | null | undefined): string | undefined => value ? formatUtc(value) : undefined;
const tally = (value: number | undefined): string | undefined => typeof value === 'number' ? formatCount(value) : undefined;

const HEALTH_TONES: Record<string, 'ok' | 'warn' | 'bad' | 'unknown'> = {
  healthy: 'ok', degraded: 'warn', open: 'bad', 'quota-exhausted': 'bad', unconfigured: 'unknown', unknown: 'unknown',
};

function HealthBadge({ state }: { state: string }) {
  const label = state === 'open' ? 'Circuit open' : labelForState(state);
  return <StatusBadge state={state} tone={HEALTH_TONES[state] ?? 'warn'} label={label} />;
}

function storageText(storage: ProviderStorage | null | undefined): string | undefined {
  if (!storage || typeof storage.persistent !== 'boolean') return undefined;
  if (!storage.persistent) return 'In memory only; lost on restart';
  return storage.encrypted ? 'Saved on disk, keys encrypted' : 'Saved on disk, keys not encrypted';
}

const auditColumns: Column<ProviderAudit & { rowKey: string }>[] = [
  { key: 'time', header: 'Time (UTC)', render: row => formatUtc(row.at ?? row.timestamp) },
  { key: 'action', header: 'Action', render: row => labelForState(row.action ?? 'action') },
  { key: 'target', header: 'Profile', render: row => row.target && row.target !== 'unknown' ? row.target : <span className="reading-missing">Not recorded</span> },
  { key: 'outcome', header: 'Recorded outcome', render: row => <StatusBadge state={row.outcome === 'failed' ? 'bad' : row.outcome ?? 'unknown'} label={labelForState(row.outcome ?? 'unknown')} /> },
];

function writeNotice(result: WriteResponse, kind: WriteKind): { notice: Notice; success: boolean } {
  const sentence = testSentence(result.test);
  if (result.test && !result.test.ok) return { notice: { tone: 'error', text: sentence ?? 'Test failed.' }, success: false };
  if (kind.test) {
    return sentence
      ? { notice: { tone: 'success', text: sentence }, success: true }
      : { notice: { tone: 'warning', text: 'Test finished, but the server reported no result.' }, success: false };
  }
  const audited = result.audited !== false;
  const saved = audited ? `${kind.label}.` : `${kind.label}, but its audit entry could not be saved.`;
  return { notice: { tone: audited ? 'success' : 'warning', text: sentence ? `${saved} ${sentence}.` : saved }, success: true };
}

const PROVIDER_ACTIONS = {
  test: { suffix: '/test', method: 'POST', kind: { label: 'Test', test: true }, body: {} },
  activate: { suffix: '/activate', method: 'POST', kind: { label: 'Activated' }, body: {} },
  delete: { suffix: '', method: 'DELETE', kind: { label: 'Deleted' }, body: undefined },
} as const;

const CONFIRM_ACTIONS = [
  { action: 'activate', label: 'Activate', variant: 'secondary' },
  { action: 'delete', label: 'Delete', variant: 'danger' },
] as const;

interface ProviderListOptions {
  activeId: string | null;
  busy: boolean;
  onReset: () => void;
  onEdit: (profile: ProviderProfile) => void;
  onTest: (profile: ProviderProfile) => void;
  onConfirm: (confirmation: Confirmation) => void;
}

function ProviderAuditNotice({ health }: { health: OpsAudit['health'] }) {
  if (!health || health.state === 'ok') return null;
  const unavailable = ['unreadable', 'corrupt'].includes(health.state);
  return <StateDisplay state={unavailable ? 'unavailable' : 'partial'}
    title={`Audit trail is ${labelForState(health.state).toLowerCase()}`} detail="History may be incomplete." />;
}

function ProviderKeyField({ configured, value, onChange }: { configured: boolean; value: string; onChange: (value: string) => void }) {
  return (
    <Field id="provider-key" label="API key"
      hint={configured ? 'Leave blank to keep the existing key. A stored key is never shown.' : 'Stored on the server. It is never shown again after saving.'}>
      <Input id="provider-key" type="password" autoComplete="new-password" value={value}
        placeholder={configured ? 'Leave blank to keep existing key' : 'Enter server-side key'}
        onChange={event => onChange(event.target.value)} />
    </Field>
  );
}

function activeKeyLabel(active: ProviderProfile | null): string {
  if (!active) return 'No active key';
  return active.keyConfigured ? 'Configured · write-only' : 'Not configured';
}

// What the active connection is, then what it has done since this process started.
function activeFacts(data: ProviderResponse): Definition[] {
  const { active, provider } = data;
  const storage = { term: 'Profile storage', value: storageText(data.storage) };
  if (!active) {
    return [
      { term: 'Profile', value: 'None' },
      { term: 'Health', value: <span className="reading-missing">Not active</span> },
      { term: 'Key', value: activeKeyLabel(active) },
      storage,
    ];
  }
  return [
    { term: 'Profile', value: active.label },
    { term: 'Health', value: <HealthBadge state={provider?.state ?? 'unknown'} /> },
    { term: 'Model', value: active.model },
    { term: 'Protocol', value: active.protocol ? protocolLabel(active) : undefined },
    { term: 'Base URL', value: active.baseUrl || undefined },
    { term: 'Key', value: activeKeyLabel(active) },
    { term: 'Source', value: active.source === 'environment' ? 'Server environment' : active.source ? 'Saved profile' : undefined },
    storage,
  ];
}

function runtimeFacts(provider: ProviderHealth): Definition[] {
  const failure = provider.lastFailure;
  return [
    { term: 'AI calls', value: tally(provider.aiCalls) },
    { term: 'Fallbacks to house bot', value: tally(provider.fallbackCount) },
    { term: 'Failure streak', value: tally(provider.failureStreak) },
    { term: 'Last failure', value: failure ? failure.reason ?? 'Not recorded' : provider.failureStreak === 0 ? 'None' : undefined,
      detail: failure?.at ? formatUtc(failure.at) : undefined },
  ];
}

function ActiveProviderPanel({ data, refreshing }: { data: ProviderResponse | undefined; refreshing: boolean }) {
  const runtime = data?.active && typeof data.provider?.aiCalls === 'number' ? data.provider : null;
  return (
    <Panel title="Active provider" icon={Server} busy={refreshing} tone={data?.active ? 'accent' : 'default'}
      description="The connection new AI decisions use.">
      {data ? <>
        <DefinitionGrid items={activeFacts(data)} />
        {runtime ? (
          <div className="subsection provider-runtime">
            <h3 className="subsection-title"><Activity size={14} aria-hidden="true" /> Since server start</h3>
            <DefinitionGrid items={runtimeFacts(runtime)} />
          </div>
        ) : null}
      </> : <SkeletonBlock rows={4} height={18} />}
    </Panel>
  );
}

function ProviderProfiles({ data, refreshing, ...options }: ProviderListOptions & { data: ProviderResponse | undefined; refreshing: boolean }) {
  return (
    <Panel title="Profiles" icon={KeyRound} busy={refreshing} actions={<Button variant="secondary" size="small" onClick={options.onReset} disabled={options.busy}>New profile</Button>}>
      {data ? (
        data.providers.length === 0 ? (
          <EmptyState title="No provider profiles configured" description="Create a profile with the form. Its key is stored on the server and is never shown again." />
        ) : (
          <ul className="provider-list">
            {data.providers.map(profile => <ProviderListItem key={profile.id} profile={profile} options={options} />)}
          </ul>
        )
      ) : <SkeletonBlock rows={3} />}
    </Panel>
  );
}

function TestBadge({ profile }: { profile: ProviderProfile }) {
  if (!profile.lastTest) return <StatusBadge state="unknown" label="Not tested" />;
  return profile.lastTest.ok ? <StatusBadge state="ok" label="Test passed" /> : <StatusBadge state="bad" label="Test failed" />;
}

function ProviderListItem({ profile, options }: { profile: ProviderProfile; options: ProviderListOptions }) {
  const { activeId, busy, onEdit, onTest, onConfirm } = options;
  const actions = CONFIRM_ACTIONS.map(item => ({ ...item, reason: blockReason(item.action, profile, activeId) }));
  // One explanation per profile even if the same reason applies to both actions.
  const reasons = [...new Set(actions.map(item => item.reason).filter(Boolean))];
  return (
    <li className="provider-item" key={profile.id}>
      <div className="provider-item-head">
        <h3 className="provider-name">{profile.label}</h3>
        {activeId === profile.id ? <Badge tone="accent">Active</Badge> : null}
        {profile.readOnly ? <Badge>Read-only</Badge> : null}
        <TestBadge profile={profile} />
      </div>
      <DefinitionGrid items={[
        { term: 'Model', value: profile.model },
        { term: 'Protocol', value: protocolLabel(profile) },
        { term: 'Base URL', value: profile.baseUrl || undefined },
        { term: 'API key', value: profile.keyConfigured ? 'Key stored on server' : 'No key' },
        { term: 'Timeout', value: formatMs(profile.timeoutMs) },
        { term: 'Decisions per game', value: tally(profile.maxDecisionsPerGame) },
        { term: 'Last test', value: lastTestText(profile) },
        { term: 'Updated', value: stamp(profile.updatedAt) },
      ]} />
      <div className="provider-actions" role="group" aria-label={`Actions for ${profile.label}`}>
        <Button variant="secondary" size="small" disabled={busy} onClick={() => onEdit(profile)}>View / edit</Button>
        <Button variant="secondary" size="small" disabled={busy || profile.readOnly} onClick={() => onTest(profile)}>Test</Button>
        {actions.map(({ action, reason, label, variant }) => (
          <Button
            key={action}
            variant={variant}
            size="small"
            className={action === 'delete' ? 'provider-delete' : undefined}
            disabled={busy || !!reason}
            aria-label={`${label} ${profile.label}`}
            aria-describedby={reason ? `provider-${profile.id}-reason` : undefined}
            onClick={() => onConfirm({ action, profile })}
          >
            {label}
          </Button>
        ))}
      </div>
      {reasons.length ? <p className="provider-reason" id={`provider-${profile.id}-reason`}>{reasons.join(' ')}</p> : null}
    </li>
  );
}

const PROTOCOL_OPTIONS = [
  { value: 'auto', label: 'Auto detect' },
  { value: 'chat', label: 'Chat completions' },
  { value: 'responses', label: 'Responses' },
];

function ProviderEditor({ form, current, selected, busy, onSave, onReset, update }: {
  form: ProviderForm; current: ProviderProfile | undefined; selected: string | null; busy: boolean;
  onSave: () => void; onReset: () => void; update: (field: keyof ProviderForm, value: string) => void;
}) {
  const formTitle = selected ? `Edit ${current?.label ?? 'profile'}` : 'New profile';
  return (
    <Panel title={formTitle} busy={busy} description={current?.readOnly ? 'This environment profile is read-only.' : 'Active connection edits are tested by the server before applying.'}>
      <form className="provider-form" onSubmit={event => { event.preventDefault(); onSave(); }}>
        <fieldset className="provider-fieldset" disabled={busy || !!current?.readOnly || (!!selected && !current)}>
          <legend className="sr-only">{formTitle}</legend>
          <fieldset className="form-group">
            <legend>Connection</legend>
            <div className="form-grid">
              <Field id="provider-label" label="Profile name">
                <Input id="provider-label" required value={form.label} onChange={event => update('label', event.target.value)} />
              </Field>
              <Field id="provider-base-url" label="Base URL">
                <Input id="provider-base-url" type="url" required value={form.baseUrl} onChange={event => update('baseUrl', event.target.value)} />
              </Field>
              <Field id="provider-model" label="Model">
                <Input id="provider-model" required value={form.model} onChange={event => update('model', event.target.value)} />
              </Field>
              <Field id="provider-protocol" label="Protocol">
                <Select id="provider-protocol" value={form.protocol} onValueChange={next => update('protocol', next)} options={PROTOCOL_OPTIONS} />
              </Field>
            </div>
          </fieldset>
          <fieldset className="form-group">
            <legend>Limits</legend>
            <div className="form-grid">
              <Field id="provider-timeout" label="Timeout (ms)" hint="Between 1,000 and 60,000 ms.">
                <Input id="provider-timeout" type="number" min={1000} max={60000} required value={form.timeoutMs} onChange={event => update('timeoutMs', event.target.value)} />
              </Field>
              <Field id="provider-cap" label="Decision cap per game" hint="Between 1 and 10,000 decisions.">
                <Input id="provider-cap" type="number" min={1} max={10000} required value={form.maxDecisionsPerGame} onChange={event => update('maxDecisionsPerGame', event.target.value)} />
              </Field>
            </div>
          </fieldset>
          <fieldset className="form-group">
            <legend>Secret</legend>
            <ProviderKeyField configured={Boolean(current?.keyConfigured)} value={form.apiKey} onChange={value => update('apiKey', value)} />
          </fieldset>
          <div className="form-actions">
            {selected ? <Button variant="ghost" onClick={onReset}>Cancel</Button> : null}
            <Button variant="primary" type="submit">{selected ? 'Save changes' : 'Create profile'}</Button>
          </div>
        </fieldset>
      </form>
    </Panel>
  );
}

function ProviderAuditPanel({ audit }: { audit: ReturnType<typeof useAdminResource<OpsAudit>> }) {
  return (
    <Panel title="Provider audit history" icon={History} description="Recent provider actions from the fetched audit window." busy={audit.refreshing}>
      <ResourceNotice result={audit.result} refresh={audit.refresh} />
      {audit.result.data ? <>
        <ProviderAuditNotice health={audit.result.data.health} />
        <DataTable
          caption="Provider audit entries"
          dense
          columns={auditColumns}
          rows={audit.result.data.entries.filter(entry => entry.area === 'provider').map((entry, index) => ({ ...entry, rowKey: String(index) }))}
          rowKey={row => row.rowKey}
          emptyState={<StateDisplay state="empty" title="No provider actions in the window" detail="The fetched audit window has no provider entries." />}
        />
      </> : audit.result.status === 'loading' ? <SkeletonBlock rows={2} /> : null}
    </Panel>
  );
}

function ProviderConfirmation({ confirmation, busy, cancel, confirm }: {
  confirmation: Confirmation | null; busy: boolean; cancel: () => void; confirm: (confirmation: Confirmation) => void;
}) {
  const deleting = confirmation?.action === 'delete';
  return (
    <ConfirmDialog
      open={!!confirmation}
      title={deleting ? 'Delete provider?' : 'Activate provider?'}
      description={deleting ? `Delete ${confirmation?.profile.label}?` : `New AI decisions will use ${confirmation?.profile.label ?? 'this profile'}.`}
      confirmLabel={deleting ? 'Delete' : 'Activate'}
      destructive={deleting}
      busy={busy}
      onCancel={() => { if (!busy) cancel(); }}
      onConfirm={() => { if (confirmation) confirm(confirmation); }}
    />
  );
}

function useProviderWriter(refreshProviders: () => void, refreshAudit: () => void) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  // Returns true only when the write took effect and any test it ran passed.
  async function perform(path: string, method: 'POST' | 'PATCH' | 'DELETE', kind: WriteKind, body?: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setNotice(null);
    try {
      const result = await request<WriteResponse>(path, { method, ...(body ? { body } : {}), timeoutMs: 65_000 });
      const { notice, success } = writeNotice(result, kind);
      setNotice(notice);
      return success;
    } catch (error) {
      setNotice({ tone: 'error', text: describeFailure(error) });
      return false;
    } finally {
      setBusy(false);
      refreshProviders();
      refreshAudit();
    }
  }
  return { busy, notice, perform, clearNotice: () => setNotice(null) };
}

function canRun(action: ProviderAction, profile: ProviderProfile, activeId: string | null): boolean {
  if (profile.readOnly) return false;
  return action === 'test' || !blockReason(action, profile, activeId);
}

function providerSaveTarget(selected: string | null, current: ProviderProfile | undefined) {
  if (!selected) return { path: '/admin/ai/providers', method: 'POST' } as const;
  if (!current || current.readOnly) return null;
  return { path: `/admin/ai/providers/${encodeURIComponent(selected)}`, method: 'PATCH' } as const;
}

interface EditorOptions {
  data: ProviderResponse | undefined;
  writer: ReturnType<typeof useProviderWriter>;
}

function useProviderEditor({ data, writer }: EditorOptions) {
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<ProviderForm>(emptyProviderForm);
  const activeId = data?.active?.id ?? null;
  const current = data?.providers.find(profile => profile.id === selected);

  function edit(profile: ProviderProfile) {
    setSelected(profile.id);
    setForm({ label: profile.label, baseUrl: profile.baseUrl, model: profile.model, protocol: profile.protocol, timeoutMs: String(profile.timeoutMs), maxDecisionsPerGame: String(profile.maxDecisionsPerGame), apiKey: '' });
    writer.clearNotice();
  }
  function reset() { setSelected(null); setForm(emptyProviderForm()); }
  function update(field: keyof ProviderForm, value: string) { setForm(previous => ({ ...previous, [field]: value })); }

  async function save() {
    const target = providerSaveTarget(selected, current);
    if (!target) return;
    const success = await writer.perform(target.path, target.method, { label: 'Saved' }, profileBody(form));
    setForm(previous => ({ ...previous, apiKey: '' }));
    if (success) reset();
  }
  return { form, current, selected, activeId, edit, reset, update, save };
}

function useProviderActions(editor: ReturnType<typeof useProviderEditor>, perform: ReturnType<typeof useProviderWriter>['perform']) {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  async function run(action: ProviderAction, profile: ProviderProfile) {
    if (!canRun(action, profile, editor.activeId)) return;
    const { suffix, method, kind, body } = PROVIDER_ACTIONS[action];
    const path = `/admin/ai/providers/${encodeURIComponent(profile.id)}${suffix}`;
    const success = await perform(path, method, kind, body);
    if (success && action === 'delete' && editor.selected === profile.id) editor.reset();
    setConfirmation(null);
  }

  return { run, confirmation, setConfirmation };
}

export function ProvidersPage() {
  const providers = useAdminResource(loadProviders, POLL_MS);
  const audit = useAdminResource(loadAudit, 60_000);
  const data = providers.result.data;
  const stale = isStaleSnapshot(providers.result) || isOlderThan(providers.updatedAt, POLL_MS * 2);
  useShellStatus({ iso: providers.updatedAt, refreshing: providers.refreshing, stale, refresh: providers.refresh });
  const writer = useProviderWriter(providers.refresh, audit.refresh);
  const { notice, busy } = writer;
  const editor = useProviderEditor({ data, writer });
  const { form, current, selected, activeId, edit, reset, update, save } = editor;
  const { run, confirmation, setConfirmation } = useProviderActions(editor, writer.perform);

  if (isDenied(providers.result)) {
    return <div className="page-stack">
      <PageHeader eyebrow="Bots & AI" title="Provider settings" description="Manage server-side AI connections. Keys are write-only." />
      <DeniedGate refresh={providers.refresh} />
    </div>;
  }

  return <div className={cn('page-stack', stale && 'is-stale')}>
    <PageHeader eyebrow="Bots & AI" title="Provider settings" description="Manage server-side AI connections. Keys are write-only." />
    <ResourceNotice result={providers.result} refresh={providers.refresh} />
    {notice ? <Alert tone={notice.tone} role="status" title={notice.text} testId="provider-notice" /> : null}

    <ActiveProviderPanel data={data} refreshing={providers.refreshing} />

    <Grid layout="main-aside" align="start">
      <ProviderProfiles data={data} activeId={activeId} refreshing={providers.refreshing} busy={busy}
        onReset={reset} onEdit={edit} onTest={profile => void run('test', profile)} onConfirm={setConfirmation} />

      <ProviderEditor form={form} current={current} selected={selected} busy={busy}
        onSave={() => void save()} onReset={reset} update={update} />
    </Grid>

    <ProviderAuditPanel audit={audit} />

    <ProviderConfirmation confirmation={confirmation} busy={busy}
      cancel={() => setConfirmation(null)} confirm={({ action, profile }) => void run(action, profile)} />
  </div>;
}
