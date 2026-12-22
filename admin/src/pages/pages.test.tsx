import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomsPage } from './RoomsPage';
import { MatchHealthPage } from './MatchHealthPage';
import { EconomyPage } from './EconomyPage';

const mocks = vi.hoisted(() => ({
  rooms: vi.fn(),
  balance: vi.fn(),
  joinFunnel: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    rooms: mocks.rooms,
    balance: mocks.balance,
    joinFunnel: mocks.joinFunnel,
    logout: vi.fn(),
  },
}));

const funnel = {
  success: true,
  processStartedAt: '2026-11-23T09:00:00.000Z',
  uptimeSeconds: 720,
  scope: 'process-lifetime',
  windows: {
    processLifetime: {
      coveredSeconds: 720,
      roomCreates: 4,
      joinSuccesses: 9,
      joinRejections: {
        not_found: 1, full: 0, wrong_code: 0, started: 0,
        rate_limited: 0, blocked: 0, maintenance: 0, other: 0, total: 1,
      },
      reconnects: { recovered_within_grace: 2, grace_expired: 1 },
      lobbyToFirstRound: { sampleSize: 3, minimumSamples: 20, medianMs: null, p95Ms: null },
    },
  },
};

function roomsPayload(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    generatedAt: '2026-11-23T10:00:00.000Z',
    totals: { rooms: 3, lobby: 1, playing: 1, humans: 4, bots: 1 },
    total: 3,
    returned: 2,
    limit: 2,
    sinceStart: { reconnects: null },
    rooms: [
      { id: 'r-a1b2c3', phase: 'playing', visibility: 'public', humans: 2, bots: 1, round: 3, ageSeconds: 60, idleSeconds: 400, stalled: true },
      { id: 'r-d4e5f6', phase: 'lobby', visibility: 'private', humans: 2, bots: 0, round: null, ageSeconds: 10, idleSeconds: 2, stalled: false },
    ],
    ...overrides,
  };
}

function balancePayload(tab: 'match-health' | 'economy', breakdown: Record<string, unknown>, quality: Record<string, unknown>) {
  return {
    success: true,
    generatedAt: '2026-11-23T10:00:00.000Z',
    overview: { kpis: [] },
    series: [{ label: '11-23 09:00', value: 3, unit: 'matches' }],
    breakdowns: [breakdown],
    dataQuality: { fresh: true, stale: false, empty: false, pendingWrites: 0, suppressionCount: 0, ...quality },
    suppression: { minimumCohort: 5, suppressedPanels: 0 },
    filters: { range: 'day', tab },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.joinFunnel.mockResolvedValue(funnel);
});

describe('RoomsPage', () => {
  it('separates visible rows, truncated totals and unobserved counters', async () => {
    mocks.rooms.mockResolvedValue(roomsPayload());
    render(<MemoryRouter><RoomsPage /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: /Live rooms/ });
    expect(within(table).getByText('r-a1b2c3')).toBeInTheDocument();
    expect(screen.getByText('Stalled')).toBeInTheDocument();
    expect(screen.getByTestId('state-partial')).toBeInTheDocument();
    expect(screen.getByText(/Showing the newest 2 of 3 rooms/)).toBeInTheDocument();

    await waitFor(() => {
      const reconnectTile = document.querySelector('[data-metric="room-reconnects"]');
      expect(reconnectTile).toHaveAttribute('data-state', 'unobserved');
    });
    expect(screen.getAllByText('Withheld until 20 samples are recorded.')).toHaveLength(2);
    expect(document.querySelector('[data-metric="rooms-all"]')).toHaveTextContent('Rooms (all)');
    expect(screen.getByText('Shown: 2')).toBeInTheDocument();
  });

  it('shows a denied session as an access state, not as empty rooms', async () => {
    mocks.rooms.mockRejectedValue({ kind: 'denied', message: 'Forbidden.', status: 403, retryAfterSeconds: null });
    render(<MemoryRouter><RoomsPage /></MemoryRouter>);
    expect(await screen.findByText('Admin access required')).toBeInTheDocument();
    expect(screen.queryByTestId('state-empty')).not.toBeInTheDocument();
  });
});

