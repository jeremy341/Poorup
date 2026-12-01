import { useState } from 'react';
import { ApiError, api, request } from '../lib/api';
import { formatMs, formatUtc, labelForState } from '../lib/format';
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
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { ResourceNotice } from '../components/ui/ResourceNotice';
import { StateDisplay } from '../components/ui/StateDisplay';
import { DeniedGate, SkeletonBlock, isDenied, isStaleSnapshot } from './pageStates';
import { blockReason, emptyProviderForm, profileBody } from './providerHelpers';
import type { ProviderForm, ProviderProfile } from './providerHelpers';
import './providers.css';
import './desk-pages.css';

interface ProviderResponse { providers: ProviderProfile[]; active: ProviderProfile | null; provider?: { state?: string } | null }
interface ProviderTest { ok: boolean; reason?: string }
interface WriteResponse { audited?: boolean; test?: ProviderTest }
interface ProviderAudit { area?: string; action?: string; outcome?: string; at?: string; timestamp?: string }
type ProviderAction = 'test' | 'activate' | 'delete';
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
  const reason = test.ok || !test.reason ? '' : ` · ${test.reason}`;
  return `${test.ok ? 'Passed' : 'Failed'} · ${formatUtc(test.testedAt)} · ${formatMs(test.latencyMs)}${reason}`;
}

const auditColumns: Column<ProviderAudit & { rowKey: string }>[] = [
  { key: 'time', header: 'Time (UTC)', render: row => formatUtc(row.at ?? row.timestamp) },
  { key: 'action', header: 'Action', render: row => labelForState(row.action ?? 'action') },
  { key: 'outcome', header: 'Recorded outcome', render: row => labelForState(row.outcome ?? 'unknown') },
];

