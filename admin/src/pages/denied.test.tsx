import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BotsPage } from './BotsPage';
import { EconomyPage } from './EconomyPage';
import { MatchHealthPage } from './MatchHealthPage';
import { OverviewPage } from './OverviewPage';
import { RoomsPage } from './RoomsPage';

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  balance: vi.fn(),
  rooms: vi.fn(),
  joinFunnel: vi.fn(),
  bots: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    status: mocks.status,
    balance: mocks.balance,
    rooms: mocks.rooms,
    joinFunnel: mocks.joinFunnel,
    bots: mocks.bots,
    logout: vi.fn(),
  },
}));
vi.mock('../shell/AppShell', () => ({ useShellStatus: () => undefined }));

const denied = { kind: 'denied', message: 'Forbidden.', status: 403, retryAfterSeconds: null };

// Every read of a denied session is refused: each page must show the one shared gate, with its Refresh action.
beforeEach(() => {
  vi.clearAllMocks();
  for (const mock of [mocks.status, mocks.balance, mocks.rooms, mocks.joinFunnel, mocks.bots]) mock.mockRejectedValue(denied);
});

describe('denied sessions show the shared gate', () => {
  it('Overview shows the gate with Refresh and no snapshot retry', async () => {
    render(<MemoryRouter><OverviewPage /></MemoryRouter>);
    expect(await screen.findByText('Admin access required')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry status' })).not.toBeInTheDocument();
  });

  it('Rooms shows the gate with Refresh', async () => {
    render(<MemoryRouter><RoomsPage /></MemoryRouter>);
    expect(await screen.findByText('Admin access required')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });

  it('Match health shows the gate with Refresh', async () => {
    render(<MemoryRouter initialEntries={['/analytics/match-health?range=day']}><MatchHealthPage /></MemoryRouter>);
    expect(await screen.findByText('Admin access required')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });

  it('Economy shows the gate with Refresh', async () => {
    render(<MemoryRouter initialEntries={['/analytics/economy?range=day']}><EconomyPage /></MemoryRouter>);
    expect(await screen.findByText('Admin access required')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });

  it('Bots shows the gate only: no range control and no provider settings link', async () => {
    render(<MemoryRouter><BotsPage /></MemoryRouter>);
    expect(await screen.findByText('Admin access required')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Bot activity time range' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Provider settings' })).not.toBeInTheDocument();
  });
});
