export type AdvisorBrain = 'ai' | 'no-ai';
export type AdvisorDifficulty = 'house' | 'table' | 'expert';
export type AdvisorProtocol = 'auto' | 'chat' | 'responses';
export type AdvisorNumber = number | string;
type AdvisorIntegerRange = { type: string; minimum: number; maximum: number };
export type ProviderCandidate = {
  id?: string;
  actionId?: string;
  parameterRanges?: Readonly<Record<string, AdvisorIntegerRange>>;
  amountOptions?: readonly number[];
};
export type LocalCandidate = ProviderCandidate & { id: string; kind?: string; score?: AdvisorNumber; risk?: AdvisorNumber };
export type AdvisorContext = Readonly<Record<string, unknown>> & {
  candidates?: readonly LocalCandidate[];
  botBrain?: unknown;
  botDifficulty?: unknown;
  phase?: string;
  rolloutBudget?: unknown;
  fallbackReason?: string;
  gameId?: string | number | null;
  botId?: string | number | null;
};
export type ParsedAdvisorDecision = {
  actionId: string; parameters?: Record<string, number>; confidence: number; reasonCode: string; fallback: boolean;
};
export type AdvisorCoverage = { totalCount: number; sentCount: number; omittedCount: number; omittedByKind: Record<string, number> };
type AdvisorReplyMetadata = { coverage?: AdvisorCoverage; reason?: string; retryAfterMs?: number; refund?: boolean };
export type AdvisorSuccessReply = AdvisorReplyMetadata & { decision: ParsedAdvisorDecision & Record<string, unknown> };
export type AdvisorReply = AdvisorSuccessReply | (AdvisorReplyMetadata & { decision: null });
export type AdvisorProviderResult = {
  ok?: boolean; status?: number;
  headers?: { get?(name: string): string | null };
  json(): Promise<unknown>;
};
export type SerializedAdvisorOptions = {
  snapshot: { candidates: readonly ProviderCandidate[] };
  tokenToCandidate: ReadonlyMap<string, LocalCandidate>;
  shortlist: { totalCount: number; candidates: readonly LocalCandidate[]; omittedCount: number; omittedByKind: Record<string, number> };
  presentation: { count: number; plannerBestPosition: number };
};
export type PositionStats = { answers: number; firstPosition: number; plannerBest: number; byPosition: Record<number, number> };
export type FetchAdvisor = (url: string, init: {
  method: 'POST'; headers: Record<string, string>; signal: AbortSignal; body: string;
}) => Promise<AdvisorProviderResult> | AdvisorProviderResult;
export type AdvisorTransportHost = {
  apiKey: string; endpoint: string; model: string; protocol: AdvisorProtocol; maxTokens: number;
  timeoutMs: AdvisorNumber; configurationRevision: number; fetchImpl?: FetchAdvisor | null;
  advisorUserPrompt(context?: AdvisorContext): string;
  advisorRequestPayload(context: AdvisorContext): object;
  responsesRequestPayload(context: AdvisorContext): object;
  sendAdvisorRequest(protocol: AdvisorProtocol, context: AdvisorContext, controller: AbortController): Promise<AdvisorProviderResult>;
  advisorResponseResult(response: AdvisorProviderResult, serialized: SerializedAdvisorOptions, protocol: AdvisorProtocol, configurationRevision: number): Promise<AdvisorReply>;
};
export interface AdvisorTransport {
  advisorUserPrompt(this: AdvisorTransportHost, context?: AdvisorContext): string;
  advisorRequestPayload(this: AdvisorTransportHost, context: AdvisorContext): object;
  responsesRequestPayload(this: AdvisorTransportHost, context: AdvisorContext): object;
  requestAdvisorAction(this: AdvisorTransportHost, context: AdvisorContext, configurationRevision?: number): Promise<AdvisorReply>;
  sendAdvisorRequest(this: AdvisorTransportHost, protocol: AdvisorProtocol, context: AdvisorContext, controller: AbortController): Promise<AdvisorProviderResult>;
}
export type AdvisorOptions = {
  apiKey?: string; endpoint?: string; model?: string; protocol?: string; providerName?: string;
  timeoutMs?: AdvisorNumber; maxTokens?: AdvisorNumber; maxDecisionsPerGame?: AdvisorNumber; maxCallsPerHour?: AdvisorNumber;
  circuitCooldownMs?: AdvisorNumber; shadow?: boolean; fetchImpl?: FetchAdvisor | null;
};
export type ConfiguredAdvisorOptions = Pick<AdvisorOptions, 'apiKey' | 'endpoint' | 'model' | 'protocol' | 'providerName' | 'timeoutMs' | 'maxDecisionsPerGame'> & { baseUrl?: string };
export type AdvisorGameBudget = { bots: Map<string, number>; touchedAt: number };
export type AdvisorStatus = {
  state: 'healthy' | 'unconfigured' | 'quota-exhausted' | 'cooldown';
  revision: number;
  reason: 'missing-credentials' | 'credits-exhausted' | 'provider-cooldown' | null;
};
export type AdvisorStatusListener = (status: AdvisorStatus) => unknown;
export type AdvisorFailure = { reason: string; at: string };
export type AdvisorPlannerEvaluation = { projectionStatus?: string; score?: number };
export interface AdvisorDependencies {
  NO_AI_POLICY_VERSION: string;
  DIFFICULTY_CONFIG: Readonly<Record<AdvisorDifficulty, { confidence: number; rolloutBudget: number }>>;
  normalizeBrain(value: unknown): AdvisorBrain;
  normalizeDifficulty(value: unknown): AdvisorDifficulty;
  normalizeRolloutBudget(value: unknown, fallback: number): number;
  planningHorizon(difficulty: AdvisorDifficulty): number;
  plannerEvaluations(context: AdvisorContext, candidates: readonly LocalCandidate[]): ReadonlyMap<string, AdvisorPlannerEvaluation> | null;
  nothingBeatsPassing(context: AdvisorContext): boolean;
  actionKindFromId(value: unknown): string;
  extractProviderText(payload: unknown, protocol: AdvisorProtocol): unknown;
  environmentProviderProfile(env: NodeJS.ProcessEnv | null): { apiKey?: string; baseUrl?: string; model?: string; protocol?: string } | null;
  refuseUnguardedFetch(): never;
  transport: AdvisorTransport;
}
