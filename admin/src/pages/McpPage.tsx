import { useState, type FormEvent } from 'react';
import { Copy, KeyRound, Plug } from 'lucide-react';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DataTable, type Column } from '../components/ui/DataTable';
import { Field, Input, Select } from '../components/ui/Input';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { api, toApiFailure } from '../lib/api';
import { formatUtc } from '../lib/format';
import type { McpCredential, McpCredentialScope } from '../lib/types';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import { DeniedGate, isDenied, PanelNotice, SkeletonBlock } from './pageStates';
import './mcp.css';

const CLIENTS = ['Codex', 'Claude Code', 'T3 Code'] as const;
type Client = typeof CLIENTS[number];
const SCOPE_LABEL: Record<McpCredentialScope, string> = { read: 'Read only', operate: 'Operate' };

function clientConfig(client: Client, endpoint: string): { location: string; snippet: string } {
  if (client === 'Codex') {
    return {
      location: 'Add to ~/.codex/config.toml.',
      snippet: `[mcp_servers.poorup]\nurl = ${JSON.stringify(endpoint)}\nbearer_token_env_var = "POORUP_MCP_TOKEN"\ndefault_tools_approval_mode = "writes"`,
    };
  }
  const headers = { Authorization: 'Bearer ${POORUP_MCP_TOKEN}' };
  if (client === 'Claude Code') {
    return {
      location: 'Add to the project’s .mcp.json.',
      snippet: JSON.stringify({ mcpServers: { poorup: { type: 'http', url: endpoint, headers } } }, null, 2),
    };
  }
  return {
    location: 'Use Settings → Tools or add this to your environment’s T3 settings.',
    snippet: JSON.stringify({ mcpServers: { poorup: { url: endpoint, headers } } }, null, 2),
  };
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [feedback, setFeedback] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Copied');
    } catch {
      setFeedback('Copy unavailable. Select the text to copy it.');
    }
  }
  return (
    <div className="mcp-copy">
      <Button variant="secondary" size="small" type="button" onClick={() => void copy()}>
        <Copy size={14} aria-hidden="true" /> {label}
      </Button>
      <span className="field-hint" role="status">{feedback}</span>
    </div>
  );
}

function ConnectionsPanel() {
  const [client, setClient] = useState<Client>('Codex');
  const endpoint = new URL('/mcp', window.location.origin).href;
  const { location, snippet } = clientConfig(client, endpoint);
  return (
    <Panel title="Connect a client" description="Use the same server URL for all three clients.">
      <div className="mcp-stack">
        <Field id="mcp-endpoint" label="MCP server URL">
          <Input id="mcp-endpoint" value={endpoint} readOnly />
        </Field>
        <div className="mcp-client-options" role="group" aria-label="Client configuration">
          {CLIENTS.map(name => (
            <Button key={name} type="button" variant={client === name ? 'secondary' : 'ghost'} size="small"
              aria-pressed={client === name} onClick={() => setClient(name)}>{name}</Button>
          ))}
        </div>
        <div className="mcp-stack">
          <p className="panel-description">{location} Set <code>POORUP_MCP_TOKEN</code> in the client’s environment before starting it.</p>
          <pre className="mcp-config"><code>{snippet}</code></pre>
          <CopyButton key={client} value={snippet} label="Copy configuration" />
        </div>
      </div>
    </Panel>
  );
}

function CredentialForm({ busy, disabled, create }: {
  busy: boolean;
  disabled: boolean;
  create(input: { name: string; scope: McpCredentialScope; expiresInDays: number }): void;
}) {
  const [scope, setScope] = useState<McpCredentialScope>('read');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    if (name) create({ name, scope, expiresInDays: Number(data.get('expiration')) });
  }

  return (
    <form className="mcp-stack" onSubmit={submit}>
      <Field id="mcp-name" label="Credential name">
        <Input id="mcp-name" name="name" required maxLength={80} placeholder="e.g. Codex on desktop" disabled={disabled} />
      </Field>
      <div className="mcp-fields">
        <Field id="mcp-access" label="Access">
          <Select id="mcp-access" value={scope} onChange={event => setScope(event.target.value === 'operate' ? 'operate' : 'read')} disabled={disabled}>
            <option value="read">Read only</option>
            <option value="operate">Operate</option>
          </Select>
        </Field>
        <Field id="mcp-expiration" label="Expires after">
          <Select id="mcp-expiration" name="expiration" defaultValue="30" disabled={disabled}>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="90">90 days</option>
          </Select>
        </Field>
      </div>
      {scope === 'operate' && <Alert compact tone="warning" title="Can change live service">
        This credential can change release mode, toggle lockout, and test or activate saved providers.
      </Alert>}
      <div><Button type="submit" disabled={disabled}><KeyRound size={15} aria-hidden="true" /> {busy ? 'Creating…' : 'Create credential'}</Button></div>
    </form>
  );
}

