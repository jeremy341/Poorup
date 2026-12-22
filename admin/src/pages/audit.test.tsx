import type * as ApiModule from '../lib/api';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditPage } from './AuditPage';

const mocks = vi.hoisted(() => ({ audit: vi.fn() }));
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof ApiModule>('../lib/api');
  return { ...actual, api: { ...actual.api, audit: mocks.audit } };
});
vi.mock('../shell/AppShell', () => ({ useShellStatus: () => undefined }));

const entries = [
  { at: '2026-11-23T10:00:00.000Z', area: 'release', action: 'maintenance', outcome: 'ok', actor: 'admin-0a1b2c3d' },
  { at: '2026-11-23T09:00:00.000Z', area: 'provider', action: 'test', outcome: 'failed', actor: 'admin-0a1b2c3d' },
];

function page(health: Record<string, unknown> | undefined) {
  mocks.audit.mockResolvedValue({ success: true, entries, total: 2, capacity: 500, oldestAt: null, lastWriteOk: true, health });
  return render(<MemoryRouter><AuditPage /></MemoryRouter>);
}

beforeEach(() => mocks.audit.mockReset());

describe('AuditPage trail health', () => {
  it('shows an unreadable store as failing, with its own copy', async () => {
    page({ state: 'unreadable', since: null, preservedAs: null, message: 'x' });
    expect(await screen.findByText('Audit store could not be read')).toBeInTheDocument();
    expect(screen.getByText('Audit store could not be read. New actions may not be recorded.')).toBeInTheDocument();
    expect(document.querySelector('[data-state="unreadable"]')).toHaveClass('status-badge--bad');
  });

  it('shows a corrupt store as failing, distinct from an unreadable one', async () => {
    page({ state: 'corrupt', since: null, preservedAs: 'audit.bak', message: 'x' });
    expect(await screen.findByText('Audit store was corrupt')).toBeInTheDocument();
    expect(screen.getByText(/Earlier entries are missing/)).toBeInTheDocument();
    expect(document.querySelector('[data-state="corrupt"]')).toHaveClass('status-badge--bad');
    expect(screen.queryByText('Audit store could not be read. New actions may not be recorded.')).not.toBeInTheDocument();
  });

  it('shows a healthy trail with no warning', async () => {
    page({ state: 'ok', since: null, preservedAs: null, message: null });
    expect(await screen.findByText('Retained entries')).toBeInTheDocument();
    expect(document.querySelector('[data-state="ok"]')).toHaveClass('status-badge--ok');
    expect(screen.queryByTestId('state-unavailable')).not.toBeInTheDocument();
  });

  it('builds the area filter from the entries it actually has', async () => {
    page({ state: 'ok', since: null, preservedAs: null, message: null });
    const select = await screen.findByLabelText('Filter by area');
    fireEvent.click(select);
    const options = screen.getAllByRole('option').map(option => option.textContent);
    expect(options).toEqual(['All areas', 'Provider', 'Release']);
  });
});
