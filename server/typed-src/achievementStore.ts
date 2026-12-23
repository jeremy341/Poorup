import path from 'path';
import { fileURLToPath } from 'url';
import { loadJson, writeJson } from './storeIO.js';
import { isRetiredPatrolAchievement } from './retiredPatrolData.js';
import type { MatchContract, MatchParticipant, MatchRecord } from './accountTypes.js';

type Data = Record<string, unknown>;
type Participant = MatchParticipant & {
  personaId?: string | null;
  treasureCardsSeenList?: unknown[];
  achievementsUnlocked?: unknown[];
};
interface AchievementMatch extends MatchRecord {
  participants?: Participant[];
  globalEvents?: unknown[];
  eventCombinations?: unknown[];
}
type EvaluationContext = {
  participant: Participant;
  isWinner: boolean;
  othersCash: number;
  contracts: MatchContract[];
  globalEvents: unknown[];
  eventCombinations: unknown[];
  treasureCardCount: number;
  eventCount: number;
};
type AccountHistoryReader = ((accountId: string) => unknown) | null;
type PersonaHistoryReader = ((personaId: string) => { treasureCards?: unknown; events?: unknown } | null | undefined) | null;
type SharedContext = Pick<EvaluationContext, 'contracts' | 'globalEvents' | 'eventCombinations'> & {
  participants: Participant[];
  matchRecord: AchievementMatch;
  historyForAccount: AccountHistoryReader;
  personaHistoryFor: PersonaHistoryReader;
};
type AchievementDescription = {
  achievementId: string;
  title: string;
  rarity: 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHICAL';
  body: string;
};
type AchievementRule = AchievementDescription & { test: (context: EvaluationContext) => unknown };
type AccountCandidate = AchievementDescription & { accountId: string };
type PersonaCandidate = AchievementDescription & { personaId: string };
type RecoveryCandidate = AccountCandidate & { unlockedAt: string | null; suppressPublicAnnouncement: boolean };
type SanitizedAward = {
  accountId: string | null;
  achievementId: string | null;
  gameId: string | null;
  eventSequence: string | null;
  unlockedAt: string;
  evidenceHash: string | null;
};
type StoredAward = SanitizedAward & { accountId: string; achievementId: string };

