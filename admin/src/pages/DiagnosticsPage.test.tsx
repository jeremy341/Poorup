import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DiagnosticsPage } from './DiagnosticsPage';
const request = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ request }));
describe('DiagnosticsPage', () => {
  it('keeps reports independent and orders observed events', async () => {
    request.mockImplementation(async (path: string) => {
      if (path.endsWith('health-history')) return { capacity: 120, sampleIntervalMs: 60000, processStartedAt: '2026-11-23T09:00:00Z', samples: [{ at: '2026-11-23T09:02:00Z', state: 'ok', mode: 'normal', releaseId: 'v2', checks: {} }, { at: '2026-11-23T09:01:00Z', state: 'down', mode: 'normal', releaseId: 'v1', checks: {} }], markers: [{ at: '2026-11-23T09:01:30Z', kind: 'release-change', releaseId: 'v2', mode: 'normal' }] };
      if (path.endsWith('rate-limits')) return { windowCoverageSeconds: { '1h': 120, '24h': 120 }, limiters: [{ limiter: 'http', family: 'login', label: 'Login', rejections: { '1h': 0, '24h': 0, processLifetime: 0 } }] };
      throw { kind: 'unavailable', message: 'Pipeline offline', status: 503, retryAfterSeconds: null };
    });
    render(<DiagnosticsPage />);
    const rows = within(await screen.findByRole('table', { name: /readiness timeline/i })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('09:01:00');
    expect(rows[2]).toHaveTextContent('release change');
    expect(rows[3]).toHaveTextContent('09:02:00');
    expect(await screen.findByRole('table', { name: /rejections by family/i })).toHaveTextContent('0');
    expect(screen.getByText('Pipeline offline')).toBeInTheDocument();
  });
});
