import { AiAdvisor, DeterministicAdvisor } from '../botAdvisor.js';


import type { AdvisorBrain, AdvisorContext, AdvisorDifficulty, AdvisorOptions, FetchAdvisor } from './botAdvisorTypes.js';

type Candidate = {
  id?: string;
  score?: unknown;
  cost?: unknown;
  projectedCashDelta?: unknown;
};
type ChoiceContext = {
  candidates?: readonly (Candidate | null | undefined)[];
  simulationSeed?: unknown;
  policyId?: unknown;
  policyDecisionIndex?: unknown;
};
type StubCandidate = { actionId?: string; futureScore?: number; score?: unknown; risk?: unknown; amountOptions?: readonly unknown[] };
type StubRequest = {
  messages?: readonly { content?: string }[];
  input?: readonly { role?: string; content?: readonly { text?: string }[] }[];
};
type TournamentDecision = { actionId?: string | null; provider?: string; fallback?: boolean };
type TournamentAdvisor = {
  supportsChoicePhases?: boolean;
  supportsChoicePhase?(phase: string): boolean;
  chooseAction(context: AdvisorContext): TournamentDecision | Promise<TournamentDecision>;
};
type AdvisorFactory = () => TournamentAdvisor;
type PolicyOptions = {
  brain?: AdvisorBrain;
  difficulty?: AdvisorDifficulty;
  advisor?: TournamentAdvisor | null;
  createAdvisor?: AdvisorFactory | null;
};
export interface TournamentPolicy {
  policyId: string;
  brain: AdvisorBrain;
  difficulty: AdvisorDifficulty;
  advisor: TournamentAdvisor;
  createAdvisor?: AdvisorFactory;
}

function stableDecisionHash(seed: unknown, policyId: unknown, decisionIndex: unknown) {
  let hash = Number(seed) >>> 0;
  const text = `${String(policyId || 'random-legal')}:${Math.max(0, Number(decisionIndex) || 0)}`;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16_777_619) >>> 0;
  }
  return hash >>> 0;
}

export function createRandomLegalAdvisor() {
  return {
    supportsChoicePhases: true,
    async chooseAction({ candidates = [], simulationSeed = 0, policyId = 'random-legal', policyDecisionIndex = 0 }: ChoiceContext) {
      if (!candidates.length) return { actionId: null };
      const index = stableDecisionHash(simulationSeed, policyId, policyDecisionIndex) % candidates.length;
      const candidate = candidates[index];
      return { actionId: candidate ? candidate.id || null : null };
    },
  };
}

function messagePrompt(messages: StubRequest['messages']) {
  if (!Array.isArray(messages)) return undefined;
  const lastMessage = messages[messages.length - 1];
  return lastMessage ? lastMessage.content : undefined;
}

function inputPrompt(input: StubRequest['input']) {
  if (!Array.isArray(input)) return undefined;
  const userMessage = (input as NonNullable<StubRequest['input']>).find(item => item.role === 'user');
  if (!userMessage || !Array.isArray(userMessage.content)) return undefined;
  const firstContent = userMessage.content[0];
  return firstContent ? firstContent.text : undefined;
}

function requestPrompt(request: StubRequest) {
  return messagePrompt(request.messages) || inputPrompt(request.input) || '{}';
}

// An auction-bid candidate declares parameterRanges, so a reply without parameters.amount fails the advisor's response
// validation, which trips its circuit breaker and sends every later decision to the deterministic planner.
// Bots may only raise by the offered steps; the stub picks the standard +20 when offered, else the smallest legal raise.
export function stubBidAmount(candidate?: Pick<StubCandidate, 'amountOptions'> | null): number | null {
  const options = Array.isArray(candidate?.amountOptions) ? candidate.amountOptions.filter(Number.isInteger) : [];
  if (!options.length) return null;
  return options[Math.min(1, options.length - 1)] as number;
}

// The stub plays the planner's best option. The advisor
// shuffles the order (option-ID bias), so "first" is random. Pick on the planner score in the prompt (futureScore when
// projected, else the static score), breaking ties on lower risk.
function stubPickCandidate(candidates: readonly StubCandidate[]) {
  const projected = candidates.filter(candidate => Number.isFinite(candidate?.futureScore));
  const pool = projected.length ? projected : candidates;
  const value: (candidate: StubCandidate) => number = candidate => (projected.length ? candidate.futureScore! : Number(candidate?.score) || 0);
  const risk: (candidate: StubCandidate) => number = candidate => Number(candidate?.risk) || 0;
  return pool.reduce((best, candidate) => {
    if (value(candidate) !== value(best)) return value(candidate) > value(best) ? candidate : best;
    return risk(candidate) < risk(best) ? candidate : best;
  }, pool[0]);
}

