import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { ProvidersPage } from './ProvidersPage';

const mocks = vi.hoisted(() => ({ request: vi.fn(), audit: vi.fn() }));
vi.mock('../lib/api', () => ({ request: mocks.request, api: { audit: mocks.audit }, ApiError: class extends Error { status = 0; } }));

beforeEach(() => {
  mocks.audit.mockResolvedValue({ success: true, entries: [] });
  mocks.request.mockReset();
  mocks.request.mockImplementation((_path: string, options: { method?: string }) => options.method ? Promise.resolve({ success: true, audited: false }) : Promise.resolve({ providers: [{ id: 'env', label: 'Environment', model: 'model', baseUrl: 'https://example.test', protocol: 'auto', timeoutMs: 4000, maxDecisionsPerGame: 240, readOnly: true }], active: null }));
});

it('protects read-only profiles and reports audit gaps after creating a profile', async () => {
  const user = userEvent.setup();
  render(<ProvidersPage />);
  expect(await screen.findByRole('button', { name: 'Activate Environment' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Test' })).toBeDisabled();
  await user.type(screen.getByLabelText('Profile name'), 'Profile');
  await user.type(screen.getByLabelText('Base URL'), 'https://example.test');
  await user.type(screen.getByLabelText('Model'), 'model');
  await user.type(screen.getByLabelText('API key'), 'secret-value');
  await user.click(screen.getByRole('button', { name: 'Create profile' }));
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith('/admin/ai/providers', expect.objectContaining({ method: 'POST', body: expect.objectContaining({ apiKey: 'secret-value' }) })));
  expect(await screen.findByRole('status')).toHaveTextContent('audit entry could not be saved');
  expect(screen.getByLabelText('API key')).toHaveValue('');
  expect(document.body).not.toHaveTextContent('secret-value');
});
