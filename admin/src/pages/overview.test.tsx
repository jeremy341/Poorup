import type * as ApiModule from '../lib/api';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OverviewPage } from './OverviewPage';

const mocks = vi.hoisted(() => ({ status: vi.fn(), balance: vi.fn() }));
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof ApiModule>('../lib/api');
  return { ...actual, api: { ...actual.api, status: mocks.status, balance: mocks.balance } };
});
vi.mock('../shell/AppShell', () => ({ useShellStatus: () => undefined }));

function statusPayload() {
  return {
    success: true,
    generatedAt: '2026-11-23T10:00:00.000Z',
    health: {
      state: 'degraded',
      checks: [
        { id: 'errors', label: 'Unhandled errors', state: 'bad', detail: '3 errors since start.' },
        { id: 'latency', label: 'Action latency', state: 'unknown', detail: 'Not enough handled actions yet (5 of 20).' },
        { id: 'backup', label: 'Backup', state: 'ok', detail: 'Fresh.' },
        { id: 'restore', label: 'Room restores', state: 'ok', detail: 'No failures.' },
        { id: 'storage', label: 'Storage', state: 'ok', detail: 'Stores are loaded.' },
      ],
      uptimeSeconds: 600, sockets: 7, rooms: 2, activeRounds: 1,
      backup: { configured: true, fresh: true, lastRunAt: null, failures: 0 },
      errorCount: 3, restoreFailures: 0, roomReconnects: 0, botFallbacks: 0, latencyP95Ms: null,
    },
    maintenance: { mode: 'normal', lockout: false, message: '', releaseId: 'v1', drainDeadline: null, activeRounds: 1, operatorPassword: false },
    recentActionLatency: { p95Ms: null, sampleSize: 5, minimumSamples: 20 },
  };
}

beforeEach(() => {
  mocks.status.mockReset();
  mocks.balance.mockReset();
  mocks.status.mockResolvedValue(statusPayload());
});

function renderPage() {
  return render(<MemoryRouter><OverviewPage /></MemoryRouter>);
}

describe('OverviewPage', () => {
  it('names a 503 analytics answer with the server message and makes no claim about the cause', async () => {
    mocks.balance.mockRejectedValue({ kind: 'unavailable', message: 'Rollup unavailable.', status: 503, retryAfterSeconds: null });
    renderPage();
    expect(await screen.findByText('Analytics unavailable (503)')).toBeInTheDocument();
    expect(screen.getByText('Rollup unavailable.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/quiet|stale/i);
  });

  it('labels the socket count as open connections, not as people online', async () => {
    mocks.balance.mockRejectedValue({ kind: 'unavailable', message: 'x', status: 503, retryAfterSeconds: null });
    renderPage();
    const label = await screen.findByText('Open connections');
    expect(label.closest('[data-testid="stat-tile"]')).toHaveTextContent('connections');
    expect(document.body).not.toHaveTextContent('Online now');
  });

  it('links each attention item to its own page, with its count, and routes errors to diagnostics', async () => {
    mocks.balance.mockRejectedValue({ kind: 'unavailable', message: 'x', status: 503, retryAfterSeconds: null });
    renderPage();
    const errors = await screen.findByRole('link', { name: /Unhandled errors/ });
    expect(errors).toHaveAttribute('href', '/diagnostics');
    expect(errors).toHaveTextContent('3');
  });

  it('shows unknown server status when no health checks have been recorded', async () => {
    mocks.balance.mockRejectedValue({ kind: 'unavailable', message: 'x', status: 503, retryAfterSeconds: null });
    const status = statusPayload();
    mocks.status.mockResolvedValue({ ...status, health: { ...status.health, state: 'healthy', checks: [], uptimeSeconds: null, sockets: null, rooms: null, activeRounds: null } });
    renderPage();
    const serverPanel = await screen.findByText('Server status');
    expect(serverPanel.closest('.panel')?.querySelector('.panel-actions .status-badge')).toHaveTextContent('Unknown');
  });

  it('states each readiness fact once, with no second health-check table repeating it', async () => {
    mocks.balance.mockRejectedValue({ kind: 'unavailable', message: 'x', status: 503, retryAfterSeconds: null });
    renderPage();
    expect(await screen.findByText('Server status')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Additional health checks' })).toBeNull();
    const checkNames = [...document.querySelectorAll('.check-name strong')].map(name => name.textContent);
    // Problems first, each check listed once.
    expect(checkNames).toEqual(['Unhandled errors', 'Action latency', 'Backup', 'Room restores', 'Storage']);
  });

  it('shows the latency withheld copy from the server minimum, without a duplicate sample line', async () => {
    mocks.balance.mockRejectedValue({ kind: 'unavailable', message: 'x', status: 503, retryAfterSeconds: null });
    renderPage();
    expect(await screen.findByText('Withheld until 20 handled actions are recorded (5 so far).')).toBeInTheDocument();
    expect(document.querySelector('[data-metric="p95-latency"] .stat-sample')).toBeNull();
  });
});
