import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import { BOT_RULE_VERSION } from './botStrategicContext.js';
import { buildMatchResult, safeShadowEvaluationTrace, type ActionLegalityCounts } from './botTournamentResults.js';
import { ROUND_LIMIT } from './gameData.js';
import type { Phase } from './botTurnDispatchTypes.js';

type AdvanceTime = (durationMs: unknown) => void;
type SeededCallback<T> = (scope: { advanceTime: AdvanceTime }) => T | PromiseLike<T>;
type ScopeGroup = { pending: number; finished: Promise<void>; resolveFinished(): void };
type SimulationScope = ReturnType<typeof createSeededScope>;
type RandomIntCallback = (err: Error | null, value: number) => void;
type RandomIntArgs = [number] | [number, number] | [number, RandomIntCallback] | [number, number, RandomIntCallback];

type ResultGame = Parameters<typeof buildMatchResult>[0]['game'];
type ResultPlayer = ResultGame['players'][number];
type SeatId = ResultPlayer['id'];
type SimulationPlayer = ResultPlayer & { nickname?: string; cash: number; isBot?: boolean; disconnected?: boolean };
type SimulationTile = { index?: number; ownerId?: SeatId | null; group?: string | null; price?: unknown };
type SimulationAuction = {
  active?: boolean;
  startedAt?: number;
  endsAt?: unknown;
  propertyTile?: SimulationTile | null;
  highestBid?: number;
  highestBidderId?: SeatId | null;
  participants?: readonly SeatId[];
};
type SimulationDecision = Readonly<Record<string, unknown>> & {
  phase?: string; actionId?: string | null; fallbackReason?: string | null; shadowEvaluation?: unknown;
};
type SimulationAction = {
  success?: boolean;
  noEmit?: boolean;
  botDecision?: SimulationDecision | null;
  evaluationTrace?: unknown;
} | null | undefined;
type SimulationSettings = Readonly<Record<string, unknown>> & { seatCount?: unknown };
type SimulationGame = ResultGame & {
  players: readonly SimulationPlayer[];
  settings: { startingCash?: unknown; botBrain?: string; botDifficulty?: string };
  tiles?: readonly (SimulationTile | null | undefined)[];
  getGroupTiles?(group: string): readonly SimulationTile[] | null | undefined;
  tradesCompleted?: number;
  auction?: SimulationAuction | null;
  finishAuction(): unknown;
  botDecisionSequence?: number;
  recordBotDecisionTrace(trace: SimulationDecision): unknown;
  startedAt?: number;
  globalEvent?: unknown;
};
type SimulationRoom = {
  game: SimulationGame;
  roomCode?: string;
  simulationPlayerIds: SeatId[];
  setRoomSetting(key: string, value: unknown): unknown;
  ensureBots(): unknown;
  startGame(): { success?: boolean };
  runBotAction<T extends SimulationAction>(id: SeatId, action: (actor: string) => T, ...args: unknown[]): T;
  placeAuctionBid(actor: string, amount: number): SimulationAction;
};
type CreatedRoom = Omit<SimulationRoom, 'simulationPlayerIds'> & { simulationPlayerIds?: SeatId[] };
type RoomCreation = { socketId: string; clientId: string; nickname: string; color: string; isBot: boolean; boardVariant: string };
type CallCapTracker = { calls: number; capExhaustions: number };
type CallCapStart = { calls: number; exhaustions: number };
type CapField = 'calls' | 'capExhaustions';
type DecisionContext = Readonly<Record<string, unknown>>;
type AdvisorOptions = { answers?: number; firstPosition?: number; plannerBest?: number; byPosition?: Record<string, unknown> };
type SimulationAdvisor = {
  chooseAction?(context: DecisionContext): Promise<SimulationDecision | null | undefined> | SimulationDecision | null | undefined;
  supportsChoicePhases?: boolean;
  supportsChoicePhase?(phase: Phase): boolean;
  decisionCounts?: Map<unknown, unknown>;
  callTimestamps?: unknown[];
  optionPositionStats?: AdvisorOptions | null;
  fetchImpl?: ((...args: never[]) => unknown) & { botEvalCallCapTracker?: CallCapTracker };
  aiCalls?: number;
  fallbackCalls?: number;
  failureStreak?: number;
  circuitOpenUntil?: number;
  quotaExhausted?: boolean;
  quotaProbeAt?: number;
  lastFailure?: unknown;
};
type SimulationPolicy = {
  policyId: string;
  brain?: string | null;
  difficulty?: string | null;
  advisor?: SimulationAdvisor | null;
  createAdvisor?(): SimulationAdvisor | null | undefined;
};
type AuctionChoice = { actionId: string; amount: number; decision?: SimulationDecision | null; evaluationTrace?: unknown };
interface SimulationDependencies {
  RoomManager: new () => { createRoom(options: RoomCreation): CreatedRoom };
  buildBotStrategicContext(game: SimulationGame, bot: SimulationPlayer, phase: 'auction', sequence: number): DecisionContext;
  stateFingerprint(game: SimulationGame): string;
  auctionWillingness(auction: SimulationAuction | null | undefined, bot: SimulationPlayer, game: SimulationGame): number | null;
  decideBotAuction(options: {
    auction: SimulationAuction; bot: SimulationPlayer; startingCash: unknown; game: SimulationGame;
    advisor?: SimulationAdvisor; context: DecisionContext;
  }): Promise<AuctionChoice>;
  isAuctionBotParticipant(auction: SimulationAuction, player: SimulationPlayer): boolean;
  resolvePurchaseOffer(room: SimulationRoom, bot: SimulationPlayer, result: SimulationAction): unknown;
  runBotTurn(room: SimulationRoom, bot: SimulationPlayer, advisor?: SimulationAdvisor): Promise<SimulationAction>;
  selectBotTurnTarget(game: SimulationGame): SimulationPlayer | null | undefined;
}
interface SimulationOptions {
  seed: unknown;
  policyBySeat: readonly SimulationPolicy[];
  boardVariant?: string;
  settings?: SimulationSettings;
  stepLimit?: unknown;
  callCapTracker?: CallCapTracker | null;
  captureTrace?: boolean;
  captureShadowTrace?: boolean;
}
type SeededOptions = Omit<SimulationOptions, 'seed'> & { seed: number };
type StrategyMetrics = ReturnType<typeof freshPolicyStrategyMetrics>;
type DecisionTraceEntry = { policyId: string; phase: string | undefined; actionId: string | null | undefined; state: string };
type ShadowTrace = NonNullable<ReturnType<typeof safeShadowEvaluationTrace>>;
type MatchBase = ReturnType<typeof buildMatchResult<DecisionTraceEntry[] | null>>;
type SimulationExtras = {
  shadowTrace?: ReturnType<typeof linkedShadowTrace>[];
  stallDetail: string | null;
  liveAiCalls: number;
  liveAiCapExhaustions: number;
  liveAiCallCapReached: boolean;
  liveAiFallbacks: number;
  liveAiStatus: 'stubbed' | 'cap-exhausted-fallbacks' | 'within-call-cap';
};
type AuctionOrderContext<T> = {
  seed: unknown; auctionKey: string | null; auctionOrdinal: number; auctionStartSeat: number;
  room: { game: { players: readonly T[] } };
};
interface SimulationContext extends Omit<SeededOptions, 'stepLimit'> {
  room: SimulationRoom;
  policies: SimulationPolicy[];
  actionLegalityByPolicy: Map<string, ActionLegalityCounts>;
  strategyMetricsByPolicy: Record<string, StrategyMetrics>;
  auctionEvaluations: Map<SeatId, string | null>;
  callCapTrackers: Set<CallCapTracker>;
  initialCapCounts: Map<CallCapTracker, CallCapStart>;
  advisorByPolicyId: Map<string, SimulationAdvisor>;
  decisionTrace: DecisionTraceEntry[] | null;
  shadowTraces: ShadowTrace[] | null;
  stepLimit: number;
  steps: number;
  stalls: number;
  stalled: boolean;
  stallDetail: string | null;
  consecutiveStalls: number;
  auctionOrdinal: number;
  auctionKey: string | null;
  auctionStartSeat: number;
  liveAiFallbacks: number;
  advanceTime: AdvanceTime;
}