function isStoredAward(record: SanitizedAward): record is StoredAward {
  return Boolean(record.accountId && record.achievementId);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(path.dirname(__filename));
const DEFAULT_FILE = path.join(__dirname, 'data', 'achievements.json');

const loanLikeContract = (contract: MatchContract) => contract?.kind === 'loan' || contract?.kind === 'hybrid';
// Computer personas are matched by persona id. Their accountId is null, so an account comparison would match every empty field.
const isLenderOf = (contract: MatchContract, participant: Participant) => (participant.personaId
  ? contract.fromPersonaId === participant.personaId
  : Boolean(participant.accountId) && contract.fromAccountId === participant.accountId);
const isBorrowerOf = (contract: MatchContract, participant: Participant) => (participant.personaId
  ? contract.toPersonaId === participant.personaId
  : Boolean(participant.accountId) && contract.toAccountId === participant.accountId);
// Match records store human-readable event titles, while older records and fixtures may hold
// stable event ids. Keep both forms in one predicate so the crisis achievement cannot vanish
// after a title projection.
const NEGATIVE_GLOBAL_EVENTS = new Set([
  'housing-bubble', 'HOUSING BUBBLE POP', 'credit-freeze', 'CREDIT FREEZE',
  'inflation-spiral', 'INFLATION SPIRAL', 'anti-monopoly', 'ANTI-MONOPOLY INVESTIGATION',
  'interest-rate-shock', 'INTEREST RATE SHOCK', 'energy-crisis', 'ENERGY CRISIS',
  'labor-strike', 'LABOR STRIKE', 'currency-devaluation', 'CURRENCY DEVALUATION',
  'supply-chain', 'SUPPLY CHAIN BREAKDOWN', 'tax-audit', 'TAX SCANDAL AUDIT',
  'bank-run', 'BANK RUN', 'transit-shutdown', 'TRANSIT SHUTDOWN',
  'foreclosure-spiral', 'FORECLOSURE SPIRAL', 'stagflation', 'STAGFLATION',
  'travel-chaos', 'TRAVEL CHAOS', 'legitimacy-crisis', 'LEGITIMACY CRISIS',
  'construction-shutdown', 'CONSTRUCTION SHUTDOWN', 'moral-hazard', 'TOO BIG TO FAIL'
]);

function normalizeEventName(event: unknown) {
  return String(event || '').trim().toUpperCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
}

function isNegativeGlobalEvent(event: unknown) {
  if (typeof event === 'string' && NEGATIVE_GLOBAL_EVENTS.has(event)) return true;
  const normalized = normalizeEventName(event);
  if (!normalized) return false;
  if (NEGATIVE_GLOBAL_EVENTS.has(normalized)) return true;
  // Titles carry id prefixes with suffixes ("HOUSING BUBBLE" vs
  // "HOUSING BUBBLE POP"): match either direction on word boundary.
  for (const entry of NEGATIVE_GLOBAL_EVENTS) {
    const normEntry = normalizeEventName(entry);
    if (normEntry === normalized || normEntry.startsWith(`${normalized} `) || normalized.startsWith(`${normEntry} `)) return true;
  }
  return false;
}

function sanitize(record: unknown = {}): SanitizedAward {
  // A store file can hold a null or a non-object entry; it carries no fields.
  const source = record && typeof record === 'object' ? record as Data : {};
  return {
    accountId: typeof source.accountId === 'string' ? source.accountId : null,
    achievementId: typeof source.achievementId === 'string' ? source.achievementId.slice(0, 80) : null,
    gameId: typeof source.gameId === 'string' ? source.gameId.slice(0, 80) : null,
    eventSequence: typeof source.eventSequence === 'string' ? source.eventSequence.slice(0, 180) : null,
    unlockedAt: typeof source.unlockedAt === 'string' ? source.unlockedAt : new Date().toISOString(),
    evidenceHash: typeof source.evidenceHash === 'string' ? source.evidenceHash.slice(0, 128) : null,
  };
}

// One descriptor per achievement rule, in evaluation order, since candidates are pushed in
// that sequence. Strings must stay verbatim: accountStore's rarity and points maps and the
// client copy depend on them.
const ACHIEVEMENT_RULES: AchievementRule[] = [
  { achievementId: 'first-deed', title: 'FIRST DEED', rarity: 'COMMON', body: 'You bought your first property.', test: ({ participant }) => Number(participant.propertyCount) > 0 },
  { achievementId: 'last-wallet-standing', title: 'LAST WALLET STANDING', rarity: 'COMMON', body: 'You were the last wallet standing.', test: ({ isWinner }) => isWinner },
  { achievementId: 'full-street', title: 'FULL STREET', rarity: 'UNCOMMON', body: 'You completed a country property group.', test: ({ participant }) => Number(participant.fullGroups) > 0 },
  { achievementId: 'even-builder', title: 'EVEN BUILDER', rarity: 'UNCOMMON', body: 'You built while keeping the street balanced.', test: ({ participant }) => Number(participant.evenBuilds) > 0 },
  { achievementId: 'council-member', title: 'COUNCIL MEMBER', rarity: 'UNCOMMON', body: 'You backed the policy that won the table vote.', test: ({ participant }) => Number(participant.councilWins) > 0 },
  { achievementId: 'public-works', title: 'PUBLIC WORKS', rarity: 'RARE', body: 'You built through a public-works policy.', test: ({ participant }) => Number(participant.publicWorksBuilds) > 0 },
  { achievementId: 'auction-ghost', title: 'AUCTION GHOST', rarity: 'RARE', body: 'You won an auction below the listed price.', test: ({ participant }) => Number(participant.auctionUnderListWins) > 0 },
  { achievementId: 'rent-reaper', title: 'RENT REAPER', rarity: 'RARE', body: 'You collected rent from three players in one round.', test: ({ participant }) => Number(participant.maxRentPayersInRound) >= 3 },
  { achievementId: 'airport-hopper', title: 'AIRPORT HOPPER', rarity: 'UNCOMMON', body: 'You visited every airport.', test: ({ participant }) => Number(participant.airportVisits) >= 4 },
  { achievementId: 'tax-evasion', title: 'TAX EVASION', rarity: 'RARE', body: 'You avoided every tax tile.', test: ({ participant, isWinner }) => isWinner && participant.taxTilesVisited === 0 },
  { achievementId: 'hostile-bidder', title: 'HOSTILE BIDDER', rarity: 'RARE', body: 'You won two auctions in one game.', test: ({ participant }) => Number(participant.auctionWins) >= 2 },
  { achievementId: 'empty-streets', title: 'EMPTY STREETS', rarity: 'EPIC', body: 'You won without completing a property group.', test: ({ participant, isWinner }) => isWinner && participant.fullGroups === 0 },
  { achievementId: 'liquidity-king', title: 'LIQUIDITY KING', rarity: 'EPIC', body: 'You finished with more cash than the rest of the table combined.', test: ({ participant, isWinner, othersCash }) => isWinner && Number(participant.endingCash) > othersCash },
  { achievementId: 'bad-idea-good-timing', title: 'BAD IDEA, GOOD TIMING', rarity: 'RARE', body: 'You survived after borrowing from the edge.', test: ({ participant }) => participant.badIdeaLoan && !participant.bankrupt },
  { achievementId: 'prison-break', title: 'PRISON BREAK', rarity: 'RARE', body: 'You used a prison card and still won.', test: ({ participant, isWinner }) => participant.prisonBreak && isWinner },
  { achievementId: 'no-refunds', title: 'NO REFUNDS', rarity: 'RARE', body: 'You won after reaching the loan warning.', test: ({ participant, isWinner }) => participant.loanWarningSeen && isWinner },
  { achievementId: 'roulette-regular', title: 'ROULETTE REGULAR', rarity: 'RARE', body: 'You placed eight roulette bets in one game.', test: ({ participant }) => Number(participant.casinoBets) >= 8 },
  { achievementId: 'one-dollar-hedge', title: 'ONE DOLLAR HEDGE', rarity: 'COMMON', body: 'You placed a one-dollar roulette bet.', test: ({ participant }) => participant.casinoOneDollar },
  { achievementId: 'all-in', title: 'ALL IN', rarity: 'EPIC', body: 'You risked your available capital on one roulette stake.', test: ({ participant }) => participant.casinoAllIn },
  { achievementId: 'first-index', title: 'FIRST INDEX', rarity: 'COMMON', body: 'You entered the fictional exchange.', test: ({ participant }) => Number(participant.marketTrades) >= 1 },
  { achievementId: 'market-maker', title: 'MARKET MAKER', rarity: 'RARE', body: 'You completed ten market orders in one game.', test: ({ participant }) => Number(participant.marketTrades) >= 10 },
  { achievementId: 'crisis-investor', title: 'CRISIS INVESTOR', rarity: 'EPIC', body: 'You bought through a crisis and profited after recovery.', test: ({ participant }) => participant.crisisMarketProfit || (participant.boughtDuringHousingBubble && participant.bubbleSurvivor) },
  { achievementId: 'fire-sale', title: 'FIRE SALE', rarity: 'RARE', body: 'You sold three buildings while the housing market was in crisis.', test: ({ participant }) => Number(participant.soldBuildingsDuringHousingBubble) >= 3 },
  { achievementId: 'bubble-survivor', title: 'BUBBLE SURVIVOR', rarity: 'EPIC', body: 'You kept a developed deed through the housing crash.', test: ({ participant }) => participant.bubbleSurvivor && !participant.bankrupt },
  { achievementId: 'short-the-street', title: 'SHORT THE STREET', rarity: 'EPIC', body: 'You sold into the crash and rebuilt after recovery.', test: ({ participant }) => participant.rebuiltAfterHousingBubble },
  { achievementId: 'underdog', title: 'THE UNDERDOG', rarity: 'RARE', body: 'You were last in cash at the midpoint and still won.', test: ({ participant, isWinner }) => participant.underdogAtHalfway && isWinner },
  { achievementId: 'one-more-turn', title: 'ONE MORE TURN', rarity: 'EPIC', body: 'You repaid a loan on its final cure round.', test: ({ participant }) => participant.oneMoreTurn },
  { achievementId: 'group-therapy', title: 'GROUP THERAPY', rarity: 'UNCOMMON', body: 'You completed a trade involving three properties.', test: ({ participant }) => participant.groupTherapyTrade },
  { achievementId: 'coalition-builder', title: 'COALITION BUILDER', rarity: 'RARE', body: 'You traded with a player who backed a different policy.', test: ({ participant }) => participant.coalitionTrade },
  { achievementId: 'unanimous', title: 'UNANIMOUS', rarity: 'RARE', body: 'Every active player chose the same policy.', test: ({ participant }) => participant.unanimousVote },
  { achievementId: 'public-enemy', title: 'PUBLIC ENEMY', rarity: 'LEGENDARY', body: 'The table voted to enforce an investigation against your portfolio.', test: ({ participant }) => participant.publicEnemy },
  { achievementId: 'compromised-council', title: 'COMPROMISED COUNCIL', rarity: 'LEGENDARY', body: 'You chose the quiet exit when the legitimacy crisis reached the council.', test: ({ participant }) => participant.compromisedCouncil },
  { achievementId: 'grounded-tourist', title: 'GROUNDED TOURIST', rarity: 'RARE', body: 'You kept earning from the city while flights were grounded.', test: ({ participant }) => participant.airportOwnedDuringStrike && participant.nonAirportRentDuringStrike },
  { achievementId: 'stagflation-trader', title: 'STAGFLATION TRADER', rarity: 'EPIC', body: 'You completed a trade through the stagflation squeeze.', test: ({ participant, eventCombinations }) => Number(participant.tradesDuringCombo) > 0 && eventCombinations.includes('stagflation') },
  { achievementId: 'no-floor', title: 'NO FLOOR', rarity: 'LEGENDARY', body: 'You survived Foreclosure Spiral without taking a second bank loan.', test: ({ participant, eventCombinations }) => eventCombinations.includes('foreclosure-spiral') && Number(participant.bankLoanCount) <= 1 && !participant.bankrupt },
  { achievementId: 'moral-hazard', title: 'MORAL HAZARD', rarity: 'EPIC', body: 'You took the bailout while already carrying a bank loan.', test: ({ participant }) => participant.bailoutReceived && participant.moralHazard },
  { achievementId: '41st-tile', title: 'THE 41ST TILE', rarity: 'MYTHICAL', body: 'There are forty tiles. You stepped on one more.', test: ({ participant, isWinner }) => isWinner && participant.hiddenMovementSequence },
  { achievementId: 'null-player', title: 'THE NULL PLAYER', rarity: 'MYTHICAL', body: 'Your wallet was empty. The turn continued.', test: ({ participant, isWinner }) => isWinner && participant.zeroCashReached && !participant.bankrupt },
  { achievementId: 'black-ledger', title: 'THE BLACK LEDGER', rarity: 'MYTHICAL', body: 'The bank closed the book. Something inside kept counting.', test: ({ participant, isWinner }) => isWinner && participant.comboExperienced && participant.collateralLost },
  { achievementId: 'generous-lender', title: 'GENEROUS LENDER', rarity: 'UNCOMMON', body: 'You funded a player loan that was fully repaid.', test: ({ participant, contracts }) => contracts.some(contract => loanLikeContract(contract) && contract.status === 'paid' && isLenderOf(contract, participant)) },
  { achievementId: 'silent-partner', title: 'SILENT PARTNER', rarity: 'RARE', body: 'You completed a player loan without collateral.', test: ({ participant, contracts }) => contracts.some(contract => loanLikeContract(contract) && contract.status === 'paid' && isLenderOf(contract, participant) && contract.collateralTileIndex == null) },
  { achievementId: 'collateral-damage', title: 'COLLATERAL DAMAGE', rarity: 'RARE', body: 'A loan default cost the collateral deed.', test: ({ participant, contracts }) => (participant.collateralLost && participant.bankLoanDefaulted) || contracts.some(contract => loanLikeContract(contract) && contract.status === 'defaulted' && isLenderOf(contract, participant) && contract.collateralTileIndex != null) },
  { achievementId: 'crisis-manager', title: 'CRISIS MANAGER', rarity: 'RARE', body: 'You stayed solvent through a negative global headline.', test: ({ participant, globalEvents }) => Number(participant.globalEventsExperienced) > 0 && globalEvents.some(isNegativeGlobalEvent) && !participant.bankrupt },
  { achievementId: 'double-headline', title: 'DOUBLE HEADLINE', rarity: 'LEGENDARY', body: 'You survived two global headlines in one game.', test: ({ participant }) => Number(participant.globalEventsSurvived) >= 2 },
  { achievementId: 'clean-exit', title: 'CLEAN EXIT', rarity: 'UNCOMMON', body: 'You repaid a bank loan before default.', test: ({ participant }) => participant.bankLoanStatus === 'paid' && !participant.bankLoanDefaulted },
  { achievementId: 'debt-free', title: 'DEBT FREE', rarity: 'UNCOMMON', body: 'You finished the game with clean books.', test: ({ participant, contracts }) => (!participant.bankLoanStatus || participant.bankLoanStatus === 'paid') && !contracts.some(contract => loanLikeContract(contract) && typeof contract.status === 'string' && ['active', 'due', 'defaulted'].includes(contract.status) && isBorrowerOf(contract, participant)) },
  { achievementId: 'treasure-map', title: 'TREASURE MAP', rarity: 'EPIC', body: 'You drew every Treasure card across your account history.', test: ({ treasureCardCount }) => treasureCardCount >= 16 },
  { achievementId: 'event-tourist', title: 'EVENT TOURIST', rarity: 'RARE', body: 'You experienced three different global events.', test: ({ eventCount }) => eventCount >= 3 },
];
const ACHIEVEMENT_RULE_BY_ID = new Map(ACHIEVEMENT_RULES.map(rule => [rule.achievementId, rule]));

function asArray<T>(value: T[] | null | undefined): T[];
function asArray(value: unknown): unknown[];
function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function resolveHistory(historyForAccount: AccountHistoryReader, accountId: string): AchievementMatch[] {
  const historyResult = typeof historyForAccount === 'function' ? historyForAccount(accountId) : [];
  return Array.isArray(historyResult) ? historyResult : [];
}

function countTreasureCards(input: { history: AchievementMatch[]; matchRecord: AchievementMatch; accountId: string }) {
  const { history, matchRecord, accountId } = input;
  const treasureCards = new Set();
  history.concat(matchRecord).forEach(record => {
    const owner = (record?.participants || []).find(entry => entry.accountId === accountId);
    (owner?.treasureCardsSeenList || []).forEach(card => treasureCards.add(String(card)));
  });
  return treasureCards.size;
}

function countEventNames(history: AchievementMatch[], globalEvents: unknown[]) {
  const eventNames = new Set(history.flatMap(record => (Array.isArray(record.globalEvents) ? record.globalEvents : [])));
  globalEvents.forEach(event => eventNames.add(event));
  return eventNames.size;
}

function othersCashSum(input: { participants: Participant[]; accountId: string }) {
  const { participants, accountId } = input;
  return participants
    .filter(entry => entry.accountId !== accountId)
    .reduce((sum, entry) => sum + (Number(entry.endingCash) || 0), 0);
}

// Assemble the per-player evaluation context in the original field order.
function buildMatchContext(participant: Participant, shared: SharedContext, accountId: string): EvaluationContext {
  const history = resolveHistory(shared.historyForAccount, accountId);
  return {
    participant,
    isWinner: participant.finalPlacement === 1,
    othersCash: othersCashSum({ participants: shared.participants, accountId }),
    contracts: shared.contracts,
    globalEvents: shared.globalEvents,
    eventCombinations: shared.eventCombinations,
    treasureCardCount: countTreasureCards({ history, matchRecord: shared.matchRecord, accountId }),
    eventCount: countEventNames(history, shared.globalEvents),
  };
}

// A computer persona has no account. Its earlier games come from its own record (personaHistoryFor), and its loans come
// from persona-linked contracts. The cash comparison skips this seat itself, since every bot shares a null accountId.
function buildPersonaContext(participant: Participant, shared: SharedContext, personaId: string): EvaluationContext {
  const history = shared.personaHistoryFor?.(personaId) || {};
  const treasureCards = new Set([...asArray(history.treasureCards), ...asArray(participant.treasureCardsSeenList)].map(String));
  const events = new Set([...asArray(history.events), ...shared.globalEvents].map(String));
  return {
    participant,
    isWinner: participant.finalPlacement === 1,
    othersCash: shared.participants
      .filter(entry => entry !== participant)
      .reduce((sum, entry) => sum + (Number(entry.endingCash) || 0), 0),
    contracts: shared.contracts,
    globalEvents: shared.globalEvents,
    eventCombinations: shared.eventCombinations,
    treasureCardCount: treasureCards.size,
    eventCount: events.size,
  };
}

function appendPersonaAchievements(candidates: (AccountCandidate | PersonaCandidate)[], context: EvaluationContext, personaId: string) {
  ACHIEVEMENT_RULES.forEach((rule) => {
    if (!rule.test(context)) return;
    // No accountId key: persona unlocks must never match an account or a guest row.
    candidates.push({ personaId, achievementId: rule.achievementId, title: rule.title, rarity: rule.rarity, body: rule.body });
  });
}

function appendUnlockedAchievements(candidates: (AccountCandidate | PersonaCandidate)[], context: EvaluationContext, accountId: string) {
  ACHIEVEMENT_RULES.forEach((rule) => {
    if (rule.test(context)) {
      candidates.push({ accountId, achievementId: rule.achievementId, title: rule.title, rarity: rule.rarity, body: rule.body });
    }
  });
}

export class AchievementStore {
  filePath: string;
  records: Map<string, StoredAward>;

  constructor(filePath = DEFAULT_FILE) {
    this.filePath = filePath;
    this.records = new Map();
    this.load();
  }

  key(accountId: string, achievementId: string) {
    return `${accountId}:${achievementId}`;
  }

  load() {
    const { value } = loadJson(this.filePath, loaded => Array.isArray(loaded));
    if (!value) return;
    const records = Array.isArray(value) ? value : [];
    records.forEach((entry) => {
      // A malformed entry is skipped, not fatal: the rest of the unlocks load.
      if (!entry || typeof entry !== 'object') return;
      const record = sanitize(entry);
      if (isRetiredPatrolAchievement(record.achievementId)) return;
      if (isStoredAward(record)) this.records.set(this.key(record.accountId, record.achievementId), record);
    });
  }

  persist() {
    writeJson(this.filePath, [...this.records.values()]);
  }

  unlock(record: unknown) {
    const next = sanitize(record);
    if (!isStoredAward(next)) return { created: false, record: null };
    const key = this.key(next.accountId, next.achievementId);
    const existing = this.records.get(key);
    if (existing) return { created: false, record: existing };
    const before = [...this.records];
    this.records.set(key, next);
    this.persistOrRollback(before);
    return { created: true, record: next };
  }

  // A persist that throws must not leave the change in memory: a retry would
  // see nothing to do and the disk would never catch up.
  persistOrRollback(before: [string, StoredAward][]) {
    try {
      this.persist();
    } catch (error) {
      this.records.clear();
      before.forEach(([key, record]) => this.records.set(key, record));
      throw error;
    }
  }

  remove(accountId: string, achievementId: string) {
    const key = this.key(accountId, achievementId);
    if (!this.records.has(key)) return false;
    const before = [...this.records];
    this.records.delete(key);
    this.persistOrRollback(before);
    return true;
  }

  listForAccount(accountId: string) {
    return [...this.records.values()].filter((record) => record.accountId === accountId);
  }

  purgeAccount(accountId: string) {
    const before = [...this.records];
    let removed = 0;
    for (const [key, record] of before) {
      if (record.accountId !== accountId) continue;
      this.records.delete(key);
      removed += 1;
    }
    if (removed) this.persistOrRollback(before);
    return removed;
  }

  evaluateMatch(matchRecord: AchievementMatch, historyForAccount: AccountHistoryReader = null, personaHistoryFor: PersonaHistoryReader = null) {
    const candidates: (AccountCandidate | PersonaCandidate)[] = [];
    const participants = asArray(matchRecord?.participants);
    const shared: SharedContext = {
      participants,
      contracts: asArray(matchRecord?.playerContracts),
      globalEvents: asArray(matchRecord?.globalEvents),
      eventCombinations: asArray(matchRecord?.eventCombinations),
      matchRecord,
      historyForAccount,
      personaHistoryFor,
    };
    participants.forEach((participant) => {
      if (participant.accountId) {
        appendUnlockedAchievements(candidates, buildMatchContext(participant, shared, participant.accountId), participant.accountId);
        return;
      }
      if (participant.personaId) appendPersonaAchievements(candidates, buildPersonaContext(participant, shared, participant.personaId), participant.personaId);
    });
    return candidates;
  }

  recoveryCandidatesFromAnnotatedMatch(matchRecord: AchievementMatch | null | undefined) {
    const candidates: RecoveryCandidate[] = [];
    (Array.isArray(matchRecord?.participants) ? matchRecord.participants : []).forEach(participant => {
      if (typeof participant?.accountId !== 'string' || !participant.accountId) return;
      const accountId = participant.accountId;
      const ids = Array.isArray(participant.achievementsUnlocked) ? participant.achievementsUnlocked : [];
      [...new Set(ids.filter((id): id is string => typeof id === 'string'))].forEach(achievementId => {
        const rule = ACHIEVEMENT_RULE_BY_ID.get(achievementId);
        if (!rule) return;
        candidates.push({
          accountId,
          achievementId,
          title: rule.title,
          rarity: rule.rarity,
          body: rule.body,
          unlockedAt: typeof matchRecord?.completedAt === 'string' ? matchRecord.completedAt : null,
          suppressPublicAnnouncement: matchRecord?.roomVisibility === 'private'
        });
      });
    });
    return candidates;
  }
}
