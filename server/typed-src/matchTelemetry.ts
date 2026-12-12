// Telemetry rows a finished or stalled match writes to the telemetry store, plus the rule that classifies a bot decision as a model failure.

type TelemetryFields = Record<string, unknown>;
type Versions = { seasonId?: unknown; rulesetRevision?: unknown; balanceRevision?: unknown; boardVariant?: unknown; marketComplexity?: unknown };
type Recorder = { record(kind: unknown, data: TelemetryFields, versions?: TelemetryFields): { recorded?: boolean } | null | undefined | void };
type TelemetryContext = { telemetryStore?: Recorder | null; telemetryVersions: Versions };
type LifecycleMarker = string | number | true;
type LoggedEntry = { kind: unknown; roundNumber?: unknown; data?: (TelemetryFields & { eventId?: unknown }) | null };
type TelemetryGame = { seasonId?: unknown; started?: boolean; startedAt?: string | number | null; roundNumber?: unknown; telemetryLog?: readonly LoggedEntry[] | null };
type RoomRules = Pick<Versions, 'rulesetRevision' | 'balanceRevision' | 'boardVariant' | 'marketComplexity'>;
type TelemetryRoom = {
  game?: TelemetryGame | null;
  seasonId?: unknown;
  ruleset?: (RoomRules & { effectiveSettings?: Pick<Versions, 'marketComplexity'> | null }) | null;
  settings?: TelemetryFields | null;
  analyticsMatchStartRecorded?: LifecycleMarker | null;
  analyticsMatchStalledRecorded?: LifecycleMarker | null;
  analyticsTelemetryMatchId?: string;
};
type MaybeRoom = TelemetryRoom | null | undefined;
type LogRoom = TelemetryRoom & { game: TelemetryGame };
type LifecycleInput = { telemetryStore?: Recorder | null; room?: MaybeRoom; telemetryVersions?: Versions };
type StalledInput = Omit<LifecycleInput, 'telemetryStore'> & {
  // The legacy seats context supplies this port without a store type.
  telemetryStore?: unknown;
  reasonCode?: unknown;
};
type AchievementCandidate = { accountId?: unknown; achievementId?: unknown; rarity?: unknown };
type Participant = { accountId?: unknown; bankrupt?: unknown; marketTrades?: unknown };
type AchievementParticipant = Pick<Participant, 'accountId'> & { achievementsUnlocked?: string[]; mythicalUnlocked?: boolean };
type AchievementMatch = { participants?: AchievementParticipant[] | null } | null | undefined;
type BasicMatch = { participants: readonly Participant[]; playerCount?: unknown; roundCount?: unknown; durationSeconds?: unknown };
type BotDecision = { brain?: unknown; botMode?: unknown; provider?: unknown; fallback?: unknown; fallbackReason?: unknown; success?: unknown; phase?: unknown; actionId?: unknown };
type BotMatch = { participants?: readonly Participant[] | null; botOnly?: unknown; botDecisions?: readonly BotDecision[] | null };
type MarketMatch = Pick<BasicMatch, 'participants'> & { market: readonly unknown[] };
type SettlementMatch = BasicMatch & BotMatch & MarketMatch & Versions & { matchId?: unknown };
type SettlementInput = {
  telemetryStore?: Recorder | null;
  room: LogRoom;
  matchRecord: SettlementMatch;
  candidates: readonly AchievementCandidate[];
};
type FallbackMetrics = { incrementMetric?(name: string, dimensions: { scope: 'ai' }): unknown };

export function annotateMatchAchievements<Match extends AchievementMatch>(matchRecord: Match, candidates: readonly AchievementCandidate[] = []): Match {
  if (!matchRecord || !Array.isArray(matchRecord.participants)) return matchRecord;
  matchRecord.participants.forEach((participant) => {
    const unlocked = candidates
      .filter(candidate => candidate.accountId === participant.accountId)
      .map(candidate => candidate.achievementId)
      .filter(id => typeof id === 'string');
    participant.achievementsUnlocked = [...new Set(unlocked)].slice(0, 32);
    participant.mythicalUnlocked = candidates.some(candidate => candidate.accountId === participant.accountId && candidate.rarity === 'MYTHICAL');
  });
  return matchRecord;
}

export function recordMatchTelemetry(context: TelemetryContext & { matchRecord: BasicMatch }) {
  const { telemetryStore, matchRecord, telemetryVersions } = context;
  telemetryStore?.record('match-complete', {
    playerCount: matchRecord.playerCount,
    roundCount: matchRecord.roundCount,
    ...(Number.isFinite(Number(matchRecord.durationSeconds)) ? { durationSeconds: Math.max(0, Math.floor(Number(matchRecord.durationSeconds))) } : {}),
    botOnly: matchRecord.participants.every(participant => !participant.accountId)
  }, telemetryVersions);
}