export function ProvidersPage() {
  const providers = useAdminResource(loadProviders, POLL_MS);
  const audit = useAdminResource(loadAudit, 60_000);
  const data = providers.result.data;
  const stale = isStaleSnapshot(providers.result) || isOlderThan(providers.updatedAt, POLL_MS * 2);
  useShellStatus({ iso: providers.updatedAt, refreshing: providers.refreshing, stale, refresh: providers.refresh });
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<ProviderForm>(emptyProviderForm);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmation, setConfirmation] = useState<{ action: 'activate' | 'delete'; profile: ProviderProfile } | null>(null);
  const activeId = data?.active?.id ?? null;
  const current = data?.providers.find(profile => profile.id === selected);

  function edit(profile: ProviderProfile) {
    setSelected(profile.id);
    setForm({ label: profile.label, baseUrl: profile.baseUrl, model: profile.model, protocol: profile.protocol, timeoutMs: String(profile.timeoutMs), maxDecisionsPerGame: String(profile.maxDecisionsPerGame), apiKey: '' });
    setNotice(null);
  }
  function reset() { setSelected(null); setForm(emptyProviderForm()); }
  function update(field: keyof ProviderForm, value: string) { setForm(previous => ({ ...previous, [field]: value })); }

  // Returns true only when the write took effect and any test it ran passed.
  async function perform(path: string, method: 'POST' | 'PATCH' | 'DELETE', kind: WriteKind, body?: Record<string, unknown>): Promise<boolean> {
    setBusy(true); setNotice(null);
    try {
      const result = await request<WriteResponse>(path, { method, ...(body ? { body } : {}), timeoutMs: 65_000 });
      const sentence = testSentence(result.test);
      if (result.test && !result.test.ok) { setNotice({ tone: 'error', text: sentence ?? 'Test failed.' }); return false; }
      if (kind.test) {
        setNotice(sentence
          ? { tone: 'success', text: sentence }
          : { tone: 'warning', text: 'Test finished, but the server reported no result.' });
        return sentence !== null;
      }
      const saved = result.audited === false ? `${kind.label}, but its audit entry could not be saved.` : `${kind.label}.`;
      setNotice({ tone: result.audited === false ? 'warning' : 'success', text: sentence ? `${saved} ${sentence}.` : saved });
      return true;
    } catch (error) {
      setNotice({ tone: 'error', text: describeFailure(error) });
      return false;
    } finally {
      setBusy(false);
      providers.refresh();
      audit.refresh();
    }
  }
  async function save() {
    if (selected && (!current || current.readOnly)) return;
    const success = await perform(selected ? `/admin/ai/providers/${encodeURIComponent(selected)}` : '/admin/ai/providers', selected ? 'PATCH' : 'POST', { label: 'Saved' }, profileBody(form));
    setForm(previous => ({ ...previous, apiKey: '' }));
    if (success) reset();
  }
  async function run(action: ProviderAction, profile: ProviderProfile) {
    if (profile.readOnly || (action !== 'test' && blockReason(action, profile, activeId))) return;
    const path = `/admin/ai/providers/${encodeURIComponent(profile.id)}${action === 'delete' ? '' : `/${action}`}`;
    const kind: WriteKind = action === 'test' ? { label: 'Test', test: true } : { label: action === 'delete' ? 'Deleted' : 'Activated' };
    const success = await perform(path, action === 'delete' ? 'DELETE' : 'POST', kind, action === 'delete' ? undefined : {});
    if (success && action === 'delete' && selected === profile.id) reset();
    setConfirmation(null);
  }

  if (isDenied(providers.result)) {
    return <div className="page-stack">
      <PageHeader eyebrow="Bots & AI" title="Provider settings" description="Manage server-side AI connections. Keys are write-only." />
      <DeniedGate refresh={providers.refresh} />
    </div>;
  }

  const formTitle = selected ? `Edit ${current?.label ?? 'profile'}` : 'New profile';
  return <div className={cn('page-stack', stale && 'is-stale')}>
    <PageHeader eyebrow="Bots & AI" title="Provider settings" description="Manage server-side AI connections. Keys are write-only." />
    <ResourceNotice result={providers.result} refresh={providers.refresh} />
    {notice ? <Alert tone={notice.tone} role="status" title={notice.text} testId="provider-notice" /> : null}

    <Panel title="Active provider" busy={providers.refreshing}>
      {data ? (
        <dl className="desk-facts">
          <div><dt>Profile</dt><dd>{data.active?.label ?? 'None'}</dd></div>
          {data.active ? (
            <div><dt>Health</dt><dd>{labelForState(data.provider?.state ?? 'unknown')}</dd></div>
          ) : (
            <div><dt>Health</dt><dd className="reading-missing">Not active</dd></div>
          )}
          <div><dt>Model</dt><dd>{data.active?.model ?? '—'}</dd></div>
          <div><dt>Key</dt><dd>{data.active ? (data.active.keyConfigured ? 'Configured · write-only' : 'Not configured') : 'No active key'}</dd></div>
        </dl>
      ) : <SkeletonBlock rows={4} height={18} />}
    </Panel>

    <Panel title="Profiles" busy={providers.refreshing} actions={<Button variant="secondary" size="small" onClick={reset} disabled={busy}>New profile</Button>}>
      {data ? (
        data.providers.length === 0 ? (
          <EmptyState title="No provider profiles configured" description="Create a profile below. Its key is stored on the server and is never shown again." />
        ) : (
          <ul className="provider-list">
            {data.providers.map(profile => {
              const actions = (['activate', 'delete'] as const).map(action => ({ action, reason: blockReason(action, profile, activeId) }));
              // One explanation per profile: the same reason can apply to both actions, so it is shown once.
              const reasons = [...new Set(actions.map(item => item.reason).filter(Boolean))];
              return (
                <li className="provider-item" key={profile.id}>
                  <div className="provider-item-head">
                    <strong className="provider-name">{profile.label}</strong>
                    {activeId === profile.id ? <Badge tone="success">Active</Badge> : null}
                    {profile.readOnly ? <Badge>Read-only</Badge> : null}
                  </div>
                  <p className="provider-detail">{profile.model} · {profile.detectedProtocol || profile.protocol} · {profile.keyConfigured ? 'Key stored on server' : 'No key'}</p>
                  <p className="provider-detail">Last test: {lastTestText(profile)}</p>
                  <div className="provider-actions" role="group" aria-label={`Actions for ${profile.label}`}>
                    <Button variant="secondary" size="small" disabled={busy} onClick={() => edit(profile)}>View / edit</Button>
                    <Button variant="secondary" size="small" disabled={busy || profile.readOnly} onClick={() => void run('test', profile)}>Test</Button>
                    {actions.map(({ action, reason }) => (
                      <Button
                        key={action}
                        variant={action === 'delete' ? 'danger' : 'secondary'}
                        size="small"
                        disabled={busy || !!reason}
                        aria-label={`${action === 'activate' ? 'Activate' : 'Delete'} ${profile.label}`}
                        aria-describedby={reason ? `provider-${profile.id}-reason` : undefined}
                        onClick={() => setConfirmation({ action, profile })}
                      >
                        {action === 'activate' ? 'Activate' : 'Delete'}
                      </Button>
                    ))}
                  </div>
                  {reasons.length ? <p className="provider-reason" id={`provider-${profile.id}-reason`}>{reasons.join(' ')}</p> : null}
                </li>
              );
            })}
          </ul>
        )
      ) : <SkeletonBlock rows={3} />}
    </Panel>

    <Panel title={formTitle} busy={busy} description={current?.readOnly ? 'This environment profile is read-only.' : 'Active connection edits are tested by the server before applying.'}>
      <form className="provider-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        <fieldset className="provider-fieldset" disabled={busy || !!current?.readOnly || (!!selected && !current)}>
          <legend className="sr-only">{formTitle}</legend>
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
              <Select id="provider-protocol" value={form.protocol} onChange={event => update('protocol', event.target.value)}>
                <option value="auto">Auto detect</option>
                <option value="chat">Chat completions</option>
                <option value="responses">Responses</option>
              </Select>
            </Field>
            <Field id="provider-timeout" label="Timeout (ms)" hint="Between 1,000 and 60,000 ms.">
              <Input id="provider-timeout" type="number" min={1000} max={60000} required value={form.timeoutMs} onChange={event => update('timeoutMs', event.target.value)} />
            </Field>
            <Field id="provider-cap" label="Decision cap per game" hint="Between 1 and 10,000 decisions.">
              <Input id="provider-cap" type="number" min={1} max={10000} required value={form.maxDecisionsPerGame} onChange={event => update('maxDecisionsPerGame', event.target.value)} />
            </Field>
            <Field
              id="provider-key"
              label="API key"
              hint={current?.keyConfigured ? 'Leave blank to keep the existing key. A stored key is never shown.' : 'Stored on the server. It is never shown again after saving.'}
            >
              <Input id="provider-key" type="password" autoComplete="new-password" value={form.apiKey}
                placeholder={current?.keyConfigured ? 'Leave blank to keep existing key' : 'Enter server-side key'}
                onChange={event => update('apiKey', event.target.value)} />
            </Field>
          </div>
          <div className="form-actions">
            {selected ? <Button variant="ghost" onClick={reset}>Cancel</Button> : null}
            <Button variant="primary" type="submit">{selected ? 'Save changes' : 'Create profile'}</Button>
          </div>
        </fieldset>
      </form>
    </Panel>

    <Panel title="Provider audit history" description="Recent provider actions from the fetched audit window." busy={audit.refreshing}>
      <ResourceNotice result={audit.result} refresh={audit.refresh} />
      {audit.result.data ? <>
        {audit.result.data.health && audit.result.data.health.state !== 'ok' ? (
          <StateDisplay
            state={audit.result.data.health.state === 'unreadable' || audit.result.data.health.state === 'corrupt' ? 'unavailable' : 'partial'}
            title={`Audit trail is ${labelForState(audit.result.data.health.state).toLowerCase()}`}
            detail="History may be incomplete."
          />
        ) : null}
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

    <ConfirmDialog
      open={!!confirmation}
      title={confirmation?.action === 'delete' ? 'Delete provider?' : 'Activate provider?'}
      description={confirmation?.action === 'delete' ? `Delete ${confirmation.profile.label}?` : `New AI decisions will use ${confirmation?.profile.label ?? 'this profile'}.`}
      confirmLabel={confirmation?.action === 'delete' ? 'Delete' : 'Activate'}
      destructive={confirmation?.action === 'delete'}
      busy={busy}
      onCancel={() => { if (!busy) setConfirmation(null); }}
      onConfirm={() => { if (confirmation) void run(confirmation.action, confirmation.profile); }}
    />
  </div>;
}
