import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ApiModule from '../lib/api';
import { McpPage } from './McpPage';

const mock = vi.hoisted(() => ({ list: vi.fn(), issue: vi.fn(), revoke: vi.fn() }));
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof ApiModule>('../lib/api');
  return { ...actual, api: { ...actual.api, mcpCredentials: mock.list, createMcpCredential: mock.issue, revokeMcpCredential: mock.revoke } };
});
vi.mock('../shell/AppShell', () => ({ useShellStatus: vi.fn() }));

const saved = { id: 'existing', name: 'T3 on laptop', scope: 'read', createdAt: '2026-12-01T10:00:00Z', expiresAt: '2027-01-01T10:00:00Z' };

beforeEach(() => {
  vi.resetAllMocks();
  mock.list.mockResolvedValue({ tokens: [saved] });
});

function renderPage() {
  return render(<MemoryRouter><McpPage /></MemoryRouter>);
}

describe('MCP connections', () => {
  it('creates a read-only credential and displays the secret only in the issuance notice', async () => {
    mock.issue.mockResolvedValue({ token: 'fixture-secret', credential: { ...saved, id: 'fresh', name: 'Codex' } });
    renderPage();
    await screen.findByText(saved.name);
    fireEvent.change(screen.getByLabelText('Credential name'), { target: { value: ' Codex ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create credential' }));
    expect(await screen.findByLabelText('New credential token')).toHaveValue('fixture-secret');
    expect(mock.issue).toHaveBeenCalledWith({ name: 'Codex', scope: 'read', expiresInDays: 30 });
    fireEvent.click(screen.getByRole('button', { name: 'T3 Code' }));
    expect(screen.getByText(/Bearer \$\{POORUP_MCP_TOKEN\}/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide token' }));
    expect(screen.queryByDisplayValue('fixture-secret')).not.toBeInTheDocument();
  });

  it('requires confirmation before revoking a credential', async () => {
    mock.revoke.mockResolvedValue({ success: true });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: `Revoke ${saved.name}` }));
    expect(mock.revoke).not.toHaveBeenCalled();
    const confirm = screen.getByRole('dialog');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Revoke' }));
    await waitFor(() => expect(mock.revoke).toHaveBeenCalledWith(saved.id));
  });

  it('keeps credential management behind the admin sign-in gate', async () => {
    mock.list.mockRejectedValue({ kind: 'denied', status: 403, message: 'Forbidden.', retryAfterSeconds: null });
    renderPage();
    expect(await screen.findByText('Admin access required')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create credential' })).not.toBeInTheDocument();
  });
});