export function recordLoggedTelemetry(context: TelemetryContext & { room: LogRoom }) {
  const { telemetryStore, room, telemetryVersions } = context;
  (room.game.telemetryLog || []).forEach(entry => {
    telemetryStore?.record(entry.kind, { ...(entry.data || {}), roundNumber: entry.roundNumber }, { ...telemetryVersions, eventId: entry.data?.eventId });
  });
}

function recordMarketTelemetry(context: TelemetryContext & { matchRecord: MarketMatch }) {
  const { telemetryStore, matchRecord, telemetryVersions } = context;
  telemetryStore?.record('market-volatility', {
    marketRows: matchRecord.market.length,
    marketTrades: matchRecord.participants.reduce((sum, participant) => sum + (Number(participant.marketTrades) || 0), 0)
  }, telemetryVersions);
}

function recordBankruptcyTelemetry(context: TelemetryContext & { matchRecord: Pick<BasicMatch, 'participants'> }) {
  const { telemetryStore, matchRecord, telemetryVersions } = context;
  const bankruptcies = matchRecord.participants.filter(participant => participant.bankrupt).length;
  if (bankruptcies) telemetryStore?.record('bankruptcy', { count: bankruptcies }, telemetryVersions);
}

function recordAchievementTelemetry(context: TelemetryContext & { candidates: readonly AchievementCandidate[]; matchRecord?: Pick<BotMatch, 'botOnly'> | null }) {
  const { telemetryStore, candidates, telemetryVersions, matchRecord } = context;
  const botOnly = matchRecord?.botOnly === true;
  candidates.slice(0, 32).forEach(candidate => telemetryStore?.record('achievement-unlocked', { rarity: candidate.rarity, achievementId: candidate.achievementId, botOnly }, telemetryVersions));
}

// A deterministic answer is flagged `fallback` even when the room chose house
// policy on purpose (no-AI rooms, auction/phase rules). Those are not failures
// of the model, so they never count toward the fallback rate.
const BY_DESIGN_HOUSE_REASONS = new Set(['no-ai-mode', 'auction-policy', 'phase-resolution', 'deterministic-advisor', 'shadow-mode', 'deterministic']);

function decisionBotMode(decision: BotDecision) {
  const brain = decision.brain === 'no-ai' || decision.brain === 'ai' ? decision.brain : null;
  return decision.botMode || brain || (decision.provider === 'ai' ? 'ai' : 'no-ai');
}

function unplannedHouseFallback(decision: BotDecision) {
  return decision.fallback === true && !BY_DESIGN_HOUSE_REASONS.has(String(decision.fallbackReason || ''));
}

// Which engine a bot decision belongs to, from the room's brain setting:
//   aiRouted   the room asked for AI (botMode 'ai', provider 'ai') or not
//              (botMode 'no-ai', provider 'deterministic'). One match therefore
//              lands in exactly one bot group, so per-group match counts add up.
//   counted    adds to `decisions`: every house decision in a no-AI room, and
//              only the decisions the model was actually asked in an AI room.
//   failed     the model was asked and the house engine answered instead.
export function classifyBotDecision(decision: BotDecision = {}) {
  const botMode = decisionBotMode(decision);
  const aiRouted = botMode === 'ai';
  const answeredByModel = decision.provider === 'ai';
  const askedModel = aiRouted && (answeredByModel || unplannedHouseFallback(decision));
  return {
    botMode,
    provider: aiRouted ? 'ai' : 'deterministic',
    counted: aiRouted ? askedModel : true,
    failed: askedModel && !answeredByModel
  };
}

// The live counterpart of the rollup's fallback rate: one increment per decision the model was asked and the house engine answered
// instead, classified as the rollup does so deliberate house policy never counts. Called once per recorded decision trace;
// metrics must never affect a bot's turn.
export function noteBotFallback(metrics: FallbackMetrics | null | undefined, decision: BotDecision) {
  if (!classifyBotDecision(decision).failed) return false;
  try { metrics?.incrementMetric?.('bot-fallbacks', { scope: 'ai' }); } catch { /* best effort */ }
  return true;
}

export function recordBotTelemetry(context: TelemetryContext & { matchRecord: BotMatch }) {
  const { telemetryStore, matchRecord, telemetryVersions } = context;
  const botOnly = matchRecord.botOnly === true || (Array.isArray(matchRecord.participants) && matchRecord.participants.length > 0 && matchRecord.participants.every(participant => !participant.accountId));
  const seenGroups = new Set<string>();
  (matchRecord.botDecisions || []).slice(-200).forEach(decision => {
    const routing = classifyBotDecision(decision);
    const group = `${routing.botMode}|${routing.provider}`;
    const firstOfMatch = !seenGroups.has(group);
    seenGroups.add(group);
    telemetryStore?.record('bot-outcome', {
      provider: routing.provider,
      botMode: routing.botMode,
      botOnly,
      fallback: routing.failed,
      success: decision.success,
      phase: decision.phase,
      actionId: decision.actionId,
      decisions: routing.counted ? 1 : 0,
      ...(firstOfMatch ? { match: true } : {})
    }, telemetryVersions);
  });
}