// mulberry32: a well-mixed deterministic PRNG. The previous linear congruential
// generator alternated parity on every draw, and two consecutive dice reduced
// with % 6 therefore never matched, so the simulator never rolled doubles.
function mulberry32(initialState: number) {
  let state = initialState | 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

// The PRNG state is 32 bits wide, so a seed outside the unsigned 32-bit range was silently truncated into another seed's
// stream (seed 2^32 and seed 0 matched). Seeds are validated, and the validated value is the one reported.
export const MAX_SIMULATION_SEED = 0xFFFFFFFF;

function normalizeSimulationSeed(seedValue: unknown) {
  const seed = Number(seedValue);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > MAX_SIMULATION_SEED) {
    throw new RangeError(`Simulation seed must be an unsigned 32-bit integer (0-${MAX_SIMULATION_SEED})`);
  }
  return seed;
}

// Global functions cannot be replaced per async caller. Serialize unrelated
// top-level simulations, then dispatch through AsyncLocalStorage so nested
// scopes get their own seed and stale descendants fall back to native globals.
const simulationScopeStorage = new AsyncLocalStorage<SimulationScope>();
let seededScopeQueue = Promise.resolve<void>(undefined);

function createSeededScope(seed: number, group: ScopeGroup) {
  const nextUnitDraw = mulberry32(seed >>> 0);
  let uuidSequence = 0;
  let simulationTime = 1_700_000_000_000 + seed;
  const advanceTime: AdvanceTime = durationMs => {
    const duration = Number(durationMs);
    if (!Number.isFinite(duration) || duration < 0) throw new RangeError('Simulation time must advance by a finite non-negative duration');
    simulationTime += Math.floor(duration);
  };
  // Same [min, max) contract as crypto.randomInt.
  return {
    group,
    active: true,
    randomInt: (min: number, max: number) => min + Math.floor(nextUnitDraw() * Math.max(1, max - min)),
    randomUUID: (): ReturnType<typeof crypto.randomUUID> => `00000000-0000-4000-8000-${String(++uuidSequence).padStart(12, '0')}`,
    now: () => simulationTime,
    advanceTime,
  };
}

