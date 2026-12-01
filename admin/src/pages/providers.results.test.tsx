import type * as ApiModule from '../lib/api';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { ProvidersPage } from './ProvidersPage';

const mocks = vi.hoisted(() => ({ request: vi.fn(), audit: vi.fn() }));
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof ApiModule>('../lib/api');
  return { ...actual, request: mocks.request, api: { ...actual.api, audit: mocks.audit } };
});

const profile = {
  id: 'p1', label: 'Local', baseUrl: 'https://example.test', model: 'model', protocol: 'auto',
  timeoutMs: 4000, maxDecisionsPerGame: 240, keyConfigured: true, lastTest: { ok: true },
};

beforeEach(() => {
  mocks.audit.mockResolvedValue({ success: true, entries: [] });
  mocks.request.mockReset();
});

describe('provider write results', () => {
  it('reports a passing connection test as passed', async () => {
    mocks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST' && path.endsWith('/test')) return { success: true, test: { ok: true } };
      return { providers: [profile], active: null };
    });
    render(<ProvidersPage />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Test' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Test passed');
  });

  it('reports a failing test with its reason and never as a success', async () => {
    mocks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST' && path.endsWith('/test')) {
        throw new ApiError(
          { kind: 'unavailable', message: 'The server answered with 502.', status: 502, retryAfterSeconds: null },
          undefined,
          { success: false, test: { ok: false, reason: 'HTTP 401' } },
        );
      }
      return { providers: [profile], active: null };
    });
    render(<ProvidersPage />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Test' }));
    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent('Test failed: HTTP 401');
    expect(notice).not.toHaveTextContent('Test passed');
  });

  it('says a refused profile write was not applied, with the server message', async () => {
    mocks.request.mockImplementation(async (_path: string, options?: { method?: string }) => {
      if (options?.method) {
        throw new ApiError({ kind: 'refused', message: 'Label is already in use.', status: 422, retryAfterSeconds: null });
      }
      return { providers: [], active: null };
    });
    const user = userEvent.setup();
    render(<ProvidersPage />);
    await user.type(await screen.findByLabelText('Profile name'), 'Local');
    await user.type(screen.getByLabelText('Base URL'), 'https://example.test');
    await user.type(screen.getByLabelText('Model'), 'model');
    await user.click(screen.getByRole('button', { name: 'Create profile' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Not applied: Label is already in use.'));
  });

  it('shows Not active instead of a health reading when no profile is active', async () => {
    mocks.request.mockImplementation(async () => ({ providers: [profile], active: null }));
    render(<ProvidersPage />);
    expect(await screen.findByText('Not active')).toBeInTheDocument();
    expect(screen.queryByText('Healthy')).not.toBeInTheDocument();
  });

  it('says a plain save is Saved', async () => {
    mocks.request.mockImplementation(async (_path: string, options?: { method?: string }) => {
      if (options?.method) return { success: true, audited: true };
      return { providers: [], active: null };
    });
    const user = userEvent.setup();
    render(<ProvidersPage />);
    await user.type(await screen.findByLabelText('Profile name'), 'Local');
    await user.type(screen.getByLabelText('Base URL'), 'https://example.test');
    await user.type(screen.getByLabelText('Model'), 'model');
    await user.click(screen.getByRole('button', { name: 'Create profile' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved\.$/));
  });
});
