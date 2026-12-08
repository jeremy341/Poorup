import type * as ApiModule from '../lib/api';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { ReleasePage } from './ReleasePage';

const mocks = vi.hoisted(() => ({ status: vi.fn(), changeRelease: vi.fn() }));
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof ApiModule>('../lib/api');
  return { ...actual, api: { ...actual.api, status: mocks.status, changeRelease: mocks.changeRelease } };
});
vi.mock('../shell/AppShell', () => ({ useShellStatus: () => undefined }));

const payload = {
  success: true,
  generatedAt: '2026-11-23T10:00:00.000Z',
  health: {
    state: 'healthy',
    checks: [{ id: 'storage', label: 'Storage', state: 'ok', detail: 'Writable.' }],
    uptimeSeconds: 60, sockets: 0, rooms: 0, activeRounds: 0,
    backup: { configured: false, fresh: null, lastRunAt: null, failures: 0 },
    errorCount: 0, restoreFailures: 0, roomReconnects: 0, botFallbacks: 0, latencyP95Ms: null,
  },
  maintenance: { mode: 'normal', lockout: false, message: '', releaseId: '', drainDeadline: null, activeRounds: 0, operatorPassword: false },
};

beforeEach(() => {
  mocks.status.mockReset();
  mocks.changeRelease.mockReset();
  mocks.status.mockResolvedValue(payload);
});

describe('ReleasePage refused writes', () => {
  it('reports a refused drain as not applied, with the server message', async () => {
    mocks.changeRelease.mockRejectedValue(new ApiError({ kind: 'refused', message: 'Finish maintenance first.', status: 409, retryAfterSeconds: null }));
    const user = userEvent.setup();
    render(<MemoryRouter><ReleasePage /></MemoryRouter>);

    await user.click(await screen.findByRole('button', { name: 'Start drain' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Start drain' }));

    const result = await screen.findByTestId('action-result');
    expect(result).toHaveTextContent('Start drain: not applied');
    expect(result).toHaveTextContent('Finish maintenance first.');
    expect(within(result).getByText('Not effective')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the write controls enabled once the status is loaded', async () => {
    render(<MemoryRouter><ReleasePage /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Start drain' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Enter maintenance' })).toBeEnabled();
    expect(screen.getByRole('region', { hidden: true, name: 'Release controls' }).getAttribute('aria-busy')).toBeNull();
  });

  it('warns when a drain took effect but was not saved, and reports the audit record separately', async () => {
    mocks.changeRelease.mockResolvedValue({ success: true, effective: true, persisted: false, audited: true });
    const user = userEvent.setup();
    render(<MemoryRouter><ReleasePage /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Start drain' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Start drain' }));
    const result = await screen.findByTestId('action-result');
    expect(result).toHaveTextContent('Start drain: applied');
    expect(within(result).getByText('Effective now')).toBeInTheDocument();
    expect(within(result).getByText('Not saved: may be lost on restart')).toBeInTheDocument();
    expect(within(result).getByText('Audit recorded')).toBeInTheDocument();
  });
});
