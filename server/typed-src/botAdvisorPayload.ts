// Build the original allowlisted, privacy-scrubbed payload for optional bot advice.
import type { evaluateCandidate, normalizeRolloutBudget, planningHorizon, rankCandidates } from '../botFuturePlanner.js';
import type { PlannerCandidate, PlannerSnapshot } from './botPlannerScoringTypes.js';
import type { AdvisorDifficulty, ProviderCandidate } from './botAdvisorTypes.js';
import { actionKindFromId, candidateEvaluation, shortlistAdvisorCandidates } from './botAdvisorShortlist.js';

type PlannerEvaluation = ReturnType<typeof evaluateCandidate>;
type ProviderScalar = number | boolean | string;
type Parameters = NonNullable<ProviderCandidate['parameterRanges']>;
type PayloadCandidate = PlannerCandidate & Readonly<Record<string, unknown>> & {
  choiceId?: string;
  propertyIndex?: number | null;
  parameterRanges?: Parameters;
  amountOptions?: readonly number[];
};
type ProviderOption = Record<string, unknown> & {
  actionId: string;
  choice?: string;
  tileIndex?: number;
  choiceId?: string;
  parameterRanges?: Parameters;
  amountOptions?: readonly number[];
  offer?: Readonly<Record<string, ProviderScalar>>;
};
type ProviderSnapshot = Record<string, unknown> & { candidates: ProviderOption[] };
type DecisionEntry = { actionId?: string; sequence?: number; phase?: string; fallback?: boolean; success?: boolean; strategicScore?: number | null; reasonCode?: string };
type ActionRate = { actionId?: string; attempts?: number; successes?: number };
type DecisionStats = { decisions?: number; successes?: number; failures?: number; actionRates?: readonly ActionRate[]; phaseRates?: readonly (ActionRate & { phase?: string })[] };
type ObligationContext = NonNullable<PlannerSnapshot['obligations']> & {
  auction?: { tileIndex?: number } | null;
  trade?: Pick<PlannerCandidate, 'givePropertyIndexes' | 'requestPropertyIndexes'> | null;
  contract?: { propertyIndex?: number | null; collateralTileIndex?: number | null } | null;
};
export type PayloadContext<Candidate extends PayloadCandidate = PayloadCandidate> = Omit<PlannerSnapshot, 'obligations'> & {
  contextVersion?: string;
  gameId?: string | number;
  decisionSequence?: number;
  phase?: string;
  botDifficulty?: string;
  rolloutBudget?: unknown;
  candidates?: readonly Candidate[];
  ruleVersion?: string;
  turn?: unknown;
  table?: unknown;
  obligations?: ObligationContext;
  event?: { phase?: string; roundsRemaining?: number; effects?: unknown } | null;
  recentDecisions?: readonly DecisionEntry[];
  decisionMemory?: DecisionStats;
  opponentSummaries?: readonly unknown[];
};
interface PayloadDependencies {
  BOT_CONTEXT_VERSION: string;
  DIFFICULTY_CONFIG: Readonly<Record<AdvisorDifficulty, { rolloutBudget: number }>>;
  normalizeDifficulty(value: unknown): AdvisorDifficulty;
  rankCandidates: typeof rankCandidates;
  planningHorizon: typeof planningHorizon;
  normalizeRolloutBudget: typeof normalizeRolloutBudget;
}

const PROVIDER_CONTEXT_FIELDS = new Set(['contextVersion', 'ruleVersion', 'phase', 'roundNumber', 'botDifficulty', 'planningHorizon', 'botState', 'turn', 'recentDecisions', 'decisionMemory', 'board', 'opponentSummaries', 'table', 'obligations', 'rulesDigest', 'activeEvent', 'event', 'marketQuotes', 'marketQuoteHistory', 'candidates', 'candidateCoverage']);
// Identifier keys are private (playerId, tile_id); the id test is case-sensitive so
// money fields that merely end in the letters "id" (highestBid, paid) reach the model.
const PRIVATE_PROVIDER_ID_KEYS = /^id$|[a-z0-9]Ids?$|_ids?$/;
const PRIVATE_PROVIDER_KEYS = /^(?:.*(?:credential|token|secret|apikey|accesskey|privatekey|authorization)|text|reasoning|rationale)$/i;

