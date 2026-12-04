// Only the provider fields promised by the console are passed to presentation.
export const PROTOCOL_LABELS = Object.freeze({ auto: 'AUTO · DETECT', chat: 'CHAT COMPLETIONS', responses: 'RESPONSES' });
const HEALTH_LABELS = Object.freeze({ healthy: 'READY', unconfigured: 'UNCONFIGURED', 'quota-exhausted': 'CREDITS EXHAUSTED', cooldown: 'COOLDOWN', open: 'FALLBACK ACTIVE' });

type ProviderProtocol = keyof typeof PROTOCOL_LABELS;
type TestedProtocol = Exclude<ProviderProtocol, 'auto'>;
export type ProviderFields = Record<string, unknown>;

interface ProviderTest {
  ok: boolean;
  protocol: TestedProtocol | null;
  latencyMs: number;
  testedAt: string;
  reason: string;
}

export interface ProviderProfile {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  protocol: ProviderProtocol;
  detectedProtocol: TestedProtocol | null;
  timeoutMs: number;
  maxDecisionsPerGame: number;
  enabled: boolean;
  keyConfigured: boolean;
  source: 'environment' | 'profile';
  readOnly: boolean;
  lastTest: ProviderTest | null;
}

export interface ProviderRoster {
  profiles: ProviderProfile[];
  active: ProviderProfile | null;
  provider: ProviderFields | null;
  selectedId: string;
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  testing: boolean;
  touched: boolean;
}

export function providerFields(value: unknown): ProviderFields {
  return value && typeof value === 'object' ? value as ProviderFields : {};
}

export function safeText(value: unknown, fallback = '', max = 240) {
  return [...String(value ?? fallback)].filter(character => {
    const code = character.charCodeAt(0);
    return code >= 32 && code !== 127;
  }).join('').slice(0, max);
}

export function isProviderProtocol(value: unknown): value is ProviderProtocol {
  return value === 'auto' || value === 'chat' || value === 'responses';
}

function testedProtocol(value: unknown): TestedProtocol | null {
  return value === 'chat' || value === 'responses' ? value : null;
}

export function normalizeProviderProfile(input: unknown): ProviderProfile | null {
  if (!input || typeof input !== 'object') return null;
  const value = providerFields(input);
  const lastTest = value.lastTest && typeof value.lastTest === 'object' ? providerFields(value.lastTest) : null;
  return {
    id: safeText(value.id, '', 64),
    label: safeText(value.label, 'Unnamed provider', 80),
    baseUrl: safeText(value.baseUrl, '', 400),
    model: safeText(value.model, '', 120),
    protocol: isProviderProtocol(value.protocol) ? value.protocol : 'auto',
    detectedProtocol: testedProtocol(value.detectedProtocol),
    timeoutMs: Number(value.timeoutMs) || 4000,
    maxDecisionsPerGame: Number(value.maxDecisionsPerGame) || 240,
    enabled: value.enabled !== false,
    keyConfigured: value.keyConfigured === true,
    source: value.source === 'environment' ? 'environment' : 'profile',
    readOnly: value.readOnly === true,
    lastTest: lastTest ? {
      ok: lastTest.ok === true,
      protocol: testedProtocol(lastTest.protocol),
      latencyMs: Number(lastTest.latencyMs) || 0,
      testedAt: safeText(lastTest.testedAt, '', 40),
      reason: safeText(lastTest.reason, '', 40),
    } : null,
  };
}

// Why ACTIVATE is unavailable for a profile, or '' when it is available.
export function activateBlockReason(profile: ProviderProfile, model: ProviderRoster) {
  if (model.testing || model.saving) return 'Activate unavailable while a test or save is running.';
  if (model.active?.id === profile.id) return 'Activate unavailable: this profile is already the active provider.';
  if (!profile.lastTest?.ok) return 'Activate unavailable: test this connection first.';
  return '';
}

// The badge answers from the server's own health. Without health, it describes an active profile
// by its last test. An unconfigured profile is saved but not in use (for example, its config key was
// missing at boot), which is not the same as having nothing active.
export function providerBadge(active: Pick<ProviderProfile, 'lastTest'> | null, health: unknown) {
  const reported = safeText(providerFields(health).state || '', '', 40).toLowerCase();
  const known = Object.hasOwn(HEALTH_LABELS, reported);
  const label = known ? HEALTH_LABELS[reported as keyof typeof HEALTH_LABELS] : !active ? HEALTH_LABELS.unconfigured : active.lastTest?.ok ? 'READY' : 'FALLBACK ACTIVE';
  const state = reported === 'healthy' ? 'healthy' : ['quota-exhausted', 'cooldown', 'open'].includes(reported) ? 'error' : '';
  return { label, state, notInUse: Boolean(active) && reported === 'unconfigured' };
}

// A read that carries no health (or nonsense) keeps the health already known, never erases it.
export function mergeProviderHealth(known: ProviderFields | null, incoming: unknown): ProviderFields | null {
  return incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? providerFields(incoming) : known;
}