function stubChoiceOutput(context: { candidates?: readonly StubCandidate[] }) {
  const candidates = Array.isArray(context.candidates) ? context.candidates as readonly StubCandidate[] : [];
  const picked = stubPickCandidate(candidates);
  const amount = stubBidAmount(picked);
  return JSON.stringify({
    actionId: picked?.actionId,
    confidence: 0.55,
    reasonCode: 'evaluation-stub',
    ...(amount == null ? {} : { parameters: { amount } }),
  });
}

function formatStubAdvisorReply(request: StubRequest, output: string) {
  if (Array.isArray(request.input)) return { output_text: output };
  return { choices: [{ message: { content: output } }] };
}

function createStubAdvisorReply(request: StubRequest) {
  const context = JSON.parse(requestPrompt(request));
  return formatStubAdvisorReply(request, stubChoiceOutput(context));
}

function stubFetch(): FetchAdvisor {
  return async (_url, options) => ({
    ok: true,
    status: 200,
    json: async () => createStubAdvisorReply(JSON.parse(options.body)),
  });
}

// The advisor reads the environment it is handed, not the ambient
// process.env: the CLI validates an injected environment, so the advisor that
// runs the campaign has to see the same one.
function configuredValue(env: NodeJS.ProcessEnv | null | undefined, primary: string, secondary: string, fallback: string | undefined = undefined) {
  return env?.[primary] || env?.[secondary] || fallback;
}

function aiAdvisorOptions(fetchImpl: FetchAdvisor | null | undefined, env: NodeJS.ProcessEnv = process.env): AdvisorOptions {
  return {
    apiKey: configuredValue(env, 'POORUP_AI_API_KEY', 'DEEPSEEK_API_KEY', 'simulation-stub'),
    endpoint: configuredValue(env, 'POORUP_AI_BASE_URL', 'DEEPSEEK_API_URL'),
    model: configuredValue(env, 'POORUP_AI_MODEL', 'DEEPSEEK_MODEL', 'deepseek-v4-flash'),
    protocol: configuredValue(env, 'POORUP_AI_PROTOCOL', 'DEEPSEEK_API_FORMAT', 'auto'),
    fetchImpl: fetchImpl || stubFetch(),
  };
}

function scoreFor(candidate: Candidate) {
  return Number(candidate.score || 0);
}

function conservativeScoreFor(candidate: Candidate) {
  const cost = Number(candidate.cost || candidate.projectedCashDelta || 0);
  return scoreFor(candidate) - Math.abs(cost) * 0.01;
}

function createScoreAdvisor(scoreCandidate: (candidate: Candidate) => number) {
  return {
    supportsChoicePhases: true,
    async chooseAction({ candidates = [] }: { candidates?: readonly Candidate[] }) {
      const ranked = [...candidates].sort((left, right) => scoreCandidate(right) - scoreCandidate(left));
      return { actionId: ranked[0]?.id };
    },
  };
}

// `createAdvisor` builds a fresh advisor for each simulated match, so stateful
// advisors (call timestamps, circuit breaker, per-game budgets) do not leak
// between matches. `advisor` stays available for direct use and as the fallback.
export function createBotPolicy(policyId: string, { brain = 'no-ai', difficulty = 'table', advisor, createAdvisor }: PolicyOptions = {}): TournamentPolicy {
  const defaultAdvisor = advisor || (typeof createAdvisor === 'function' ? createAdvisor() : new DeterministicAdvisor());
  return { policyId, brain, difficulty, advisor: defaultAdvisor, ...(typeof createAdvisor === 'function' ? { createAdvisor } : {}) };
}

export function createDefaultPolicySet({ fetchImpl, env = process.env }: { fetchImpl?: FetchAdvisor | null; env?: NodeJS.ProcessEnv } = {}): TournamentPolicy[] {
  const greedy = createScoreAdvisor(scoreFor);
  const conservative = createScoreAdvisor(conservativeScoreFor);
  return [
    createBotPolicy('no-ai', { brain: 'no-ai', advisor: new DeterministicAdvisor() }),
    createBotPolicy('ai-stub', { brain: 'ai', createAdvisor: () => new AiAdvisor(aiAdvisorOptions(fetchImpl, env)) }),
    createBotPolicy('score-greedy', { advisor: greedy }),
    createBotPolicy('conservative-cash', { advisor: conservative }),
    createBotPolicy('random-legal', { advisor: createRandomLegalAdvisor() }),
  ];
}