function sanitizeProviderValue(value: Readonly<Record<string, unknown>>): Record<string, unknown>;
function sanitizeProviderValue(value: unknown): unknown;
function sanitizeProviderValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeProviderValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => ['actionId', 'choiceId'].includes(key) || !(PRIVATE_PROVIDER_ID_KEYS.test(key) || PRIVATE_PROVIDER_KEYS.test(key)))
    .map(([key, entry]) => [key, sanitizeProviderValue(entry)]));
}

const PROVIDER_CANDIDATE_FIELDS = ['kind', 'score', 'risk', 'cost', 'stake', 'amount', 'minimumAmount', 'maximumAmount', 'totalDue', 'remaining', 'premiumRate', 'durationRounds', 'expectedRent', 'expectedRisk', 'expectedCashFlow', 'expectedMarketEdge', 'expectedMarketPnl', 'expectedMovePercent', 'fee', 'projectedLiquidity', 'futureScore', 'estimatedNetWorthDelta', 'planningHorizon', 'projectionStatus', 'policyVersion', 'rolloutBudget', 'tileIndex', 'propertyIndex', 'collateralTileIndex', 'houseCount', 'choiceId', 'side', 'quantity', 'color', 'permanent'];
const PROVIDER_OFFER_FIELDS = ['kind', 'amount', 'premiumRate', 'durationRounds', 'propertyIndex', 'collateralTileIndex', 'equityShare', 'equityControl', 'conversionShare', 'permanent'];
const PROVIDER_STRING_FIELDS = new Set(['choiceId', 'side', 'color', 'projectionStatus', 'policyVersion']);

function validProviderScalar(value: unknown): value is number | boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'boolean';
}

function providerKindString(key: string, value: unknown): value is string {
  if (key !== 'kind') return false;
  if (typeof value !== 'string') return false;
  return /^[a-z0-9-]{1,40}$/i.test(value);
}

function providerNamedString(key: string, value: unknown): value is string {
  if (!PROVIDER_STRING_FIELDS.has(key)) return false;
  if (typeof value !== 'string') return false;
  return /^[a-z0-9_-]{1,40}$/i.test(value);
}

function providerCandidateField(key: string, value: unknown): { include: true; value: ProviderScalar } | { include: false } {
  if (validProviderScalar(value)) return { include: true, value };
  if (providerKindString(key, value)) return { include: true, value };
  if (providerNamedString(key, value)) return { include: true, value };
  return { include: false };
}

function copyProviderCandidateFields(candidate: PayloadCandidate, dto: ProviderOption) {
  PROVIDER_CANDIDATE_FIELDS.forEach(key => {
    const field = providerCandidateField(key, candidate?.[key]);
    if (field.include) dto[key] = field.value;
  });
}

function addProviderChoiceKind(dto: ProviderOption, choiceKind: string) {
  if (/^[a-z-]{1,32}$/i.test(choiceKind)) dto.choice = choiceKind;
}

function addProviderChoiceTile(dto: ProviderOption, choiceKind: string, choiceIndex: string) {
  if (!/^(?:mortgage|sell)$/.test(choiceKind)) return;
  if (!/^\d+$/.test(choiceIndex || '')) return;
  dto.tileIndex = Number(choiceIndex);
}

function addProviderPlainChoiceId(dto: ProviderOption, candidate: PayloadCandidate, choiceIndex: string) {
  if (choiceIndex) return;
  if (candidate.choiceId !== undefined && /^[a-z0-9_-]{1,40}$/i.test(candidate.choiceId)) dto.choiceId = candidate.choiceId;
}