function runScopedCallback<T>(group: ScopeGroup, seed: number, callback: SeededCallback<T>) {
  const scope = createSeededScope(seed, group);
  group.pending += 1;
  return simulationScopeStorage.run(scope, async () => {
    try {
      return await callback({ advanceTime: scope.advanceTime });
    } finally {
      scope.active = false;
      group.pending -= 1;
      if (group.pending === 0) group.resolveFinished();
    }
  });
}

async function runSeededGroup<T>(seed: number, callback: SeededCallback<T>) {
  const originals = { randomInt: crypto.randomInt, randomUUID: crypto.randomUUID, now: Date.now };
  const readScope = () => {
    const scope = simulationScopeStorage.getStore();
    return scope?.active ? scope : null;
  };
  const nativeRandomInt = originals.randomInt as (...args: RandomIntArgs) => number | void;
  // Only the engine's synchronous min/max draws are seeded. Calls outside a
  // simulation retain every overload of the native function.
  crypto.randomInt = ((...args: RandomIntArgs) => readScope()?.randomInt(...(args as [number, number]))
    ?? nativeRandomInt.call(originals, ...args)) as typeof crypto.randomInt;
  crypto.randomUUID = (...args) => readScope()?.randomUUID() ?? originals.randomUUID(...args);
  Date.now = (...args) => readScope()?.now(...args) ?? originals.now(...args);

  let resolveFinished!: () => void;
  const group: ScopeGroup = {
    pending: 0,
    finished: new Promise<void>(resolve => { resolveFinished = resolve; }),
    resolveFinished: () => resolveFinished(),
  };
  try {
    return await runScopedCallback(group, seed, callback);
  } finally {
    // A callback may launch an unawaited nested scope. Keep the dispatchers in
    // place until every active descendant has finished, even on rejection.
    await group.finished;
    crypto.randomInt = originals.randomInt;
    crypto.randomUUID = originals.randomUUID;
    Date.now = originals.now;
  }
}

export function withSeededSimulationGlobals<T>(seedValue: unknown, callback: SeededCallback<T>) {
  const seed = normalizeSimulationSeed(seedValue);
  const parent = simulationScopeStorage.getStore();
  if (parent?.active) return runScopedCallback(parent.group, seed, callback);
  const queued = seededScopeQueue.then(() => runSeededGroup(seed, callback));
  seededScopeQueue = queued.then(() => undefined, () => undefined);
  return queued;
}

// A match ends on its own at ROUND_LIMIT, so the step budget scales with it: a 3-seat planner game spends about 3.7 steps
// per seat-round, and 12 per seat-round leaves about 3x headroom for auction bursts. A fixed 2,000-step budget censored
// every planner game before the round limit (0 of 24 finished), so win rates described unfinished positions.
export const STEPS_PER_SEAT_ROUND = 12;

export function defaultStepLimit(seatCount: unknown) {
  const seats = Math.max(2, Math.floor(Number(seatCount)) || 3);
  return ROUND_LIMIT * seats * STEPS_PER_SEAT_ROUND;
}

function resolveStepLimit(requested: unknown, seatCount: number) {
  if (requested == null) return defaultStepLimit(seatCount);
  const limit = Number(requested);
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('stepLimit must be a positive integer');
  return limit;
}

function freshPolicyStrategyMetrics() {
  return { providerCalls: 0, auctionBidCount: 0, auctionBidPremiumTotal: 0, maxAuctionBidPremium: 0, auctionBidFacePremiumTotal: 0, maxAuctionBidFacePremium: 0, completedTrades: 0, completedGroupsLost: 0, opponentGroupsBroken: 0 };
}

function linkedShadowTrace(trace: ShadowTrace, result: MatchBase, seed: number) {
  return {
    ...trace,
    linkedOutcome: {
      matchSeed: seed,
      ended: result.ended,
      winnerSeat: result.winnerSeat,
      placements: Object.values(result.placementsByPolicy).sort((left, right) => left - right),
      bankruptcies: result.bankruptcies,
      steps: result.steps,
    },
  };
}

