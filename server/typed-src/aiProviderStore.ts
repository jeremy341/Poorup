import { loadJson, writeJson } from './storeIO.js';
import {
  connectionFingerprint, decryptApiKey, deriveCipherKey, encryptApiKey, normalizeProviderConfig, providerId,
  ProviderConfigError, PROVIDER_CONFIG_VERSION, redactProviderConfig, safeTestResult, text,
  type ProviderProtocol, type ProviderTestResult,
} from './aiProviderModel.js';

type ProviderInput = Record<string, unknown>;
type Normalized = ReturnType<typeof normalizeProviderConfig>;
type StoredProfile = Normalized & {
  keyCipher?: string | null;
  apiKey?: string;
  detectedProtocol?: ProviderProtocol | null;
  lastTest?: ProviderTestResult | null;
  createdAt: string;
  updatedAt: string;
};
type StoreData = { version: number; activeId: string | null; profiles: Record<string, StoredProfile> };
type Options = { filePath?: string; masterKey?: string; production?: boolean; allowPrivateEndpoints?: boolean };
type MatchOptions = { expectedUpdatedAt?: string | null; expectedFingerprint?: string | null };
type UpsertCandidate = {
  existing: StoredProfile | null | undefined;
  normalized: Normalized;
  apiKey: string;
  changed: boolean;
  record: StoredProfile;
  existingUpdatedAt: string | undefined;
};

// Keep the legacy envelope check. Existing profile fields are read and
// normalized at their established boundaries, not rewritten during startup.
function storedShape(input: unknown): input is StoreData {
  if (!input || typeof input !== 'object') return false;
  const value = input as ProviderInput;
  return Boolean(value.version === PROVIDER_CONFIG_VERSION && value.profiles && typeof value.profiles === 'object');
}