function addProviderChoiceFields(candidate: PayloadCandidate, dto: ProviderOption) {
  if (candidate?.kind !== 'choice') return;
  if (typeof candidate.choiceId !== 'string') return;
  const [choiceKind, choiceIndex] = candidate.choiceId.split(':');
  addProviderChoiceKind(dto, choiceKind);
  addProviderChoiceTile(dto, choiceKind, choiceIndex);
  addProviderPlainChoiceId(dto, candidate, choiceIndex);
}

function providerOffer(candidate: PayloadCandidate) {
  if (!candidate?.offer || typeof candidate.offer !== 'object') return null;
  const offer: Record<string, ProviderScalar> = {};
  PROVIDER_OFFER_FIELDS.forEach(key => {
    const value = (candidate.offer as Readonly<Record<string, unknown>>)[key];
    if (validProviderScalar(value)) offer[key] = value;
    else if (typeof value === 'string' && /^[a-z0-9_-]{1,32}$/i.test(value)) offer[key] = value;
  });
  return Object.keys(offer).length ? offer : null;
}

function validIntegerAmountRange(range: Parameters['amount'] | undefined) {
  if (!range) return false;
  if (range.type !== 'integer') return false;
  if (!Number.isInteger(range.minimum)) return false;
  if (!Number.isInteger(range.maximum)) return false;
  return range.minimum <= range.maximum;
}

function addProviderAuctionOptions(candidate: PayloadCandidate, dto: ProviderOption) {
  if (candidate?.kind !== 'auction-bid') return;
  const range = candidate.parameterRanges?.amount;
  if (!range) return;
  if (validIntegerAmountRange(range)) {
    dto.parameterRanges = { amount: { type: 'integer', minimum: range.minimum, maximum: range.maximum } };
  }
  const options = Array.isArray(candidate.amountOptions) ? candidate.amountOptions.filter(Number.isInteger) : [];
  if (options.length) dto.amountOptions = options;
}

function providerCandidate(candidate: PayloadCandidate, actionId: string) {
  const dto: ProviderOption = { actionId };
  copyProviderCandidateFields(candidate, dto);
  addProviderAuctionOptions(candidate, dto);
  addProviderChoiceFields(candidate, dto);
  const offer = providerOffer(candidate);
  if (offer) dto.offer = offer;
  return dto;
}

function addBoardIndex(indexes: Set<number>, value: unknown) {
  const index = Number(value);
  if (Number.isInteger(index)) indexes.add(index);
}

// A payment choice names its tile in the choice id (mortgage:5, sell:9): the
// candidates carry no tile of their own, so the board of that phase is read
// from the choice.
function paymentChoiceTileIndex(candidate: PayloadCandidate) {
  const fromChoice = /^(?:mortgage|sell):(\d+)$/.exec(String(candidate?.choiceId || ''));
  if (fromChoice) return Number(fromChoice[1]);
  const fromId = /^debt:(?:mortgage|sell):(\d+)$/.exec(String(candidate?.id || ''));
  return fromId ? Number(fromId[1]) : undefined;
}

function paymentBoardIndexes(candidates: readonly PayloadCandidate[]) {
  const indexes = new Set<number>();
  candidates.forEach(candidate => {
    addBoardIndex(indexes, candidate.tileIndex ?? candidate.propertyIndex);
    addBoardIndex(indexes, paymentChoiceTileIndex(candidate));
  });
  return indexes;
}

function tradeBoardIndexes(context: PayloadContext) {
  const indexes = new Set<number>();
  const trade = context.obligations?.trade || {};
  [...(trade.givePropertyIndexes || []), ...(trade.requestPropertyIndexes || [])].forEach(value => addBoardIndex(indexes, value));
  return indexes;
}

function contractBoardIndexes(context: PayloadContext) {
  const indexes = new Set<number>();
  addBoardIndex(indexes, context.obligations?.contract?.propertyIndex);
  addBoardIndex(indexes, context.obligations?.contract?.collateralTileIndex);
  return indexes;
}