describe('MatchHealthPage', () => {
  it('shows real denominators and keeps an undefined rate distinct from zero', async () => {
    mocks.balance.mockResolvedValue(balancePayload('match-health', {
      starts: 10, completions: 7, stalls: 1,
      startedMatches: 10, completedMatches: 7, stalledMatches: 1,
      completionRate: { value: 0.7, numerator: 7, denominator: 10 },
      reconnectRate: { value: null, numerator: 0, denominator: 0 },
      afkRate: { value: 0.1, numerator: 1, denominator: 10 },
      bankruptcies: { value: 3, denominator: 10 },
      comebacks: { value: 2, denominator: 10 },
      durationMedian: { value: 120, denominator: 7, sampleSize: 7 },
      durationP95: { value: null, denominator: 3, sampleSize: 3 },
      denominators: { startedMatches: 10, completedRounds: 7 },
    }, { empty: true }));

    render(<MemoryRouter initialEntries={['/analytics/match-health?range=day']}><MatchHealthPage /></MemoryRouter>);

    expect(await screen.findByTestId('state-empty')).toBeInTheDocument();
    expect(document.querySelector('[data-metric="duration-median"]')).toHaveTextContent('2m');
    expect(document.querySelector('[data-metric="bankruptcies"]')).not.toHaveTextContent('300.0%');
    expect(screen.getByText('7 / 10 using the recorded denominator.')).toBeInTheDocument();
    expect(screen.getByText(/No eligible matches in this window, so the rate is undefined rather than 0%/)).toBeInTheDocument();
    expect(mocks.balance).toHaveBeenCalledWith('match-health', 'day', expect.anything());
  });

  it('names a 503 with the server message and never claims the rollup is quiet', async () => {
    mocks.balance.mockRejectedValue({ kind: 'unavailable', message: 'Rollup unavailable.', status: 503, retryAfterSeconds: null });
    render(<MemoryRouter initialEntries={['/analytics/match-health']}><MatchHealthPage /></MemoryRouter>);
    expect(await screen.findByText('Match health unavailable (503)')).toBeInTheDocument();
    expect(screen.getByText('Rollup unavailable.')).toBeInTheDocument();
    expect(screen.getByTestId('state-unavailable')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/quiet/i);
  });

  it('reads the range from the shared URL parameter', async () => {
    mocks.balance.mockResolvedValue(balancePayload('match-health', {}, {}));
    render(<MemoryRouter initialEntries={['/analytics/match-health?range=week']}><MatchHealthPage /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: '7D' })).toHaveAttribute('aria-pressed', 'true');
    expect(mocks.balance).toHaveBeenCalledWith('match-health', 'week', expect.anything());
  });
});

describe('EconomyPage', () => {
  it('labels a suppressed adoption cohort without showing a zero rate', async () => {
    mocks.balance.mockResolvedValue(balancePayload('economy', {
      adoption: {
        mortgage: { value: 0.4, numerator: 4, denominator: 10 },
        'auction:bid': { suppressed: true, suppressionReason: 'MIN_COHORT' },
      },
      volatility: { value: 2.5, observations: 8, denominator: 8 },
      liquidationRate: { value: 0.25, numerator: 1, denominator: 4 },
      shortDefaultRate: { value: null, numerator: 0, denominator: 0 },
      optionExerciseRate: { value: 0, numerator: 0, denominator: 6 },
      negativeCashPrevention: { value: 0.1, numerator: 1, denominator: 10 },
    }, { suppressionCount: 1, suppressedPanels: 1 }));

    render(<MemoryRouter initialEntries={['/analytics/economy?range=day']}><EconomyPage /></MemoryRouter>);

    expect(await screen.findByText('auction:bid')).toBeInTheDocument();
    expect(screen.getByTestId('state-suppressed')).toBeInTheDocument();
    const suppressedRow = screen.getByRole('row', { name: /auction:bid/ });
    expect(within(suppressedRow).getAllByText('—')).toHaveLength(3);
    expect(within(suppressedRow).getByText(/Suppressed/)).toBeInTheDocument();
    expect(screen.getByText('1 / 4 using the recorded denominator.')).toBeInTheDocument();
    expect(mocks.balance).toHaveBeenCalledWith('economy', 'day', expect.anything());
  });
});