export function createAiProviderStore({ filePath = '', masterKey = '', production = false, allowPrivateEndpoints = !production }: Options = {}) {
  let data: StoreData = { version: PROVIDER_CONFIG_VERSION, activeId: null, profiles: {} };
  const cipherKey = deriveCipherKey(masterKey);
  const durable = Boolean(String(filePath || '').trim());

  function persist() {
    if (durable) {
      if (!cipherKey) throw new ProviderConfigError('POORUP_AI_CONFIG_KEY is required before storing provider profiles.', 'CONFIG_KEY_REQUIRED');
      writeJson(filePath, data);
    }
  }

  function persistOrRollback(rollback: () => void) {
    try {
      persist();
    } catch (error) {
      rollback();
      throw error;
    }
  }

  if (durable) {
    const loaded: { value: unknown } = loadJson(filePath, storedShape);
    if (loaded.value && storedShape(loaded.value)) {
      data = loaded.value;
    }
  }

  // Own keys only: an id such as "constructor" must not resolve to an
  // Object.prototype member and have profile data written onto it.
  function stored(id: unknown): StoredProfile | undefined {
    const key = providerId(id);
    return Object.hasOwn(data.profiles, key) ? data.profiles[key] : undefined;
  }

  function internal(id: unknown) {
    const record = stored(id);
    if (!record) return null;
    const apiKey = record.keyCipher ? decryptApiKey(record.keyCipher, masterKey) : text(record.apiKey, '', 2_000);
    return { ...record, apiKey };
  }

  function list() {
    return Object.values(data.profiles).map(redactProviderConfig).sort((a, b) => a.label.localeCompare(b.label));
  }

  function upsert(input: ProviderInput = {}) {
    return prepareUpsert(input).commit();
  }

  // Validates an edit and builds the record it would store, without storing anything. `config` is the candidate
  // exactly as the advisor would run it (with its key), so a caller can probe it first; `commit(testResult)` then
  // stores it, optionally with that probe's passing result so the profile stays activatable.
  function prepareUpsert(input: ProviderInput = {}) {
    const candidate = buildUpsertCandidate(input);
    const commit = (testResult: ProviderInput | null = null) => {
      assertUpsertCandidateCurrent(candidate);
      applyPassingProbe(candidate.record, testResult);
      storeUpsertCandidate(candidate);
      return redactProviderConfig(candidate.record);
    };
    return {
      id: candidate.normalized.id,
      changed: candidate.changed,
      config: { ...candidate.record, apiKey: candidate.apiKey },
      commit,
    };
  }

  function buildUpsertCandidate(input: ProviderInput): UpsertCandidate {
    const existing = input.id ? stored(input.id) : null;
    const normalized = normalizeProviderConfig({ ...existing, ...input }, { production, allowPrivateEndpoints });
    // Creating a profile (no id given) never replaces one that has the same name: a matching label derives
    // the same id, and the overwrite would swap the live connection and key without a test.
    assertNewProviderId(input, normalized);
    const { apiKey, rotated } = resolveUpsertApiKey(input, existing, normalized);
    // A rotated key is a new connection: the earlier test does not describe it.
    const changed = rotated || profileConnectionChanged(existing, normalized);
    const record = buildProfileRecord(existing, normalized, apiKey, changed);
    return { existing, normalized, apiKey, changed, record, existingUpdatedAt: existing?.updatedAt };
  }

  function assertNewProviderId(input: ProviderInput, normalized: Normalized) {
    if (!input.id && stored(normalized.id)) {
      throw new ProviderConfigError('A provider profile with that name already exists. Edit it, or choose another name.', 'PROFILE_EXISTS');
    }
  }

  function assertUpsertCandidateCurrent(candidate: UpsertCandidate) {
    const current = stored(candidate.normalized.id);
    // Something else edited this profile while a candidate was being probed: the probe does not describe it.
    if (current !== (candidate.existing || undefined) || current?.updatedAt !== candidate.existingUpdatedAt) {
      throw new ProviderConfigError('The profile changed while the edit was being checked; try again.', 'PROFILE_CHANGED');
    }
  }

  function applyPassingProbe(record: StoredProfile, testResult: ProviderInput | null) {
    if (testResult?.ok !== true) return;
    const safe = safeTestResult({ ...testResult, testedAt: testResult.testedAt || new Date().toISOString() });
    record.lastTest = safe;
    record.detectedProtocol = safe.protocol;
  }

  function storeUpsertCandidate(candidate: UpsertCandidate) {
    const { normalized, record } = candidate;
    const previous = data.profiles[normalized.id];
    data.profiles[normalized.id] = record;
    persistOrRollback(() => {
      if (previous) data.profiles[normalized.id] = previous;
      else delete data.profiles[normalized.id];
    });
  }

  function resolveUpsertApiKey(input: ProviderInput, existing: StoredProfile | null | undefined, normalized: Normalized) {
    const suppliedKey = text(input.apiKey, '', 2_000);
    const previous = existing ? internal(existing.id) : null;
    // A stored key never follows the profile to a different host: editing the
    // endpoint without re-entering the key would otherwise send it to whoever
    // the new URL points at.
    if (hostChangeNeedsKey(suppliedKey, previous, existing, normalized)) {
      throw new ProviderConfigError('Re-enter the API key when changing the provider endpoint.', 'API_KEY_REQUIRED');
    }
    const apiKey = suppliedKey || previous?.apiKey || '';
    if (!apiKey) throw new ProviderConfigError('An API key is required for a provider profile.', 'API_KEY_REQUIRED');
    return { apiKey, rotated: previous !== null && apiKey !== previous.apiKey };
  }

  function hostChangeNeedsKey(
    suppliedKey: string,
    previous: ReturnType<typeof internal>,
    existing: StoredProfile | null | undefined,
    normalized: Normalized,
  ) {
    if (suppliedKey) return false;
    if (!previous?.apiKey || !existing) return false;
    return hostChanged(existing.baseUrl, normalized.baseUrl);
  }

  function hostChanged(before: string, after: string) {
    try { return new URL(before).origin !== new URL(after).origin; } catch { return before !== after; }
  }

  function profileConnectionChanged(existing: StoredProfile | null | undefined, normalized: Normalized) {
    if (!existing) return true;
    if (existing.baseUrl !== normalized.baseUrl) return true;
    if (existing.model !== normalized.model) return true;
    return existing.protocol !== normalized.protocol;
  }

  function buildProfileRecord(existing: StoredProfile | null | undefined, normalized: Normalized, apiKey: string, changed: boolean): StoredProfile {
    const now = new Date().toISOString();
    const record: StoredProfile = {
      ...normalized,
      keyCipher: durable ? encryptApiKey(apiKey, masterKey) : null,
      apiKey: durable ? undefined : apiKey,
      ...profileTestState(existing, changed),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    if (!durable) delete record.keyCipher;
    return record;
  }

  function profileTestState(existing: StoredProfile | null | undefined, changed: boolean) {
    if (changed || !existing) return { detectedProtocol: null, lastTest: null };
    return {
      detectedProtocol: existing.detectedProtocol || null,
      lastTest: safeTestResult(existing.lastTest),
    };
  }

  function activate(id: unknown) {
    const record = stored(id);
    if (!record) throw new ProviderConfigError('Provider profile not found.', 'PROFILE_NOT_FOUND');
    if (record.lastTest?.ok !== true) throw new ProviderConfigError('Test the provider successfully before activating it.', 'PROFILE_NOT_TESTED');
    const previousActiveId = data.activeId;
    data.activeId = record.id;
    persistOrRollback(() => { data.activeId = previousActiveId; });
    return redactProviderConfig(record);
  }

  function markTest(id: unknown, result: ProviderInput | null | undefined, options: MatchOptions = {}) {
    const record = stored(id);
    if (!record) throw new ProviderConfigError('Provider profile not found.', 'PROFILE_NOT_FOUND');
    // A probe that finished after the profile was edited describes an older connection, so it must
    // not mark the edited profile as tested. The caller is told the write was skipped and can say so,
    // rather than reporting a probe that was never stored as a success.
    if (!markTestMatches(record, options)) return { ...redactProviderConfig(record), stale: true };
    const safe = safeTestResult({ ...result, testedAt: result?.testedAt || new Date().toISOString() });
    const previous = { lastTest: record.lastTest, detectedProtocol: record.detectedProtocol, updatedAt: record.updatedAt };
    record.lastTest = safe;
    record.detectedProtocol = safe.ok ? safe.protocol : null;
    record.updatedAt = new Date().toISOString();
    persistOrRollback(() => Object.assign(record, previous));
    return redactProviderConfig(record);
  }

  function markTestMatches(record: StoredProfile, options: MatchOptions = {}) {
    const expectedUpdatedAt = options.expectedUpdatedAt;
    if (expectedUpdatedAt && record.updatedAt !== expectedUpdatedAt) return false;
    const expectedFingerprint = options.expectedFingerprint;
    if (expectedFingerprint && connectionFingerprint(record) !== expectedFingerprint) return false;
    return true;
  }

  function remove(id: unknown) {
    const safeId = providerId(id);
    if (safeId === data.activeId) throw new ProviderConfigError('Deactivate the active provider before deleting it.', 'ACTIVE_PROFILE');
    const previous = stored(safeId);
    if (!previous) throw new ProviderConfigError('Provider profile not found.', 'PROFILE_NOT_FOUND');
    delete data.profiles[safeId];
    persistOrRollback(() => { data.profiles[safeId] = previous; });
    return true;
  }

  return Object.freeze({
    activate,
    active: () => data.activeId ? internal(data.activeId) : null,
    activePublic: () => data.activeId ? redactProviderConfig(data.profiles[data.activeId]) : null,
    get: (id: unknown) => internal(id),
    list,
    markTest,
    prepareUpsert,
    remove,
    snapshot: () => ({ version: data.version, activeId: data.activeId, profiles: list(), persistent: durable, encrypted: durable && Boolean(cipherKey) }),
    upsert,
    get writable() { return !durable || Boolean(cipherKey); },
  });
}