function phaseBoardIndexes(context: PayloadContext, phase: string, candidates: readonly PayloadCandidate[]) {
  if (phase === 'auction') return new Set([Number(context.obligations?.auction?.tileIndex)]);
  if (phase === 'payment') return paymentBoardIndexes(candidates);
  if (phase === 'trade') return tradeBoardIndexes(context);
  if (phase === 'contract') return contractBoardIndexes(context);
  return new Set();
}

function phaseBoard(context: PayloadContext, phase: string, candidates: readonly PayloadCandidate[]) {
  const board = Array.isArray(context.board) ? context.board : [];
  if (phase === 'pre-roll' || phase === 'post-roll') return board.slice(0, 64);
  const indexes = phaseBoardIndexes(context, phase, candidates);
  return board.filter(tile => indexes.has(Number(tile.index))).slice(0, 16);
}

function scrubDecisionHistory(context: PayloadContext) {
  const recentDecisions = (Array.isArray(context.recentDecisions) ? context.recentDecisions : []).slice(-6).map(entry => ({
    sequence: entry.sequence,
    phase: entry.phase,
    actionKind: actionKindFromId(entry.actionId),
    fallback: entry.fallback === true,
    success: entry.success !== false,
    strategicScore: entry.strategicScore,
    reasonCode: entry.reasonCode
  }));
  const decisionMemory = context.decisionMemory || { decisions: 0, successes: 0, failures: 0, actionRates: [], phaseRates: [] };
  return {
    recentDecisions,
    decisionMemory: {
      decisions: decisionMemory.decisions || 0,
      successes: decisionMemory.successes || 0,
      failures: decisionMemory.failures || 0,
      actionRates: (decisionMemory.actionRates || []).slice(-8).map(entry => ({
        actionKind: actionKindFromId(entry.actionId),
        attempts: entry.attempts,
        successes: entry.successes
      })),
      phaseRates: (decisionMemory.phaseRates || []).slice(-8).map(entry => ({ phase: entry.phase, attempts: entry.attempts, successes: entry.successes }))
    }
  };
}