export function createTournamentSimulation({
  RoomManager, buildBotStrategicContext, stateFingerprint, auctionWillingness, decideBotAuction, isAuctionBotParticipant,
  resolvePurchaseOffer, runBotTurn, selectBotTurnTarget,
}: SimulationDependencies) {
  // Harness economy, not the shipped room default: casino, market and globalEvents on, startingCash 500 (roomSettings default is 1500),
  // seatCount clamped to 2-3. Tournament numbers describe this variant, not a default table.
  function createSimulationRoom({ boardVariant = 'standard-40', settings = {} }: { boardVariant?: string; settings?: SimulationSettings } = {}): SimulationRoom {
    const manager = new RoomManager();
    const room = manager.createRoom({ socketId: 'simulation-host', clientId: 'simulation-host', nickname: 'SIM HOST', color: '#d74438', isBot: true, boardVariant });
    const seatCount = Math.max(2, Math.min(3, Math.floor(Number(settings.seatCount) || 3)));
    const roomSettings: Record<string, unknown> = { startingCash: 500, maxPlayers: seatCount + 1, bots: seatCount, auction: true, casino: true, market: true, globalEvents: true, ...settings };
    delete roomSettings.seatCount;
    Object.entries(roomSettings).forEach(([key, value]) => room.setRoomSetting(key, value));
    room.ensureBots();
    room.simulationPlayerIds = room.game.players.map(player => player.id);
    if (!room.startGame().success) throw new Error('Unable to start bot simulation room');
    return room as SimulationRoom;
  }

  function assertHealthyCash(game: { players: readonly { cash: number; nickname?: string }[] }) {
    game.players.forEach(player => {
      if (!Number.isFinite(player.cash) || player.cash < 0) throw new Error(`${player.nickname} has invalid cash: ${player.cash}`);
    });
  }

  function hasValidPolicyId(policy: unknown): policy is SimulationPolicy {
    if (!policy || typeof policy !== 'object') return false;
    const record = policy as { policyId?: unknown };
    if (typeof record.policyId !== 'string') return false;
    return record.policyId.trim().length > 0;
  }

  function policyIdsAreUnique(policies: readonly SimulationPolicy[]) {
    const ids = policies.map(policy => policy.policyId);
    return new Set(ids).size === ids.length;
  }

  function validatePolicyBySeat(policyBySeat: readonly SimulationPolicy[]) {
    if (!Array.isArray(policyBySeat) || policyBySeat.length < 2) throw new TypeError('policyBySeat must contain at least two policies');
    if (!policyBySeat.every(hasValidPolicyId)) throw new TypeError('Every policy must have a non-empty policyId');
    if (!policyIdsAreUnique(policyBySeat)) throw new TypeError('policyId values must be unique within a match');
  }

  function policiesInGameOrder(room: SimulationRoom, policyBySeat: readonly SimulationPolicy[], boardVariant: string | undefined) {
    if (room.game.players.length !== policyBySeat.length) {
      throw new Error(`Board ${boardVariant} started ${room.game.players.length} bot seats for ${policyBySeat.length} policies`);
    }
    return room.game.players.map(player => policyBySeat[room.simulationPlayerIds.indexOf(player.id)]);
  }

  function createLegalityCounts(policies: readonly SimulationPolicy[]): Map<string, ActionLegalityCounts> {
    return new Map(policies.map(policy => [policy.policyId, {
      actionAttempts: 0,
      legalActions: 0,
      illegalActions: 0,
      unclassifiedActions: 0,
    }]));
  }

  function recordActionLegality(counts: ActionLegalityCounts, result: SimulationAction) {
    counts.actionAttempts += 1;
    if (result?.success === true) counts.legalActions += 1;
    else if (result?.success === false) counts.illegalActions += 1;
    else counts.unclassifiedActions += 1;
  }

  function completedGroupsByPlayer(game: SimulationGame) {
    return new Map((game.players || []).map(player => {
      const groups = [...new Set((game.tiles || []).map(tile => tile?.group).filter((group): group is string => Boolean(group)))];
      const complete = groups.filter(group => {
        const tiles = game.getGroupTiles?.(group) || [];
        return tiles.length > 0 && tiles.every(tile => tile.ownerId === player.id);
      });
      return [player.id, new Set(complete)];
    }));
  }

  function recordCompletedTradeStats(input: {
    room: SimulationRoom;
    policyId: string | undefined;
    tradesBefore: number;
    groupsBefore: Map<SeatId, Set<string>>;
    strategyMetricsByPolicy: Record<string, StrategyMetrics>;
    policyByPlayer: ReadonlyMap<SeatId, string>;
    result: unknown;
  }) {
    const { room, policyId, tradesBefore, groupsBefore, strategyMetricsByPolicy, policyByPlayer, result } = input;
    const tradesAfter = Number(room.game.tradesCompleted || 0);
    if (!policyId || tradesAfter <= tradesBefore || (result as { success?: unknown } | null)?.success === false) return;
    const metrics = strategyMetricsByPolicy[policyId];
    if (metrics) metrics.completedTrades += tradesAfter - tradesBefore;
    const groupsAfter = completedGroupsByPlayer(room.game);
    groupsBefore.forEach((before, playerId) => {
      const after = groupsAfter.get(playerId) || new Set<string>();
      const lost = [...before].filter(group => !after.has(group)).length;
      if (!lost || !metrics) return;
      if (playerId === botIdForPolicy(room.game.players, policyByPlayer, policyId)) metrics.completedGroupsLost += lost;
      else metrics.opponentGroupsBroken += lost;
    });
  }

  function instrumentBotActions(room: SimulationRoom, policies: readonly SimulationPolicy[], strategyMetricsByPolicy: Record<string, StrategyMetrics>) {
    const policyByPlayer = new Map(room.game.players.map((player, seat) => [player.id, policies[seat].policyId]));
    const counts = createLegalityCounts(policies);
    const runBotAction: SimulationRoom['runBotAction'] = room.runBotAction.bind(room);
    room.runBotAction = (playerId, action, ...args) => {
      const tradesBefore = Number(room.game.tradesCompleted || 0);
      const groupsBefore = completedGroupsByPlayer(room.game);
      const result = runBotAction(playerId, action, ...args);
      const policyId = policyByPlayer.get(playerId);
      const policyCounts = counts.get(policyId!);
      if (policyCounts) recordActionLegality(policyCounts, result);
      recordCompletedTradeStats({ room, policyId, tradesBefore, groupsBefore, strategyMetricsByPolicy, policyByPlayer, result });
      return result;
    };
    return counts;
  }

  function botIdForPolicy(players: readonly SimulationPlayer[], policyByPlayer: ReadonlyMap<SeatId, string>, policyId: string) {
    return players.find(player => player.isBot && policyByPlayer.get(player.id) === policyId)?.id || null;
  }

  // Advisor state that must not survive a match boundary. A shared advisor would carry the previous match's call budget, circuit
  // breaker state and counters into the next one, forcing fallbacks for reasons unrelated to that match.
  const ADVISOR_MATCH_STATE = {
    aiCalls: 0,
    fallbackCalls: 0,
    failureStreak: 0,
    circuitOpenUntil: 0,
    quotaExhausted: false,
    quotaProbeAt: 0,
    lastFailure: null
  };

  function resetAdvisorForMatch(advisor: SimulationAdvisor | null | undefined) {
    if (!advisor || typeof advisor !== 'object') return advisor;
    if (advisor.decisionCounts instanceof Map) advisor.decisionCounts.clear();
    if (Array.isArray(advisor.callTimestamps)) advisor.callTimestamps.length = 0;
    const state: Partial<Record<keyof typeof ADVISOR_MATCH_STATE, unknown>> = advisor;
    Object.entries(ADVISOR_MATCH_STATE).forEach(([field, value]) => {
      if (field in advisor) state[field as keyof typeof ADVISOR_MATCH_STATE] = value;
    });
    const stats = advisor.optionPositionStats;
    if (stats && typeof stats === 'object') {
      stats.answers = 0;
      stats.firstPosition = 0;
      stats.plannerBest = 0;
      stats.byPosition = {};
    }
    return advisor;
  }

  // A policy may carry `createAdvisor`, giving each match its own advisor so call timestamps, circuit state, budgets and counters
  // never leak between matches. A policy that only carries an advisor shares it, so its per-match state is reset instead.
  function materializePolicy(policy: SimulationPolicy): SimulationPolicy {
    if (typeof policy.createAdvisor === 'function') return { ...policy, advisor: policy.createAdvisor() };
    return { ...policy, advisor: resetAdvisorForMatch(policy.advisor) };
  }

  function clearAdvisorDecisionCounts(policies: readonly SimulationPolicy[]) {
    for (const advisor of new Set(policies.map(policy => policy.advisor).filter((advisor): advisor is SimulationAdvisor => Boolean(advisor)))) {
      if (advisor.decisionCounts instanceof Map) advisor.decisionCounts.clear();
    }
  }

  function callCapTrackers(policyBySeat: readonly SimulationPolicy[], callCapTracker: CallCapTracker | null | undefined) {
    return new Set([
      callCapTracker,
      ...policyBySeat.map(policy => policy.advisor?.fetchImpl?.botEvalCallCapTracker),
    ].filter((tracker): tracker is CallCapTracker => Boolean(tracker)));
  }

  function initialCallCapCounts(trackers: ReadonlySet<CallCapTracker>): Map<CallCapTracker, CallCapStart> {
    return new Map([...trackers].map(tracker => [tracker, { calls: tracker.calls, exhaustions: tracker.capExhaustions }]));
  }

  function advisorFacade(policy: SimulationPolicy, seed: number, decisionIndexes: Map<string, number>): SimulationAdvisor {
    return {
      supportsChoicePhases: policy.advisor?.supportsChoicePhases,
      supportsChoicePhase: typeof policy.advisor?.supportsChoicePhase === 'function'
        ? phase => policy.advisor!.supportsChoicePhase!(phase)
        : undefined,
      chooseAction: context => {
        const policyDecisionIndex = decisionIndexes.get(policy.policyId) || 0;
        decisionIndexes.set(policy.policyId, policyDecisionIndex + 1);
        return policy.advisor!.chooseAction!({ ...context, simulationSeed: seed, policyId: policy.policyId, policyDecisionIndex });
      },
    };
  }

  function createAdvisorFacades(policies: readonly SimulationPolicy[], seed: number) {
    const indexes = new Map<string, number>();
    return new Map(policies.map(policy => [policy.policyId, advisorFacade(policy, seed, indexes)]));
  }

  function createSimulationContext(options: SeededOptions, advanceTime: AdvanceTime): SimulationContext {
    const room = createSimulationRoom({ boardVariant: options.boardVariant, settings: { ...options.settings, seatCount: options.policyBySeat.length } });
    const policies = policiesInGameOrder(room, options.policyBySeat, options.boardVariant).map(materializePolicy);
    const strategyMetricsByPolicy = Object.fromEntries(policies.map(policy => [policy.policyId, freshPolicyStrategyMetrics()]));
    const actionLegalityByPolicy = instrumentBotActions(room, policies, strategyMetricsByPolicy);
    clearAdvisorDecisionCounts(options.policyBySeat);
    const trackers = callCapTrackers(options.policyBySeat, options.callCapTracker);
    return {
      ...options,
      room,
      policies,
      actionLegalityByPolicy,
      strategyMetricsByPolicy,
      auctionEvaluations: new Map(),
      callCapTrackers: trackers,
      initialCapCounts: initialCallCapCounts(trackers),
      advisorByPolicyId: createAdvisorFacades(policies, options.seed),
      decisionTrace: options.captureTrace ? [] : null,
      shadowTraces: options.captureShadowTrace ? [] : null,
      stepLimit: resolveStepLimit(options.stepLimit, options.policyBySeat.length),
      steps: 0,
      stalls: 0,
      stalled: false,
      stallDetail: null,
      consecutiveStalls: 0,
      auctionOrdinal: 0,
      auctionKey: null,
      auctionStartSeat: 0,
      liveAiFallbacks: 0,
      advanceTime,
    };
  }

  // Seats respond to an auction in a cycle, never in fixed seat order: a fixed order let seat 0 always open and answer first
  // (one seat won 11 of 12 auctions at cash 1500). The opening seat advances one per auction, offset by the match seed.
  function auctionResponseOrder<T extends { id: SeatId }>(context: AuctionOrderContext<T>, auction: SimulationAuction) {
    const { players } = context.room.game;
    const key = `${auction.startedAt || 0}:${auction.propertyTile?.index ?? 'x'}`;
    if (context.auctionKey !== key) {
      context.auctionKey = key;
      context.auctionStartSeat = ((Number(context.seed) >>> 0) + context.auctionOrdinal) % players.length;
      context.auctionOrdinal += 1;
    }
    const bidderSeat = players.findIndex(player => player.id === auction.highestBidderId);
    const first = bidderSeat >= 0 ? bidderSeat + 1 : context.auctionStartSeat;
    return players.map((_, offset) => players[(first + offset) % players.length]);
  }

  function currentBot(context: SimulationContext) {
    const { game } = context.room;
    const auction = game.auction;
    return auction?.active
      ? auctionResponseOrder(context, auction).find(player => isAuctionBotParticipant(auction, player)
        && context.auctionEvaluations.get(player.id) !== simulationAuctionIdentity(auction, player))
      : selectBotTurnTarget(game);
  }

  function auctionIdentityFields(auction: SimulationAuction) {
    return {
      startedAt: auction.startedAt || 0,
      tileIndex: auction.propertyTile?.index ?? null,
      highestBid: Number(auction.highestBid || 0),
      highestBidderId: auction.highestBidderId || null,
      participants: [...(auction.participants || [])],
    };
  }

  function botIdentityFields(bot: SimulationPlayer | null | undefined) {
    return {
      botId: bot?.id || null,
      botCash: Number(bot?.cash || 0),
      botBankrupt: bot?.bankrupt === true,
      botDisconnected: bot?.disconnected === true,
    };
  }

  function simulationAuctionIdentity(auction: SimulationAuction | null | undefined, bot: SimulationPlayer | null | undefined) {
    if (!auction) return null;
    return JSON.stringify({ ...auctionIdentityFields(auction), ...botIdentityFields(bot) });
  }

  function decisionTraceEntry(context: SimulationContext, policy: SimulationPolicy, phase: DecisionTraceEntry['phase'], actionId: DecisionTraceEntry['actionId']): DecisionTraceEntry {
    return { policyId: policy.policyId, phase, actionId, state: stateFingerprint(context.room.game) };
  }

  function appendDecisionTrace(context: SimulationContext, entry: DecisionTraceEntry) {
    if (context.decisionTrace) context.decisionTrace.push(entry);
  }

  function appendShadowTrace(context: SimulationContext, trace: ShadowTrace | null) {
    if (trace && context.shadowTraces) context.shadowTraces.push(trace);
  }

  function trackLiveAiFallback(context: SimulationContext, reason: string | null | undefined) {
    if (reason === 'live-call-cap') context.liveAiFallbacks += 1;
  }

  function buildAuctionDecisionContext(context: SimulationContext, game: SimulationGame, bot: SimulationPlayer, policy: SimulationPolicy) {
    const decisionSequence = Number(game.botDecisionSequence || 0);
    // The live path passes the advisor the game and these fields as well; a
    // missing context would ignore difficulty and use a flat reserve.
    return {
      botId: bot.id,
      botBrain: policy.brain || 'no-ai',
      botDifficulty: policy.difficulty || 'table',
      gameId: `simulation:${context.room.roomCode || 'match'}:${game.startedAt || 'pending'}`,
      decisionSequence,
      ruleVersion: BOT_RULE_VERSION,
      ...buildBotStrategicContext(game, bot, 'auction', decisionSequence),
      event: game.globalEvent
    };
  }

  function recordSimulationAuctionBid(
    context: SimulationContext,
    policy: SimulationPolicy,
    auction: SimulationAuction,
    choice: AuctionChoice,
    projectedValue: number | null,
  ) {
    const premium = Math.max(0, Number(choice.amount || 0) - (Number.isFinite(projectedValue) ? projectedValue! : Number(auction.propertyTile?.price || 0)));
    const facePremium = Math.max(0, Number(choice.amount || 0) - Number(auction.propertyTile?.price || 0));
    const metrics = context.strategyMetricsByPolicy[policy.policyId];
    metrics.auctionBidCount += 1;
    metrics.auctionBidPremiumTotal += premium;
    metrics.maxAuctionBidPremium = Math.max(metrics.maxAuctionBidPremium, premium);
    metrics.auctionBidFacePremiumTotal += facePremium;
    metrics.maxAuctionBidFacePremium = Math.max(metrics.maxAuctionBidFacePremium, facePremium);
  }

  function applySimulationAuctionChoice(
    context: SimulationContext, bot: SimulationPlayer, policy: SimulationPolicy,
    { auction, choice, projectedValue }: { auction: SimulationAuction; choice: AuctionChoice; projectedValue: number | null }
  ) {
    const result = choice.actionId === 'auction:bid'
      ? context.room.runBotAction(bot.id, actor => context.room.placeAuctionBid(actor, choice.amount))
      : { success: true, noEmit: true };
    if (choice.actionId !== 'auction:bid' || !result?.success) return;
    recordSimulationAuctionBid(context, policy, auction, choice, projectedValue);
  }

  function recordSimulationAuctionChoice(context: SimulationContext, game: SimulationGame, policy: SimulationPolicy, choice: AuctionChoice) {
    const trace = { ...choice.decision, phase: 'auction', actionId: choice.actionId };
    const evaluation = safeShadowEvaluationTrace(choice.evaluationTrace, policy.policyId);
    if (evaluation) delete trace.shadowEvaluation;
    game.recordBotDecisionTrace(trace);
    appendShadowTrace(context, evaluation);
    appendDecisionTrace(context, decisionTraceEntry(context, policy, 'auction', choice.actionId));
  }

  async function runAuctionAction(context: SimulationContext, bot: SimulationPlayer, policy: SimulationPolicy, auction: SimulationAuction) {
    const { game } = context.room;
    const auctionVersion = simulationAuctionIdentity(auction, bot);
    const projectedValue = auctionWillingness(auction, bot, game);
    const decisionContext = buildAuctionDecisionContext(context, game, bot, policy);
    const choice = await decideBotAuction({
      auction,
      bot,
      startingCash: game.settings.startingCash,
      game,
      advisor: context.advisorByPolicyId.get(policy.policyId),
      context: decisionContext,
    });
    trackLiveAiFallback(context, choice.decision?.fallbackReason);
    if (simulationAuctionIdentity(game.auction, bot) !== auctionVersion) return;
    context.auctionEvaluations.set(bot.id, auctionVersion);
    applySimulationAuctionChoice(context, bot, policy, { auction, choice, projectedValue });
    recordSimulationAuctionChoice(context, game, policy, choice);
    return { waiting: choice.actionId === 'auction:wait' };
  }

  function recordOrdinaryAction(context: SimulationContext, bot: SimulationPlayer, policy: SimulationPolicy, result: SimulationAction) {
    const decision = result ? result.botDecision : null;
    trackLiveAiFallback(context, decision?.fallbackReason);
    if (decision) context.room.game.recordBotDecisionTrace(decision);
    const evaluation = safeShadowEvaluationTrace(result ? result.evaluationTrace : undefined, policy.policyId);
    appendShadowTrace(context, evaluation);
    resolvePurchaseOffer(context.room, bot, result);
    appendDecisionTrace(context, decisionTraceEntry(context, policy, decision?.phase, decision?.actionId));
  }

  async function runOrdinaryAction(context: SimulationContext, bot: SimulationPlayer, policy: SimulationPolicy) {
    const result = await runBotTurn(context.room, bot, context.advisorByPolicyId.get(policy.policyId));
    recordOrdinaryAction(context, bot, policy, result);
  }

  async function runActiveBotAction(context: SimulationContext, bot: SimulationPlayer, policy: SimulationPolicy) {
    const game = context.room.game;
    const previousBrain = game.settings.botBrain;
    const previousDifficulty = game.settings.botDifficulty;
    const aiCallsBefore = Number(policy.advisor?.aiCalls || 0);
    game.settings.botBrain = policy.brain || 'no-ai';
    game.settings.botDifficulty = policy.difficulty || 'table';
    try {
      if (game.auction?.active) return await runAuctionAction(context, bot, policy, game.auction);
      await runOrdinaryAction(context, bot, policy);
    } finally {
      const metrics = context.strategyMetricsByPolicy[policy.policyId];
      metrics.providerCalls += Math.max(0, Number(policy.advisor?.aiCalls || 0) - aiCallsBefore);
      game.settings.botBrain = previousBrain;
      game.settings.botDifficulty = previousDifficulty;
    }
  }

  function stallDiagnostic(context: SimulationContext, bot: SimulationPlayer | null, seat: number) {
    if (!bot) return '';
    const decisions = context.decisionTrace?.slice(-8).map(({ policyId, phase, actionId }) => ({ policyId, phase, actionId }));
    if (!decisions) return '';
    const auction = context.room.game.auction || {};
    return `; actor ${bot.id} seat ${seat} auction ${JSON.stringify({
      active: auction.active,
      participants: auction.participants,
      highestBid: auction.highestBid,
      highestBidderId: auction.highestBidderId,
    })}; recent decisions ${JSON.stringify(decisions)}`;
  }

  function recordStall(context: SimulationContext, before: string, bot: SimulationPlayer | null = null, seat = -1) {
    if (before !== stateFingerprint(context.room.game)) {
      context.consecutiveStalls = 0;
      return;
    }
    context.stalls += 1;
    context.consecutiveStalls += 1;
    if (context.consecutiveStalls >= 8) {
      const detail = stallDiagnostic(context, bot, seat);
      throw new SimulationStallError(`Simulation stalled for 8 consecutive steps (seed ${context.seed})${detail}`);
    }
  }

  function finishNoBotStep(context: SimulationContext, before: string) {
    const game = context.room.game;
    const auction = game.auction;
    const endsAt = Number(auction?.endsAt);
    if (auction?.active && (!Number.isFinite(endsAt) || Date.now() >= endsAt)) game.finishAuction();
    else if (auction?.active) {
      context.steps += 1;
      context.consecutiveStalls = 0;
      assertHealthyCash(game);
      return;
    }
    context.steps += 1;
    recordStall(context, before);
    assertHealthyCash(game);
  }

  async function runBotStep(context: SimulationContext, bot: SimulationPlayer, before: string) {
    const seat = context.room.game.players.indexOf(bot);
    const policy = context.policies[seat];
    if (!policy) throw new Error(`No policy configured for seat ${seat}`);
    const actionResult = await runActiveBotAction(context, bot, policy);
    context.steps += 1;
    assertHealthyCash(context.room.game);
    if (actionResult?.waiting) {
      context.consecutiveStalls = 0;
      return;
    }
    recordStall(context, before, bot, seat);
  }

  class SimulationStallError extends Error {}

  async function runSimulationSteps(context: SimulationContext) {
    while (context.room.game.started && context.steps < context.stepLimit && !context.stalled) {
      context.advanceTime(1_000);
      const before = stateFingerprint(context.room.game);
      const bot = currentBot(context);
      try {
        if (!bot) finishNoBotStep(context, before);
        else await runBotStep(context, bot, before);
      } catch (error) {
        // A stall is a measured outcome (completionKind 'stall'), not a crash that
        // discards every other match in the campaign.
        if (!(error instanceof SimulationStallError)) throw error;
        context.stalled = true;
        context.stallDetail = error.message;
      }
    }
  }

  function callCapTotal(trackers: ReadonlySet<CallCapTracker>, initialCounts: ReadonlyMap<CallCapTracker, CallCapStart>, field: CapField) {
    return [...trackers].reduce((sum, tracker) => sum + tracker[field] - initialCounts.get(tracker)![field === 'calls' ? 'calls' : 'exhaustions'], 0);
  }

  function finalizeMatch(context: SimulationContext): MatchBase & SimulationExtras {
    const result: MatchBase & Partial<SimulationExtras> = buildMatchResult(context.room, {
      seed: context.seed,
      policyBySeat: context.policies,
      steps: context.steps,
      stepLimit: context.stepLimit,
      stalled: context.stalled,
      decisionTrace: context.decisionTrace,
      actionLegalityByPolicy: context.actionLegalityByPolicy,
      strategyMetricsByPolicy: context.strategyMetricsByPolicy,
    });
    if (context.shadowTraces) result.shadowTrace = context.shadowTraces.map(trace => linkedShadowTrace(trace, result, context.seed));
    result.stalls = context.stalls;
    result.stallDetail = context.stallDetail;
    result.liveAiCalls = callCapTotal(context.callCapTrackers, context.initialCapCounts, 'calls');
    result.liveAiCapExhaustions = callCapTotal(context.callCapTrackers, context.initialCapCounts, 'capExhaustions');
    result.liveAiCallCapReached = result.liveAiCapExhaustions > 0;
    result.liveAiFallbacks = context.liveAiFallbacks;
    result.liveAiStatus = context.callCapTrackers.size === 0
      ? 'stubbed'
      : result.liveAiCallCapReached ? 'cap-exhausted-fallbacks' : 'within-call-cap';
    return result as MatchBase & SimulationExtras;
  }

  async function simulateBotMatch(options: SimulationOptions) {
    validatePolicyBySeat(options.policyBySeat);
    // The seed is validated and normalized once, so the match reports the seed
    // that actually ran, not the raw value that was truncated into it.
    const seed = normalizeSimulationSeed(options.seed);
    const startedAt = performance.now();
    const result = await withSeededSimulationGlobals(seed, async ({ advanceTime }) => {
      const context = createSimulationContext({ ...options, seed }, advanceTime);
      await runSimulationSteps(context);
      return finalizeMatch(context);
    });
    result.seed = seed;
    return Object.assign(result, { runtimeMs: Math.max(0, Math.round(performance.now() - startedAt)) });
  }

  return { createSimulationRoom, assertHealthyCash, auctionResponseOrder, simulateBotMatch };
}
