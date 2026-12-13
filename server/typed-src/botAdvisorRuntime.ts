// House advice, optional advice gates, and decision interpretation. Actual HTTP
// transport and context serialization remain in the injected adapter.
import { performance } from 'node:perf_hooks';
import type {
  AdvisorBrain, AdvisorContext, AdvisorDependencies, AdvisorFailure, AdvisorGameBudget, AdvisorPlannerEvaluation,
  AdvisorNumber, AdvisorOptions, AdvisorProtocol, AdvisorProviderResult, AdvisorReply, AdvisorStatus,
  AdvisorStatusListener, AdvisorSuccessReply, AdvisorTransportHost, ConfiguredAdvisorOptions, LocalCandidate,
  ParsedAdvisorDecision, PositionStats, ProviderCandidate, SerializedAdvisorOptions,
} from './botAdvisorTypes.js';

export const BOT_ADVISOR_PROMPT_VERSION = 'poorup-advisor-2026-09-25';

type ScoredChoice = { candidate: LocalCandidate; score: number; index: number };
type UntrustedReply = { actionId?: unknown; parameters?: unknown; confidence?: unknown; reasonCode?: unknown } | null | undefined;

export function createBotAdvisorRuntime({
  NO_AI_POLICY_VERSION, DIFFICULTY_CONFIG, normalizeBrain, normalizeDifficulty, normalizeRolloutBudget, planningHorizon,
  plannerEvaluations, nothingBeatsPassing, actionKindFromId, extractProviderText, environmentProviderProfile,
  refuseUnguardedFetch, transport,
}: AdvisorDependencies) {
  // A remote advisor needs enough time to reason about the complete table. The
  // deterministic brain remains the immediate fallback if this budget expires.
  const DEFAULT_TIMEOUT_MS = 4000;
  const DEFAULT_MAX_DECISIONS_PER_GAME = 240;
  // Process-wide provider spend ceiling over a rolling hour. Operators
  // set POORUP_AI_CALLS_PER_HOUR; this default only keeps an unset host bounded.
  const DEFAULT_MAX_CALLS_PER_HOUR = 6000;
  const CALL_BUDGET_WINDOW_MS = 60 * 60 * 1000;
  // A game quiet for this long may lose its budget entry once the table is full.
  const GAME_BUDGET_IDLE_MS = 30 * 60 * 1000;
  const GAME_BUDGET_CAP = 1000;
  const DEFAULT_CIRCUIT_COOLDOWN_MS = 30_000;
  const CIRCUIT_FAILURE_THRESHOLD = 2;
  // HTTP 402 means the account is out of credit: it stays off until a probe call
  // succeeds. HTTP 429 only means "slow down", so it is a bounded cooldown.
  const QUOTA_REPROBE_MS = 10 * 60_000;
  const MAX_RATE_LIMIT_COOLDOWN_MS = 5 * 60_000;
  const AI_CHOICE_PHASES = new Set(['vote', 'trade', 'contract', 'sponsorship', 'payment', 'auction']);
  const DETERMINISTIC_CHOICE_PHASES = new Set(['trade', 'contract', 'payment']);
  const elapsedMilliseconds = (startedAt: number) => Math.max(0, Math.round(performance.now() - startedAt));
  function normalizeProviderProtocol(value: unknown): AdvisorProtocol {
    const protocol = String(value || 'auto').trim().toLowerCase().replace(/[_ -]+/g, '-');
    if (protocol === 'chat-completions' || protocol === 'chatcompletion') return 'chat';
    if (protocol === 'response' || protocol === 'response-api') return 'responses';
    return ['auto', 'chat', 'responses'].includes(protocol) ? (protocol as AdvisorProtocol) : 'auto';
  }

  function scoredRisk(entry: { candidate: LocalCandidate }) {
    return Number(entry.candidate.risk) || 0;
  }

  function compareScoredChoices(a: ScoredChoice, b: ScoredChoice) {
    return b.score - a.score || scoredRisk(a) - scoredRisk(b) || a.index - b.index;
  }

  function supportsForecast(evaluation: AdvisorPlannerEvaluation | undefined) {
    const status = evaluation?.projectionStatus;
    return status === 'projected' || status === 'neutral';
  }

  function scoreCandidates(candidates: readonly LocalCandidate[], context: AdvisorContext) {
    const planned = plannerEvaluations(context, candidates);
    const evaluated = candidates.map((candidate, index) => {
      const future = planned?.get(candidate.id);
      return { candidate, index, future };
    });
    const hasProjected = evaluated.some(entry => supportsForecast(entry.future));
    const scored = evaluated.map(entry => {
      const { candidate, future, index } = entry;
      const supported = supportsForecast(future);
      const score = supported
        ? Number(future?.score) || 0
        : hasProjected ? Number.NEGATIVE_INFINITY : Number(candidate.score) || 0;
      return { candidate, score, index, future };
    });
    scored.sort(compareScoredChoices);
    return scored;
  }

  function deterministicChoice(candidates: readonly LocalCandidate[] = [], difficulty: unknown = 'table', context: AdvisorContext = {}) {
    const safeDifficulty = normalizeDifficulty(difficulty);
    const config = DIFFICULTY_CONFIG[safeDifficulty];
    const rolloutBudget = normalizeRolloutBudget(context?.rolloutBudget, config.rolloutBudget);
    const scored = scoreCandidates(candidates, { ...context, botDifficulty: safeDifficulty });
    const selected = scored[0]?.candidate || null;
    if (!selected) return null;
    const strategicScore = scored[0]?.future?.score;
    return {
      actionId: selected.id,
      confidence: config.confidence,
      reasonCode: `deterministic-${safeDifficulty}`,
      fallback: true,
      planningHorizon: planningHorizon(safeDifficulty),
      policyVersion: NO_AI_POLICY_VERSION,
      rolloutBudget,
      strategicScore: typeof strategicScore === 'number' && Number.isFinite(strategicScore) ? Math.round(strategicScore * 100) / 100 : null
    };
  }

  function advisorActionId(payload: UntrustedReply, candidates: readonly ProviderCandidate[]) {
    const actionId = typeof payload?.actionId === 'string' ? payload.actionId : '';
    if (!actionId) return '';
    return candidates.some(candidate => (candidate.actionId || candidate.id) === actionId) ? actionId : '';
  }

  function isAllowedParameter(key: string, value: unknown, schema: ProviderCandidate['parameterRanges'], candidate: ProviderCandidate | undefined): value is number {
    const range = schema?.[key];
    if (!range || range.type !== 'integer') return false;
    if (typeof value !== 'number' || !Number.isInteger(value)) return false;
    if (value < range.minimum || value > range.maximum) return false;
    if (key !== 'amount' || !Array.isArray(candidate?.amountOptions)) return true;
    return candidate.amountOptions.includes(value);
  }

  function advisorParameters(payload: UntrustedReply, candidate: ProviderCandidate | undefined) {
    const supplied = payload?.parameters;
    const schema = candidate?.parameterRanges;
    if (supplied == null) return schema && Object.keys(schema).length ? null : {};
    return validateSuppliedParameters(supplied, candidate, schema);
  }

  function validateSuppliedParameters(supplied: unknown, candidate: ProviderCandidate | undefined, schema: ProviderCandidate['parameterRanges']) {
    if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied)) return null;
    const allowedKeys = new Set(Object.keys(schema || {}));
    if (Object.keys(supplied).some(key => !allowedKeys.has(key))) return null;
    const parameters: Record<string, number> = {};
    for (const [key, value] of Object.entries(supplied as Record<string, unknown>)) {
      if (!isAllowedParameter(key, value, schema, candidate)) return null;
      parameters[key] = value;
    }
    return parameters;
  }

  function advisorConfidence(payload: UntrustedReply) {
    const confidence = Number(payload?.confidence);
    if (!Number.isFinite(confidence)) return null;
    if (confidence < 0 || confidence > 1) return null;
    return confidence;
  }

  function advisorReasonCode(payload: NonNullable<UntrustedReply>) {
    if (typeof payload.reasonCode !== 'string') return 'advisor';
    return payload.reasonCode.slice(0, 40);
  }

  function parseAdvisorResponse(payload: UntrustedReply, candidates: readonly ProviderCandidate[]): ParsedAdvisorDecision | null {
    const actionId = advisorActionId(payload, candidates);
    if (!actionId || !payload) return null;
    const candidate = candidates.find(entry => (entry.actionId || entry.id) === actionId);
    const parameters = advisorParameters(payload, candidate);
    if (!parameters) return null;
    const confidence = advisorConfidence(payload);
    if (confidence === null) return null;
    return { actionId, ...(Object.keys(parameters).length ? { parameters } : {}), confidence, reasonCode: advisorReasonCode(payload), fallback: false };
  }

  function decorateFallback<T extends object>(decision: T | null, context: AdvisorContext, reason: string, startedAt: number) {
    return {
      ...(decision || {}),
      provider: 'deterministic',
      fallback: true,
      fallbackReason: reason,
      effectiveBrain: 'no-ai',
      brain: normalizeBrain(context?.botBrain),
      difficulty: normalizeDifficulty(context?.botDifficulty),
      latencyMs: elapsedMilliseconds(startedAt)
    };
  }

  function classifyHttpFailure(status: number | undefined) {
    if (status === 401 || status === 403) return 'credentials';
    if (status === 402) return 'quota';
    if (status === 429) return 'rate-limit';
    if (status === 408 || status === 504) return 'timeout';
    return 'provider';
  }

  // Seconds or an HTTP date, clamped so a hostile header cannot park the advisor.
  function retryAfterMs(response: AdvisorProviderResult | undefined) {
    const raw = response?.headers?.get?.('retry-after');
    if (raw == null || raw === '') return 0;
    const seconds = Number(raw);
    const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - Date.now();
    return Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_RATE_LIMIT_COOLDOWN_MS) : 0;
  }

  function aiDecisionMetadata({ decision, context, mode, model, startedAt }: { decision: NonNullable<AdvisorReply['decision']>; context: AdvisorContext; mode: AdvisorBrain; model: string; startedAt: number }) {
    return {
      ...decision,
      provider: 'ai',
      model,
      brain: mode,
      effectiveBrain: 'ai',
      difficulty: normalizeDifficulty(context.botDifficulty),
      fallback: false,
      latencyMs: elapsedMilliseconds(startedAt)
    };
  }

  function shadowEvaluation(aiDecision: ReturnType<typeof aiDecisionMetadata>, houseDecision: { actionId?: string; fallback: boolean }, response: AdvisorReply, context: AdvisorContext) {
    return {
      actionKind: actionKindFromId(aiDecision.actionId),
      deterministicActionKind: actionKindFromId(houseDecision.actionId),
      agreement: houseDecision.actionId === aiDecision.actionId,
      phase: String(context.phase || 'pre-roll').slice(0, 24),
      candidateCoverage: response.coverage || {
        totalCount: context.candidates!.length,
        sentCount: Math.min(32, context.candidates!.length),
        omittedCount: Math.max(0, context.candidates!.length - 32),
        omittedByKind: {}
      },
      provider: aiDecision.provider,
      model: aiDecision.model,
      promptVersion: BOT_ADVISOR_PROMPT_VERSION,
      fallback: houseDecision.fallback === true,
      modelFallback: aiDecision.fallback === true,
      latencyMs: aiDecision.latencyMs,
      fallbackReason: 'shadow-mode'
    };
  }

  function isInfrastructureFailure(reason: string) {
    return ['timeout', 'network', 'provider', 'rate-limit', 'live-call-cap'].includes(reason);
  }

  // The identity of the provider connection: a different key, endpoint, model or protocol is a different provider.
  // An edit leaving all four alone (a renamed profile, a changed decision budget) is not a new connection, so the
  // health and quota of the running provider still describe it.
  function providerConnection(advisor: Pick<AdvisorTransportHost, 'apiKey' | 'endpoint' | 'model' | 'protocol'>) {
    return JSON.stringify([advisor.apiKey || '', advisor.endpoint || '', advisor.model || '', advisor.protocol || '']);
  }

  class DeterministicAdvisor {
    declare defaultMode: AdvisorBrain;
    declare supportsChoicePhases: boolean;

    constructor({ defaultMode = 'no-ai' } = {}) {
      this.defaultMode = normalizeBrain(defaultMode);
      this.supportsChoicePhases = false;
    }

    supportsChoicePhase(phase: string) {
      return DETERMINISTIC_CHOICE_PHASES.has(phase);
    }

    async chooseAction(context: AdvisorContext = {}) {
      const startedAt = performance.now();
      const decision = deterministicChoice(context.candidates || [], context.botDifficulty, context);
      const reason = context.fallbackReason || (normalizeBrain(context.botBrain) === 'no-ai' ? 'no-ai-mode' : this.defaultMode === 'no-ai' ? 'no-ai-provider' : 'deterministic');
      return decorateFallback(decision, context, reason, startedAt);
    }

    getHealth() {
      return {
        provider: 'deterministic',
        state: 'healthy',
        aiConfigured: false,
        fallbackAvailable: true,
        fallbackCount: 0
      };
    }

    getPublicStatus(): AdvisorStatus {
      return { state: 'unconfigured', revision: 0, reason: 'missing-credentials' };
    }

    subscribeProviderStatus() {
      return () => {};
    }
  }

  class AiAdvisor {
    declare apiKey: string;
    declare endpoint: string;
    declare model: string;
    declare protocol: AdvisorProtocol;
    declare providerName: string;
    declare timeoutMs: AdvisorNumber;
    declare maxTokens: number;
    declare maxDecisionsPerGame: number;
    declare maxCallsPerHour: number;
    declare callTimestamps: number[];
    declare circuitCooldownMs: number;
    declare shadow: boolean;
    declare supportsChoicePhases: boolean;
    declare fetchImpl: AdvisorOptions['fetchImpl'];
    declare fallback: DeterministicAdvisor;
    declare failureStreak: number;
    declare circuitOpenUntil: number;
    declare quotaExhausted: boolean;
    declare quotaProbeAt: number;
    declare lastFailure: AdvisorFailure | null;
    declare aiCalls: number;
    declare fallbackCalls: number;
    declare decisionCounts: Map<string, AdvisorGameBudget>;
    declare optionPositionStats: PositionStats;
    declare providerStatusListeners: Set<AdvisorStatusListener>;
    declare providerStatusRevision: number;
    declare providerStatusSignature: string;
    declare configurationRevision: number;

    constructor({
      apiKey,
      endpoint = 'https://api.deepseek.com/chat/completions',
      model = 'deepseek-v4-flash',
      protocol = 'auto',
      providerName = 'ai',
      timeoutMs = DEFAULT_TIMEOUT_MS,
      maxTokens = 500,
      maxDecisionsPerGame = DEFAULT_MAX_DECISIONS_PER_GAME,
      maxCallsPerHour = DEFAULT_MAX_CALLS_PER_HOUR,
      circuitCooldownMs = DEFAULT_CIRCUIT_COOLDOWN_MS,
      shadow = false,
      fetchImpl = refuseUnguardedFetch
    }: AdvisorOptions = {}) {
      this.apiKey = apiKey || '';
      this.endpoint = endpoint;
      this.model = model;
      this.protocol = normalizeProviderProtocol(protocol);
      this.providerName = String(providerName || 'ai').slice(0, 80) || 'ai';
      this.timeoutMs = timeoutMs;
      // Token budget for the JSON-only structured choice response. Env-overridable,
      // clamped 80..10000.
      this.maxTokens = Math.max(80, Math.min(10000, Math.floor(Number(maxTokens) || 500)));
      this.maxDecisionsPerGame = Math.max(1, Math.floor(Number(maxDecisionsPerGame) || DEFAULT_MAX_DECISIONS_PER_GAME));
      this.maxCallsPerHour = Math.max(1, Math.floor(Number(maxCallsPerHour) || DEFAULT_MAX_CALLS_PER_HOUR));
      this.callTimestamps = [];
      this.circuitCooldownMs = Math.max(1000, Number(circuitCooldownMs) || DEFAULT_CIRCUIT_COOLDOWN_MS);
      this.shadow = shadow === true;
      this.supportsChoicePhases = true;
      this.fetchImpl = fetchImpl;
      this.fallback = new DeterministicAdvisor();
      this.failureStreak = 0;
      this.circuitOpenUntil = 0;
      this.quotaExhausted = false;
      this.quotaProbeAt = 0;
      this.lastFailure = null;
      this.aiCalls = 0;
      this.fallbackCalls = 0;
      this.decisionCounts = new Map();
      this.optionPositionStats = { answers: 0, firstPosition: 0, plannerBest: 0, byPosition: {} };
      this.providerStatusListeners = new Set();
      this.providerStatusRevision = 0;
      this.providerStatusSignature = '';
      this.configurationRevision = 0;
    }

    supportsChoicePhase(phase: string) {
      return AI_CHOICE_PHASES.has(phase);
    }

    async fallbackDecision(context: AdvisorContext, reason: string, startedAt = performance.now()) {
      this.fallbackCalls += 1;
      const decision = await this.fallback.chooseAction({ ...context, fallbackReason: reason });
      return decorateFallback(decision, context, reason, startedAt);
    }

    // An exhausted account is re-tested now and then (one call per window) so a
    // top-up recovers without an admin re-saving the provider.
    quotaProbeDue() {
      if (!this.quotaProbeAt || Date.now() < this.quotaProbeAt) return false;
      this.quotaProbeAt = Date.now() + QUOTA_REPROBE_MS;
      this.circuitOpenUntil = 0;
      return true;
    }

    circuitIsOpen() {
      if (!this.circuitOpenUntil) return false;
      if (Date.now() < this.circuitOpenUntil) return true;
      this.circuitOpenUntil = 0;
      this.failureStreak = 0;
      this.publishProviderStatus();
      return false;
    }

    consumeGameBudget(gameId: AdvisorContext['gameId'], botId: AdvisorContext['botId']) {
      if (!gameId) return true;
      const gameKey = String(gameId).slice(0, 120);
      const botKey = String(botId || 'unassigned').slice(0, 120);
      const game = this.gameBudget(gameKey);
      const used = game.bots.get(botKey) || 0;
      if (used >= this.maxDecisionsPerGame) return false;
      game.bots.set(botKey, used + 1);
      game.touchedAt = Date.now();
      this.evictIdleGameBudgets();
      return true;
    }

    gameBudget(gameKey: string) {
      let game = this.decisionCounts.get(gameKey);
      if (!game) {
        game = { bots: new Map<string, number>(), touchedAt: 0 };
        this.decisionCounts.set(gameKey, game);
      }
      return game;
    }

    // Only idle games are forgotten, oldest first. Dropping a live game's entry
    // must not reset its spent budget, or a long game regains its full allowance
    // whenever enough other games were created.
    evictIdleGameBudgets() {
      if (this.decisionCounts.size <= GAME_BUDGET_CAP) return;
      const cutoff = Date.now() - GAME_BUDGET_IDLE_MS;
      for (const [gameKey, game] of this.decisionCounts) {
        if (this.decisionCounts.size <= GAME_BUDGET_CAP) break;
        if (game.touchedAt <= cutoff) this.decisionCounts.delete(gameKey);
      }
    }

    // Refunds one decision when the provider produced no usable answer. The
    // process-wide call cap is not refunded: it bounds what was actually sent.
    refundGameBudget(gameId: AdvisorContext['gameId'], botId: AdvisorContext['botId']) {
      if (!gameId) return;
      const game = this.decisionCounts.get(String(gameId).slice(0, 120));
      const botKey = String(botId || 'unassigned').slice(0, 120);
      const used = game?.bots.get(botKey) || 0;
      if (used > 0) game!.bots.set(botKey, used - 1);
    }

    // Rolling hour of provider calls across every game in this process.
    consumeProcessBudget() {
      const now = Date.now();
      while (this.callTimestamps.length && this.callTimestamps[0] <= now - CALL_BUDGET_WINDOW_MS) this.callTimestamps.shift();
      if (this.callTimestamps.length >= this.maxCallsPerHour) return false;
      this.callTimestamps.push(now);
      return true;
    }

    registerFailure(reason: string, retryAfter = 0) {
      this.lastFailure = { reason, at: new Date().toISOString() };
      if (reason === 'quota' || reason === 'credentials') {
        this.quotaExhausted = reason === 'quota';
        this.quotaProbeAt = this.quotaExhausted ? Date.now() + QUOTA_REPROBE_MS : 0;
        this.circuitOpenUntil = Date.now() + this.circuitCooldownMs;
        this.publishProviderStatus();
        return;
      }
      if (reason === 'rate-limit') {
        // Throttling is not an outage: cool down for as long as the provider asked
        // and never mark the account exhausted.
        this.circuitOpenUntil = Date.now() + Math.max(this.circuitCooldownMs, retryAfter);
        this.publishProviderStatus();
        return;
      }
      this.failureStreak += 1;
      if (this.failureStreak >= CIRCUIT_FAILURE_THRESHOLD) this.circuitOpenUntil = Date.now() + this.circuitCooldownMs;
      this.publishProviderStatus();
    }

    registerSuccess() {
      this.quotaExhausted = false;
      this.quotaProbeAt = 0;
      this.failureStreak = 0;
      this.lastFailure = null;
      this.circuitOpenUntil = 0;
      this.publishProviderStatus();
    }

    getPublicStatus(): AdvisorStatus {
      let state: AdvisorStatus['state'] = 'healthy';
      let reason: AdvisorStatus['reason'] = null;
      if (this.quotaExhausted) {
        state = 'quota-exhausted';
        reason = 'credits-exhausted';
      } else if (!this.apiKey) {
        state = 'unconfigured';
        reason = 'missing-credentials';
      } else if (this.circuitOpenUntil && Date.now() < this.circuitOpenUntil) {
        state = 'cooldown';
        reason = 'provider-cooldown';
      }
      return { state, revision: this.providerStatusRevision, reason };
    }

    publishProviderStatus() {
      const current = this.getPublicStatus();
      const signature = `${current.state}:${current.reason || ''}`;
      if (signature === this.providerStatusSignature) return current;
      this.providerStatusSignature = signature;
      this.providerStatusRevision += 1;
      const status = { ...current, revision: this.providerStatusRevision };
      this.providerStatusListeners.forEach(listener => {
        try { listener(status); } catch { /* observer failures cannot affect bot turns */ }
      });
      return status;
    }

    subscribeProviderStatus(listener: AdvisorStatusListener) {
      if (typeof listener !== 'function') return () => {};
      this.providerStatusListeners.add(listener);
      listener(this.publishProviderStatus());
      return () => this.providerStatusListeners.delete(listener);
    }

    resetProviderHealth() {
      this.failureStreak = 0;
      this.circuitOpenUntil = 0;
      this.quotaExhausted = false;
      this.quotaProbeAt = 0;
      this.lastFailure = null;
      return this.publishProviderStatus();
    }

    private updateProviderLimits(config: ConfiguredAdvisorOptions) {
      if (Number.isFinite(Number(config.timeoutMs))) this.timeoutMs = Math.max(1_000, Math.min(60_000, Math.floor(Number(config.timeoutMs))));
      if (Number.isFinite(Number(config.maxDecisionsPerGame))) this.maxDecisionsPerGame = Math.max(1, Math.min(10_000, Math.floor(Number(config.maxDecisionsPerGame))));
    }

    configureProvider(config: ConfiguredAdvisorOptions = {}) {
      const previousConnection = providerConnection(this);
      this.apiKey = String(config.apiKey || '');
      this.endpoint = String(config.endpoint || config.baseUrl || this.endpoint || '');
      this.model = String(config.model || this.model || 'deepseek-v4-flash').slice(0, 120);
      this.protocol = normalizeProviderProtocol(config.protocol);
      this.providerName = String(config.providerName || this.providerName || 'deepseek').slice(0, 80) || 'deepseek';
      this.updateProviderLimits(config);
      // Only a different connection invalidates the answers that are in flight
      // and the health of the provider that was running.
      if (providerConnection(this) !== previousConnection) {
        this.configurationRevision += 1;
        this.resetProviderHealth();
      }
      return { endpoint: this.endpoint, model: this.model, protocol: this.protocol, revision: this.configurationRevision };
    }

    async chooseAction(context: AdvisorContext = {}) {
      const startedAt = performance.now();
      const mode = normalizeBrain(context.botBrain);
      const fallbackReason = this.advisorPreflightFailure(context, mode);
      if (fallbackReason) return this.fallbackDecision(context, fallbackReason, startedAt);

      this.aiCalls += 1;
      const response = await this.requestAdvisorAction(context);
      if (response.decision) return this.successfulAdvisorDecision(response, context, mode, startedAt);
      const reason = response.reason || 'provider';
      // A provider that was reconfigured under the answer is not a failure of
      // the new connection: no failure is registered and the decision is free
      if (reason === 'provider-reconfigured') {
        this.refundGameBudget(context.gameId, context.botId);
        return this.fallbackDecision(context, reason, startedAt);
      }
      this.registerFailure(reason, response.retryAfterMs);
      if (isInfrastructureFailure(reason) || response.refund === true) this.refundGameBudget(context.gameId, context.botId);
      return this.fallbackDecision(context, reason, startedAt);
    }

    advisorPreflightFailure(context: AdvisorContext, mode: AdvisorBrain) {
      if (mode === 'no-ai') return 'no-ai-mode';
      if (!context.candidates?.length) return 'no-candidates';
      // Nothing to choose between: the house engine answers, no paid call, no budget spent.
      if (nothingBeatsPassing(context)) return 'phase-resolution';
      if (!this.apiKey) return 'missing-credentials';
      if (this.quotaExhausted && !this.quotaProbeDue()) return 'quota-exhausted';
      if (this.circuitIsOpen()) return 'circuit-open';
      if (!this.consumeGameBudget(context.gameId, context.botId)) return 'game-budget';
      if (!this.consumeProcessBudget()) {
        this.refundGameBudget(context.gameId, context.botId);
        return 'process-budget';
      }
      return '';
    }

    async successfulAdvisorDecision(response: AdvisorSuccessReply, context: AdvisorContext, mode: AdvisorBrain, startedAt: number) {
      this.registerSuccess();
      const aiDecision = aiDecisionMetadata({ decision: response.decision, context, mode, model: this.model, startedAt });
      if (!this.shadow) return aiDecision;
      const houseDecision = await this.fallbackDecision(context, 'shadow-mode', startedAt);
      return { ...houseDecision, shadowEvaluation: shadowEvaluation(aiDecision, houseDecision, response, context) };
    }

    getHealth() {
      const state = this.quotaExhausted ? 'quota-exhausted' : this.circuitIsOpen() ? 'open' : this.apiKey ? 'healthy' : 'unconfigured';
      return {
        provider: this.providerName,
        model: this.model,
        protocol: this.protocol,
        state,
        aiConfigured: Boolean(this.apiKey),
        fallbackAvailable: true,
        failureStreak: this.failureStreak,
        aiCalls: this.aiCalls,
        fallbackCount: this.fallbackCalls,
        shadow: this.shadow,
        lastFailure: this.lastFailure,
        budgetLimit: this.maxDecisionsPerGame,
        optionPositionBias: { ...this.optionPositionStats, byPosition: { ...this.optionPositionStats.byPosition } }
      };
    }

    advisorUserPrompt(context: AdvisorContext = {}) {
      return transport.advisorUserPrompt.call(this, context);
    }

    advisorRequestPayload(context: AdvisorContext) {
      return transport.advisorRequestPayload.call(this, context);
    }

    responsesRequestPayload(context: AdvisorContext) {
      return transport.responsesRequestPayload.call(this, context);
    }

    // This method returns the transport's original promise, with no second await.
    requestAdvisorAction(context: AdvisorContext, configurationRevision = this.configurationRevision) {
      return transport.requestAdvisorAction.call(this, context, configurationRevision);
    }

    sendAdvisorRequest(protocol: AdvisorProtocol, context: AdvisorContext, controller: AbortController) {
      return transport.sendAdvisorRequest.call(this, protocol, context, controller);
    }

    async advisorResponseResult(response: AdvisorProviderResult | undefined, serialized: SerializedAdvisorOptions, protocol: AdvisorProtocol, configurationRevision: number): Promise<AdvisorReply> {
      // The provider was reconfigured while this answer was in flight, so it says nothing about the new connection.
      // It is neither a failure of the new provider nor a billable decision. Checked before the status, so a stale
      // answer cannot open the circuit of the new provider.
      if (configurationRevision !== this.configurationRevision) return { decision: null, reason: 'provider-reconfigured', refund: true };
      if (!response?.ok) return { decision: null, reason: classifyHttpFailure(response?.status), retryAfterMs: retryAfterMs(response) };
      const payload = await response.json();
      const decision = this.parseAdvisorPayload(payload, serialized.snapshot.candidates, protocol);
      const liveCandidate = decision && serialized.tokenToCandidate.get(decision.actionId);
      // A usable answer that names no legal candidate gave no decision to bill
      // for: the decision falls back and the budget is refunded.
      if (!decision || !liveCandidate) return { decision: null, reason: 'invalid-response', refund: true };
      const position = this.recordOptionPosition(serialized, decision.actionId);
      return {
        decision: { ...decision, actionId: liveCandidate.id, ...position },
        coverage: {
          totalCount: serialized.shortlist.totalCount,
          sentCount: serialized.shortlist.candidates.length,
          omittedCount: serialized.shortlist.omittedCount,
          omittedByKind: serialized.shortlist.omittedByKind
        }
      };
    }

    // Where in the shuffled list the model's answer sat, and where the planner's best was.
    recordOptionPosition(serialized: SerializedAdvisorOptions, token: string) {
      const { count, plannerBestPosition } = serialized.presentation;
      const optionPosition = [...serialized.tokenToCandidate.keys()].indexOf(token) + 1;
      if (count < 2 || optionPosition < 1) return {};
      const stats = this.optionPositionStats;
      stats.answers += 1;
      if (optionPosition === 1) stats.firstPosition += 1;
      if (optionPosition === plannerBestPosition) stats.plannerBest += 1;
      stats.byPosition[optionPosition] = (stats.byPosition[optionPosition] || 0) + 1;
      return { optionPosition, optionCount: count, plannerBestPosition };
    }

    parseAdvisorPayload(json: unknown, candidates: readonly ProviderCandidate[], protocol = this.protocol) {
      try {
        const content = extractProviderText(json, protocol);
        const parsed = typeof content === 'string' ? JSON.parse(content.trim()) : content;
        return parseAdvisorResponse(parsed as UntrustedReply, candidates);
      } catch {
        return null;
      }
    }
  }

  function advisorEnvironmentConnection(env: NodeJS.ProcessEnv | null) {
    // A profile that fails validation leaves the advisor unconfigured. The
    // provider manager then decides; no key goes through an unguarded path.
    const profile = environmentProviderProfile(env);
    return {
      apiKey: profile?.apiKey || '',
      endpoint: profile?.baseUrl || undefined,
      model: profile?.model || 'deepseek-v4-flash',
      protocol: profile?.protocol || 'auto'
    };
  }

  function firstEnvironmentSetting(env: NodeJS.ProcessEnv | null, primary: string, fallbackKey: string | null, fallback: string | number) {
    return env?.[primary] || (fallbackKey ? env?.[fallbackKey] : undefined) || fallback;
  }

  function shadowEnabled(value: unknown) {
    return ['true', '1', 'on'].includes(String(value || '').trim().toLowerCase());
  }

  function advisorEnvironmentBudget(env: NodeJS.ProcessEnv | null) {
    return {
      timeoutMs: firstEnvironmentSetting(env, 'POORUP_AI_TIMEOUT_MS', 'DEEPSEEK_TIMEOUT_MS', DEFAULT_TIMEOUT_MS),
      maxTokens: firstEnvironmentSetting(env, 'POORUP_AI_MAX_TOKENS', 'DEEPSEEK_MAX_TOKENS', 500),
      maxDecisionsPerGame: firstEnvironmentSetting(env, 'POORUP_AI_DECISIONS', 'POORUP_BOT_AI_DECISIONS', DEFAULT_MAX_DECISIONS_PER_GAME),
      maxCallsPerHour: firstEnvironmentSetting(env, 'POORUP_AI_CALLS_PER_HOUR', null, DEFAULT_MAX_CALLS_PER_HOUR),
      shadow: shadowEnabled(env?.POORUP_BOT_AI_SHADOW)
    };
  }

  function createBotAdvisor(env: NodeJS.ProcessEnv | null = process.env) {
    const requested = String(env?.POORUP_BOT_BRAIN || env?.POORUP_BOT_ADVISOR || 'auto').trim().toLowerCase();
    if (requested === 'no-ai' || requested === 'deterministic') return new DeterministicAdvisor({ defaultMode: 'no-ai' });
    return new AiAdvisor({ ...advisorEnvironmentConnection(env), ...advisorEnvironmentBudget(env) });
  }

  return { AiAdvisor, DeterministicAdvisor, createBotAdvisor };
}