// Option-ID bias (Zheng et al., ICLR 2024): the shortlist is best-first, so a model that echoes the first
// option looked like good play. The order the model sees is a seeded shuffle (per room and decision), and
// the token maps back to the real candidate. The position of every answer is counted.
function hashSeed(text: string) {
  let hash = 2166136261;
  for (const char of String(text)) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededUnitDraws(seed: string) {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function presentationOrder<Item>(items: readonly Item[], seed: string) {
  const order = [...items];
  const nextDraw = seededUnitDraws(seed);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(nextDraw() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order;
}

function presentationSeed(context: PayloadContext) {
  return `${context.gameId || 'poorup'}:${context.decisionSequence || 0}:${context.phase || 'pre-roll'}:option-order`;
}

function annotateProviderCandidate(candidate: PayloadCandidate, evaluation: PlannerEvaluation | null): PayloadCandidate {
  if (!evaluation) return candidate;
  const projected = evaluation.projectionStatus === 'projected';
  const details = {
    ...candidate,
    projectionStatus: evaluation.projectionStatus,
    policyVersion: evaluation.policyVersion,
    planningHorizon: evaluation.horizon
  };
  if (!projected) return { ...details, rolloutBudget: evaluation.rolloutBudget };
  return {
    ...details,
    futureScore: evaluation.score,
    estimatedNetWorthDelta: evaluation.estimatedNetWorthDelta,
    rolloutBudget: evaluation.rolloutBudget,
    expectedRent: evaluation.expectedRent,
    expectedRisk: evaluation.expectedRisk,
    expectedCashFlow: evaluation.expectedCashFlow,
    expectedMarketEdge: evaluation.expectedMarketEdge,
    projectedLiquidity: evaluation.liquidity
  };
}

function presentProviderOptions<Candidate extends PayloadCandidate>(
  candidates: readonly Candidate[], evaluations: ReadonlyMap<string, PlannerEvaluation>, seed: string
) {
  const presented = presentationOrder(candidates, seed);
  const tokenToCandidate = new Map<string, Candidate>();
  const candidateDtos = presented.map((candidate, index) => {
    const token = `act-${String(index + 1).padStart(2, '0')}`;
    tokenToCandidate.set(token, candidate);
    return providerCandidate(annotateProviderCandidate(candidate, candidateEvaluation(candidate, evaluations)), token);
  });
  return { presented, tokenToCandidate, candidateDtos };
}

function providerOpponentSummaries(context: PayloadContext) {
  if (Array.isArray(context.opponents)) return context.opponents.slice(0, 6);
  if (Array.isArray(context.opponentSummaries)) return context.opponentSummaries.slice(0, 6);
  return [];
}

function providerEvent(context: PayloadContext) {
  if (!context.event) return null;
  return { phase: context.event.phase, roundsRemaining: context.event.roundsRemaining, effects: context.event.effects };
}

function providerQuoteHistory(context: PayloadContext) {
  return (Array.isArray(context.marketQuoteHistory) ? context.marketQuoteHistory : []).slice(-12).map(point => ({
    round: point.round,
    quotes: point.quotes,
    event: typeof point.eventId === 'string' ? point.eventId : null
  }));
}

function providerTableState(context: PayloadContext, phase: string, candidates: readonly PayloadCandidate[]) {
  return {
    board: phaseBoard(context, phase, candidates),
    opponentSummaries: providerOpponentSummaries(context),
    table: context.table && typeof context.table === 'object' ? context.table : null,
    obligations: context.obligations || {},
    rulesDigest: context.rulesDigest || {},
    activeEvent: context.activeEvent || null,
    event: providerEvent(context),
    marketQuotes: context.marketQuotes || {},
    marketQuoteHistory: providerQuoteHistory(context)
  };
}

function providerStrategicSummary(evaluations: ReadonlyMap<string, PlannerEvaluation>, candidateCount: number) {
  return {
    expectedRentIncome: Math.max(0, ...[...evaluations.values()].map(value => Number(value.expectedRent) || 0)),
    rentExposure: Math.max(0, ...[...evaluations.values()].map(value => Number(value.expectedRisk) || 0)),
    candidateCount
  };
}

type PlannerEvaluationCache = WeakMap<readonly PayloadCandidate[], {
  signature: string;
  board: PlannerSnapshot['board'];
  evaluations: Map<string, PlannerEvaluation>;
}>;
type AdvisorPayloadServices = PayloadDependencies & { plannerEvaluationCache: PlannerEvaluationCache };

// Passing and ending the turn are the stand-still baseline the planner scores against.
const PASS_KINDS = new Set(['roll', 'end-turn', 'end-finance-window']);
// An option must clear standing still by this much (net-worth dollars) to be worth a
// paid model call; exact enumeration leaves no sampling noise, so it is a small margin.
const STAND_STILL_MARGIN = 1;

// The planner's evaluation of every candidate, computed once per candidate list and board.
function plannerEvaluations(services: AdvisorPayloadServices, context: PayloadContext, candidates: readonly PayloadCandidate[]) {
  if (!context?.contextVersion) return null;
  if (!Array.isArray(context.board)) return null;
  if (!context.board.length) return null;
  const difficulty = services.normalizeDifficulty(context.botDifficulty);
  const seed = `${context.gameId || 'poorup'}:${context.decisionSequence || 0}`;
  const rolloutBudget = services.normalizeRolloutBudget(context.rolloutBudget, services.DIFFICULTY_CONFIG[difficulty].rolloutBudget);
  const signature = `${difficulty}|${seed}|${rolloutBudget}`;
  const cached = services.plannerEvaluationCache.get(candidates);
  if (cached?.signature === signature && cached.board === context.board) return cached.evaluations;
  const evaluations = new Map(services.rankCandidates(context, candidates, { difficulty, seed, rolloutBudget }).map(entry => [entry.candidate.id, entry.evaluation]));
  services.plannerEvaluationCache.set(candidates, { signature, board: context.board, evaluations });
  return evaluations;
}

// True when the decision has no real choice to put to a model: one candidate, or a
// pass next to options the planner fully projects at or below standing still.
function nothingBeatsPassing(services: AdvisorPayloadServices, context: PayloadContext) {
  const candidates: readonly PayloadCandidate[] = Array.isArray(context.candidates) ? context.candidates : [];
  if (candidates.length <= 1) return candidates.length === 1;
  const others = candidates.filter(candidate => !PASS_KINDS.has(candidate.kind));
  if (others.length === candidates.length) return false;
  if (!others.length) return true;
  const evaluations = plannerEvaluations(services, context, candidates);
  if (!evaluations) return false;
  const projected = (candidate: PayloadCandidate) => {
    const status = evaluations.get(candidate.id)?.projectionStatus;
    return status === 'projected' || status === 'neutral';
  };
  const scoreOf = (candidate: PayloadCandidate) => Number(evaluations.get(candidate.id)?.score) || 0;
  const standStill = Math.max(...candidates.filter(candidate => PASS_KINDS.has(candidate.kind)).map(scoreOf));
  return others.every(candidate => projected(candidate) && scoreOf(candidate) <= standStill + STAND_STILL_MARGIN);
}

function buildAdvisorContextPayload<Candidate extends PayloadCandidate = PayloadCandidate>(services: AdvisorPayloadServices, context: PayloadContext<Candidate> = {}) {
  const evaluations = plannerEvaluations(services, context, context.candidates || []) || new Map<string, PlannerEvaluation>();
  const shortlist = shortlistAdvisorCandidates(context.candidates || [], evaluations, { phase: context.phase, maxCandidates: 32 });
  const { presented, tokenToCandidate, candidateDtos } = presentProviderOptions(shortlist.candidates, evaluations, presentationSeed(context));
  const summarizedHistory = scrubDecisionHistory(context);
  const phase = String(context.phase || 'pre-roll').slice(0, 24);
  const raw = {
    contextVersion: services.BOT_CONTEXT_VERSION,
    ruleVersion: String(context.ruleVersion || 'bot-policy-v1').slice(0, 32),
    phase,
    roundNumber: Math.max(0, Math.floor(Number(context.roundNumber) || 0)),
    botDifficulty: services.normalizeDifficulty(context.botDifficulty),
    planningHorizon: services.planningHorizon(context.botDifficulty),
    botState: context.botState || {},
    turn: context.turn || {},
    ...summarizedHistory,
    ...providerTableState(context, phase, shortlist.candidates),
    candidates: candidateDtos,
    candidateCoverage: { totalCount: shortlist.totalCount, sentCount: shortlist.candidates.length, omittedCount: shortlist.omittedCount, omittedByKind: shortlist.omittedByKind, phase },
    strategicSummary: providerStrategicSummary(evaluations, shortlist.totalCount)
  };
  const safe = sanitizeProviderValue(raw);
  // The top-level allowlist retains candidates, and the recursive scrubber
  // preserves their arrays and explicitly allows the opaque actionId token.
  const allowlisted = Object.fromEntries(Object.entries(safe).filter(([key]) => PROVIDER_CONTEXT_FIELDS.has(key) || key === 'strategicSummary')) as ProviderSnapshot;
  const plannerBestPosition = presented.indexOf(shortlist.candidates[0]) + 1;
  return { snapshot: allowlisted, tokenToCandidate, shortlist, presentation: { count: presented.length, plannerBestPosition } };
}

export function createBotAdvisorPayload(dependencies: PayloadDependencies) {
  const services: AdvisorPayloadServices = {
    ...dependencies,
    plannerEvaluationCache: new WeakMap()
  };
  return {
    plannerEvaluations: (context: PayloadContext, candidates: readonly PayloadCandidate[]) => plannerEvaluations(services, context, candidates),
    nothingBeatsPassing: (context: PayloadContext) => nothingBeatsPassing(services, context),
    serializeAdvisorContext<Candidate extends PayloadCandidate = PayloadCandidate>(context: PayloadContext<Candidate> = {}) {
      return buildAdvisorContextPayload(services, context);
    }
  };
}