export function McpPage() {
  const credentials = useAdminResource(api.mcpCredentials, 0);
  const { result, refresh, refreshing } = credentials;
  const [issued, setIssued] = useState<{ token: string; credential: McpCredential } | null>(null);
  const [target, setTarget] = useState<McpCredential | null>(null);
  const [busy, setBusy] = useState<'create' | 'revoke' | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  useShellStatus({ iso: credentials.updatedAt, refreshing, stale: result.status === 'failure', refresh });

  async function create(input: { name: string; scope: McpCredentialScope; expiresInDays: number }) {
    if (busy || issued) return;
    setBusy('create');
    setMessage(null);
    try {
      setIssued(await api.createMcpCredential(input));
      refresh();
    } catch (error) {
      setMessage({ text: toApiFailure(error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  }

  async function revoke() {
    if (!target || busy) return;
    setBusy('revoke');
    setMessage(null);
    try {
      await api.revokeMcpCredential(target.id);
      if (issued?.credential.id === target.id) setIssued(null);
      setTarget(null);
      setMessage({ text: `${target.name} was revoked.`, tone: 'success' });
      refresh();
    } catch (error) {
      setMessage({ text: toApiFailure(error).message, tone: 'error' });
      setTarget(null);
    } finally {
      setBusy(null);
    }
  }

  const columns: Column<McpCredential>[] = [
    { key: 'name', header: 'Name', render: row => row.name },
    { key: 'scope', header: 'Access', render: row => <StatusBadge state={row.scope === 'operate' ? 'warn' : 'unknown'} label={SCOPE_LABEL[row.scope]} /> },
    { key: 'expires', header: 'Expires', render: row => formatUtc(row.expiresAt), sortValue: row => row.expiresAt },
    { key: 'actions', header: 'Actions', align: 'right', render: row => (
      <Button variant="ghost" size="small" type="button" aria-label={`Revoke ${row.name}`} disabled={busy !== null} onClick={() => setTarget(row)}>Revoke</Button>
    ) },
  ];

  return (
    <div className="page-stack">
      <PageHeader title="MCP connections" description="Connect Codex, Claude Code, or T3 Code to Admin Desk." />
      {isDenied(result) ? <DeniedGate refresh={refresh} /> : (
        <>
          <div className="mcp-layout">
            <Panel title="Create a credential" description="Give each client an expiring token you can revoke on its own.">
              <div className="mcp-stack">
                <PanelNotice result={result} refresh={refresh} />
                {message && <Alert tone={message.tone} title={message.text} role={message.tone === 'error' ? 'alert' : 'status'} />}
                {issued && (
                  <Alert tone="success" title="Credential created" role="status">
                    <div className="mcp-stack">
                      <p>Copy this token now. It is shown only once.</p>
                      <Input value={issued.token} aria-label="New credential token" readOnly autoComplete="off" spellCheck={false} />
                      <div className="mcp-actions">
                        <CopyButton value={issued.token} label="Copy token" />
                        <Button variant="ghost" size="small" type="button" onClick={() => setIssued(null)}>Hide token</Button>
                      </div>
                    </div>
                  </Alert>
                )}
                <CredentialForm busy={busy === 'create'} disabled={!result.data || busy !== null || issued !== null} create={input => void create(input)} />
              </div>
            </Panel>
            <ConnectionsPanel />
          </div>
          <Panel title="Your credentials" busy={refreshing}>
            {result.data ? <DataTable caption="Your MCP credentials" columns={columns} rows={result.data.tokens} rowKey={row => row.id}
              emptyState={<p><Plug size={15} aria-hidden="true" /> No credentials yet.</p>} />
              : result.status === 'loading' ? <SkeletonBlock rows={2} /> : null}
          </Panel>
          <ConfirmDialog open={target !== null} title="Revoke credential?" description={`${target?.name ?? 'This credential'} will lose access immediately.`}
            confirmLabel="Revoke" destructive busy={busy === 'revoke'} onConfirm={() => void revoke()} onCancel={() => setTarget(null)} />
        </>
      )}
    </div>
  );
}
