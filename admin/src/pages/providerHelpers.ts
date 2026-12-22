export interface ProviderProfile {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  protocol: 'auto' | 'chat' | 'responses';
  detectedProtocol?: string | null;
  timeoutMs: number;
  maxDecisionsPerGame: number;
  keyConfigured?: boolean;
  readOnly?: boolean;
  source?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  lastTest?: { ok: boolean; testedAt?: string; latencyMs?: number; reason?: string; protocol?: string | null } | null;
}

export interface ProviderForm {
  label: string; baseUrl: string; model: string; protocol: string;
  timeoutMs: string; maxDecisionsPerGame: string; apiKey: string;
}

export const emptyProviderForm = (): ProviderForm => ({ label: '', baseUrl: '', model: '', protocol: 'auto', timeoutMs: '4000', maxDecisionsPerGame: '240', apiKey: '' });

export function profileBody(form: ProviderForm): Record<string, unknown> {
  const { apiKey, ...rest } = form;
  return { ...rest, timeoutMs: Number(rest.timeoutMs), maxDecisionsPerGame: Number(rest.maxDecisionsPerGame), ...(apiKey.trim() ? { apiKey } : {}) };
}

export function blockReason(action: 'edit' | 'delete' | 'activate', profile: ProviderProfile, activeId: string | null): string {
  if (profile.readOnly) return 'Environment profiles are read-only.';
  if ((action === 'delete' || action === 'activate') && profile.id === activeId) return 'This profile is active.';
  if (action === 'activate' && !profile.lastTest?.ok) return 'Test this connection successfully before activation.';
  return '';
}

// The advisor's own health report. Counters cover this server process only.
export interface ProviderHealth {
  state?: string;
  aiConfigured?: boolean;
  aiCalls?: number;
  fallbackCount?: number;
  failureStreak?: number;
  lastFailure?: { reason?: string; at?: string } | null;
}

export interface ProviderStorage { persistent?: boolean; encrypted?: boolean }
