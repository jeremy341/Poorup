import dns from 'node:dns/promises';
import { connectionFingerprint, envProfile, ProviderConfigError, redactProviderConfig, type ProviderProtocol } from './aiProviderModel.js';
import type { createAiProviderStore } from './aiProviderStore.js';
import { probeProvider, type ProbeOutcome, type ProviderProbeFetch } from './aiProviderProbe.js';
import {
  pinnedProviderRequest, safePinnedProviderFetch, type ProviderRequest, type ProviderRequestOptions, type ProviderResponse, type ResolveHost,
} from './aiProviderTransport.js';

type Store = ReturnType<typeof createAiProviderStore>;
type StoredConfig = NonNullable<ReturnType<Store['get']>>;
type ProviderConfig = Pick<StoredConfig, 'apiKey' | 'baseUrl' | 'model' | 'protocol' | 'timeoutMs' | 'maxDecisionsPerGame' | 'label' | 'allowPrivateEndpoints'> & {
  detectedProtocol?: ProviderProtocol | null;
};
type AdvisorOptions = {
  apiKey: string; endpoint: string; model: string; protocol: ProviderProtocol;
  timeoutMs: number; maxDecisionsPerGame: number; providerName: string;
};
type AdvisorFetch = (input: string, options?: ProviderRequestOptions) => Promise<ProviderResponse>;
type Advisor = {
  fetchImpl?: AdvisorFetch;
  configureProvider?(options: AdvisorOptions): unknown;
  getHealth?(): unknown;
};
type Options = {
  store?: Store;
  advisor?: Advisor;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: ProviderProbeFetch;
  resolveHost?: ResolveHost;
  requestImpl?: ProviderRequest;
};
type ProbeResult = ProbeOutcome | { ok: false; stale: true; protocol: null; reason: 'stale'; latencyMs: number; testedAt: string };

export function createAiProviderManager({ store, advisor, env = process.env, fetchImpl = globalThis.fetch, resolveHost = dns.lookup, requestImpl = pinnedProviderRequest }: Options = {}) {
  const production = String(env.NODE_ENV || '').trim().toLowerCase() === 'production';
  let activeAllowsPrivateEndpoints = false;
  const environmentProfile = envProfile(env, production);
  const advisorFetch = advisor?.fetchImpl;
  const safeAdvisorFetch: AdvisorFetch | null = typeof advisorFetch === 'function'
    ? async (input, options = {}) => safePinnedProviderFetch(input, options, { resolveHost, allowPrivateEndpoints: activeAllowsPrivateEndpoints, requestImpl })
    : null;
  let activeSource: 'environment' | 'profile' = 'environment';

  function apply(config: ProviderConfig | null | undefined) {
    if (!config || typeof advisor?.configureProvider !== 'function') return false;
    activeAllowsPrivateEndpoints = !production && config.allowPrivateEndpoints === true;
    advisor.configureProvider({
      apiKey: config.apiKey,
      endpoint: config.baseUrl,
      model: config.model,
      protocol: config.detectedProtocol || config.protocol,
      timeoutMs: config.timeoutMs,
      maxDecisionsPerGame: config.maxDecisionsPerGame,
      providerName: config.label,
    });
    if (safeAdvisorFetch) advisor.fetchImpl = safeAdvisorFetch;
    return true;
  }

  function initialize() {
    let persisted: StoredConfig | null | undefined;
    try { persisted = store?.active?.(); } catch { /* missing master key fails closed */ }
    if (persisted) {
      activeSource = 'profile';
      apply(persisted);
      return;
    }
    if (environmentProfile) apply(environmentProfile);
  }

  // The one connection test. The test route and the edit of the active provider both go through it.
  function runProbe(config: ProviderConfig) {
    return probeProvider(config, fetchImpl, () => Date.now(), {
      resolveHost,
      allowPrivateEndpoints: !production && config.allowPrivateEndpoints === true,
      requestImpl,
    });
  }

  async function test(id: unknown): Promise<ProbeResult> {
    const config = store?.get?.(id);
    if (!config) throw new ProviderConfigError('Provider profile not found.', 'PROFILE_NOT_FOUND');
    // The profile the probe is about: if it is edited or replaced while the
    // probe is in flight, the answer does not describe it.
    const expectedUpdatedAt = config.updatedAt || null;
    const expectedFingerprint = connectionFingerprint(config);
    const result = await runProbe(config);
    const marked = store!.markTest(id, result, { expectedUpdatedAt, expectedFingerprint });
    if ((marked as typeof marked & { stale?: boolean })?.stale === true) return { ok: false, stale: true, protocol: null, reason: 'stale', latencyMs: result.latencyMs, testedAt: result.testedAt };
    return result;
  }

  function activate(id: unknown) {
    const config = store!.get(id);
    const result = store!.activate(id);
    activeSource = 'profile';
    apply(config);
    return result;
  }

  // Editing the active profile (rotated key, new endpoint) reaches the advisor, so the old key stops.
  // A change to the live connection (key, endpoint, model, protocol) is never applied here: it must pass
  // a connection test first, which only update() can run.
  function upsert(input?: Record<string, unknown>) {
    const staged = store!.prepareUpsert(input);
    if (staged.changed && isActiveProfile(staged.id)) {
      throw new ProviderConfigError('Changing the active provider connection needs a passing connection test first.', 'TEST_REQUIRED');
    }
    return finishUpsert(staged.commit());
  }

  function isActiveProfile(id: string) { return Boolean(id) && store!.activePublic?.()?.id === id; }

  function finishUpsert(saved: ReturnType<Store['upsert']>) {
    if (saved?.id && isActiveProfile(saved.id)) apply(store!.active());
    return saved;
  }

  // Edits a profile. When the profile is active and its connection changes, the candidate is probed with the same
  // test the test route runs, before anything is stored or applied. A failing candidate is dropped: the previous
  // config stays stored and running. Resolves { profile, test? } or { rejected: true, test, active }.
  async function update(input: Record<string, unknown> = {}) {
    const staged = store!.prepareUpsert(input);
    if (!(staged.changed && isActiveProfile(staged.id))) return { profile: finishUpsert(staged.commit()) };
    const result = await runProbe(staged.config);
    if (result.ok !== true) return { rejected: true, test: result, active: activePublicStatus() };
    return { profile: finishUpsert(staged.commit(result)), test: result };
  }
  function remove(id: unknown) { return store!.remove(id); }
  function list() {
    const profiles = store?.list?.() || [];
    if (!store?.active?.() && environmentProfile) profiles.unshift(redactProviderConfig(environmentProfile));
    return profiles;
  }

  function activePublicStatus() {
    const publicActive = store?.activePublic?.();
    if (publicActive) return { ...publicActive, source: activeSource };
    if (environmentProfile) return redactProviderConfig(environmentProfile);
    return null;
  }

  initialize();
  return Object.freeze({
    activate,
    active: activePublicStatus,
    initialize,
    list,
    remove,
    status: () => ({
      active: activePublicStatus(),
      provider: typeof advisor?.getHealth === 'function' ? advisor.getHealth() : null,
      storage: store?.snapshot?.() || null,
    }),
    test,
    update,
    upsert,
  });
}