export function recordMatchStartTelemetry({ telemetryStore, room, telemetryVersions = {} }: LifecycleInput = {}) {
  const marker = room?.game?.startedAt || true;
  if (!telemetryStore || !room?.game?.started || room.analyticsMatchStartRecorded === marker) return false;
  const result = telemetryStore.record('match-start', { roundNumber: Math.max(0, Math.floor(Number(room.game.roundNumber) || 0)) }, telemetryVersions);
  if (result?.recorded) { room.analyticsMatchStartRecorded = marker; return true; }
  return false;
}

function stalledTelemetryMarker(room: MaybeRoom) {
  if (!room?.game?.started) return null;
  return room.game.startedAt || true;
}

function recordStalledOnce({
  telemetryStore, room, marker, reasonCode, telemetryVersions,
}: { telemetryStore: Recorder; room: TelemetryRoom; marker: LifecycleMarker; reasonCode: unknown; telemetryVersions: Versions }) {
  const payload = {
    roundNumber: Math.max(0, Math.floor(Number(room.game!.roundNumber) || 0)),
    reasonCode: String(reasonCode || 'unknown').slice(0, 80)
  };
  const result = telemetryStore.record('match-stalled', payload, telemetryVersions);
  if (result?.recorded) { room.analyticsMatchStalledRecorded = marker; return true; }
  return false;
}

export function recordMatchStalledTelemetry({ telemetryStore, room, telemetryVersions = {}, reasonCode = 'room-ended-without-settlement' }: StalledInput = {}) {
  if (!telemetryStore) return false;
  const marker = stalledTelemetryMarker(room);
  if (!marker || !room) return false;
  if (room.analyticsMatchStalledRecorded === marker) return false;
  return recordStalledOnce({ telemetryStore: telemetryStore as Recorder, room, marker, reasonCode, telemetryVersions });
}

const ROOM_TELEMETRY_VERSION_READERS: readonly [keyof Versions, (room: MaybeRoom) => unknown][] = [
  ['seasonId', room => room?.game?.seasonId || room?.seasonId],
  ['rulesetRevision', room => room?.ruleset?.rulesetRevision || room?.settings?.rulesetRevision],
  ['balanceRevision', room => room?.ruleset?.balanceRevision || room?.settings?.balanceRevision],
  ['boardVariant', room => room?.ruleset?.boardVariant || room?.settings?.boardVariant],
  ['marketComplexity', readRoomMarketComplexity]
];

function readRoomMarketComplexity(room: MaybeRoom) {
  return room?.ruleset?.effectiveSettings?.marketComplexity || room?.settings?.marketComplexity;
}

export function roomTelemetryVersions(room: MaybeRoom): Versions {
  return Object.fromEntries(ROOM_TELEMETRY_VERSION_READERS.map(([key, read]) => [key, read(room)]));
}

function settlementTelemetryMatchId(matchRecord: Pick<SettlementMatch, 'matchId'> | null | undefined, room: MaybeRoom) {
  const matchId = String(matchRecord?.matchId || '').trim();
  if (!matchId) return false;
  if (room?.analyticsTelemetryMatchId === matchId) return true;
  if (room) room.analyticsTelemetryMatchId = matchId;
  return false;
}

function settlementTelemetryVersions(matchRecord: Versions, room: MaybeRoom): Versions {
  return {
    rulesetRevision: matchRecord.rulesetRevision,
    balanceRevision: matchRecord.balanceRevision,
    boardVariant: matchRecord.boardVariant,
    // The match-start row of the same match carries the market complexity, so
    // the settlement rows carry it too: without it a non-basic match is split
    // over two rollup rows.
    marketComplexity: matchRecord.marketComplexity || readRoomMarketComplexity(room)
  };
}

function recordSettlementTelemetryRows(telemetryContext: SettlementInput & TelemetryContext) {
  recordMatchStartTelemetry(telemetryContext);
  recordMatchTelemetry(telemetryContext);
  recordLoggedTelemetry(telemetryContext);
  recordMarketTelemetry(telemetryContext);
  recordBankruptcyTelemetry(telemetryContext);
  recordAchievementTelemetry(telemetryContext);
  recordBotTelemetry(telemetryContext);
}

export function recordMatchTelemetryOnce(context: SettlementInput) {
  const { telemetryStore, room, matchRecord, candidates } = context;
  if (settlementTelemetryMatchId(matchRecord, room)) return false;
  recordSettlementTelemetryRows({
    telemetryStore,
    room,
    matchRecord,
    candidates,
    telemetryVersions: settlementTelemetryVersions(matchRecord, room)
  });
  return true;
}
