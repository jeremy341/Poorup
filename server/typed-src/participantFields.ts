// Shared participant schema for the two match-record builders: matchStore.sanitizeMatch (persisted records) and
// accountStore.recordGameResults (live RoomManager players, with Set-typed fields). Both share one list of the same 60 fields in the same order.
// Coercions stay per side because record and live input differ (Sets, bankLoan.status, casinoLedger.length, raw spreads).
// Characterization goldens in server/gameLogic.test.js pin both outputs; regenerate them before changing a coercer.

import type { MatchParticipant, MatchPlayer } from './accountTypes.js';

type StoredParticipant = Readonly<Record<string, unknown>> | null | undefined;
type MatchPlacement = {
  placementById: ReadonlyMap<string, number>;
  winnerId?: string | null;
  includeMatchDetails?: boolean;
};
type ParticipantField = {
  key: string;
  source?: string;
  fromRecord(record: StoredParticipant): unknown;
  fromPlayer(player: MatchPlayer, context: MatchPlacement): unknown;
};

export const numberOrZero = (value: unknown) => Number(value) || 0;
export const nonNegative = (value: unknown) => Math.max(0, Number(value) || 0);
export const flag = (value: unknown) => value === true;
export const setSize = (value: unknown) => (value instanceof Set ? value.size : 0);

const text = (value: unknown, maxLength: number) => (typeof value === 'string' ? value.slice(0, maxLength) : null);
const COLOR_RE = /^#[0-9a-f]{6}$/i;

function avatarFromRecord(value: unknown) {
  if (!Array.isArray(value)) return null;
  return Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => {
    const row: Readonly<Record<number, unknown>> | null | undefined = value[y];
    const cell = row?.[x];
    return typeof cell === 'string' && COLOR_RE.test(cell) ? cell.toLowerCase() : null;
  }));
}

function stringList(value: unknown, limit: number) {
  if (!Array.isArray(value)) return [];
  const items: readonly unknown[] = value;
  return items.slice(0, limit).filter(item => typeof item === 'string').map(item => item.slice(0, 80));
}

function cardDrawCounts(value: unknown, objectOnly = false) {
  if (objectOnly && (!value || typeof value !== 'object')) return { surprise: 0, treasure: 0 };
  const draws = value as { surprise?: unknown; treasure?: unknown } | null | undefined;
  return { surprise: nonNegative(draws?.surprise), treasure: nonNegative(draws?.treasure) };
}

// One descriptor per participant field, in output order.
export const PARTICIPANT_FIELDS: readonly ParticipantField[] = [
  { key: 'accountId', fromRecord: (v) => (typeof v?.accountId === 'string' ? v.accountId : null), fromPlayer: (p) => p.accountId },
  // Computer seats carry a persona id instead of an account, so their unlocks can be kept apart from accounts.
  { key: 'personaId', fromRecord: (v) => (typeof v?.personaId === 'string' ? v.personaId.slice(0, 40) : null), fromPlayer: (p) => (p.isBot && typeof p.personaId === 'string' ? p.personaId : null) },
  { key: 'displayNameAtMatch', fromRecord: (v) => (typeof v?.displayNameAtMatch === 'string' ? v.displayNameAtMatch.slice(0, 24) : 'PLAYER'), fromPlayer: (p) => p.nickname },
  { key: 'colorAtMatch', fromRecord: (v) => (typeof v?.colorAtMatch === 'string' ? v.colorAtMatch : '#35a653'), fromPlayer: (p) => p.color },
  { key: 'finalPlacement', fromRecord: (v) => (typeof v?.finalPlacement === 'number' && Number.isInteger(v.finalPlacement) && v.finalPlacement > 0 ? v.finalPlacement : null), fromPlayer: (p, ctx) => ctx.placementById.get(p.id) || (p.id === ctx.winnerId ? 1 : null) },
  { key: 'endingCash', fromRecord: (v) => nonNegative(v?.endingCash), fromPlayer: (p) => nonNegative(p.cash) },
  { key: 'propertyCount', fromRecord: (v) => nonNegative(v?.propertyCount), fromPlayer: (p) => (Array.isArray(p.properties) ? p.properties.length : 0) },
  { key: 'bankrupt', fromRecord: (v) => flag(v?.bankrupt), fromPlayer: (p) => Boolean(p.bankrupt) },
  { key: 'disconnected', fromRecord: (v) => flag(v?.disconnected), fromPlayer: (p) => Boolean(p.disconnected) },
  { key: 'auctionWins', fromRecord: (v) => nonNegative(v?.auctionWins), fromPlayer: (p) => nonNegative(p.auctionWins) },
  { key: 'rentCollected', fromRecord: (v) => nonNegative(v?.rentCollected), fromPlayer: (p) => nonNegative(p.rentCollected) },
  { key: 'globalEventsExperienced', fromRecord: (v) => nonNegative(v?.globalEventsExperienced), fromPlayer: (p) => nonNegative(p.globalEventsExperienced) },
  { key: 'globalEventsSurvived', fromRecord: (v) => nonNegative(v?.globalEventsSurvived), fromPlayer: (p) => nonNegative(p.globalEventsSurvived) },
  { key: 'casinoNet', fromRecord: (v) => numberOrZero(v?.casinoNet), fromPlayer: (p) => numberOrZero(p.casinoNet) },
  { key: 'casinoBets', fromRecord: (v) => nonNegative(v?.casinoBets), fromPlayer: (p) => (Array.isArray(p.casinoLedger) ? p.casinoLedger.length : 0) },
  { key: 'casinoMaxStake', fromRecord: (v) => nonNegative(v?.casinoMaxStake), fromPlayer: (p) => nonNegative(p.casinoMaxStake) },
  { key: 'casinoTotalStaked', fromRecord: (v) => nonNegative(v?.casinoTotalStaked), fromPlayer: (p) => nonNegative(p.casinoTotalStaked) },
  { key: 'casinoAllIn', fromRecord: (v) => flag(v?.casinoAllIn), fromPlayer: (p) => flag(p.casinoAllIn) },
  { key: 'casinoOneDollar', fromRecord: (v) => flag(v?.casinoOneDollar), fromPlayer: (p) => flag(p.casinoOneDollar) },
  { key: 'marketTrades', fromRecord: (v) => nonNegative(v?.marketTrades), fromPlayer: (p) => nonNegative(p.marketTrades) },
  { key: 'crisisMarketProfit', fromRecord: (v) => flag(v?.crisisMarketProfit), fromPlayer: (p) => flag(p.crisisMarketProfit) },
  { key: 'bankLoanStatus', fromRecord: (v) => text(v?.bankLoanStatus, 20), fromPlayer: (p) => (typeof p.bankLoan?.status === 'string' ? p.bankLoan.status : null) },
  { key: 'bankLoanDefaulted', fromRecord: (v) => flag(v?.bankLoanDefaulted), fromPlayer: (p) => p.bankLoan?.status === 'defaulted' },
  { key: 'bankLoanCount', fromRecord: (v) => nonNegative(v?.bankLoanCount), fromPlayer: (p) => nonNegative(p.bankLoanCount) },
  { key: 'airportVisits', fromRecord: (v) => nonNegative(v?.airportVisits), fromPlayer: (p) => setSize(p.airportVisits) },
  { key: 'taxTilesVisited', fromRecord: (v) => nonNegative(v?.taxTilesVisited), fromPlayer: (p) => setSize(p.taxTilesVisited) },
  { key: 'maxRentPayersInRound', fromRecord: (v) => nonNegative(v?.maxRentPayersInRound), fromPlayer: (p) => nonNegative(p.maxRentPayersInRound) },
  { key: 'auctionUnderListWins', fromRecord: (v) => nonNegative(v?.auctionUnderListWins), fromPlayer: (p) => nonNegative(p.auctionUnderListWins) },
  { key: 'loanWarningSeen', fromRecord: (v) => flag(v?.loanWarningSeen), fromPlayer: (p) => flag(p.loanWarningSeen) },
  { key: 'badIdeaLoan', fromRecord: (v) => flag(v?.badIdeaLoan), fromPlayer: (p) => flag(p.badIdeaLoan) },
  { key: 'prisonBreak', fromRecord: (v) => flag(v?.prisonBreak), fromPlayer: (p) => flag(p.prisonBreak) },
  { key: 'fullGroups', fromRecord: (v) => nonNegative(v?.fullGroups), fromPlayer: (p) => setSize(p.fullGroups) },
  { key: 'evenBuilds', fromRecord: (v) => nonNegative(v?.evenBuilds), fromPlayer: (p) => nonNegative(p.evenBuilds) },
  { key: 'councilWins', fromRecord: (v) => nonNegative(v?.councilWins), fromPlayer: (p) => nonNegative(p.councilWins) },
  { key: 'publicWorksBuilds', fromRecord: (v) => nonNegative(v?.publicWorksBuilds), fromPlayer: (p) => nonNegative(p.publicWorksBuilds) },
  {
    key: 'cardDraws',
    fromRecord: (v) => cardDrawCounts(v?.cardDraws, true),
    fromPlayer: (p) => cardDrawCounts(p.cardDraws),
  },
  { key: 'zeroCashReached', fromRecord: (v) => flag(v?.zeroCashReached), fromPlayer: (p) => flag(p.zeroCashReached) },
  { key: 'collateralLost', fromRecord: (v) => flag(v?.collateralLost), fromPlayer: (p) => flag(p.collateralLost) },
  { key: 'comboExperienced', fromRecord: (v) => flag(v?.comboExperienced), fromPlayer: (p) => flag(p.comboExperienced) },
  { key: 'bubbleSurvivor', fromRecord: (v) => flag(v?.bubbleSurvivor), fromPlayer: (p) => flag(p.bubbleSurvivor) },
  { key: 'rebuiltAfterHousingBubble', fromRecord: (v) => flag(v?.rebuiltAfterHousingBubble), fromPlayer: (p) => flag(p.rebuiltAfterHousingBubble) },
  { key: 'foreclosureNoSecondLoan', fromRecord: (v) => flag(v?.foreclosureNoSecondLoan), fromPlayer: (p) => flag(p.foreclosureNoSecondLoan) },
  { key: 'housingBubbleEnded', fromRecord: (v) => flag(v?.housingBubbleEnded), fromPlayer: (p) => flag(p.housingBubbleEnded) },
  { key: 'soldBuildingsDuringHousingBubble', fromRecord: (v) => nonNegative(v?.soldBuildingsDuringHousingBubble), fromPlayer: (p) => nonNegative(p.soldBuildingsDuringHousingBubble) },
  { key: 'boughtDuringHousingBubble', fromRecord: (v) => flag(v?.boughtDuringHousingBubble), fromPlayer: (p) => flag(p.boughtDuringHousingBubble) },
  { key: 'airportOwnedDuringStrike', fromRecord: (v) => flag(v?.airportOwnedDuringStrike), fromPlayer: (p) => flag(p.airportOwnedDuringStrike) },
  { key: 'nonAirportRentDuringStrike', fromRecord: (v) => flag(v?.nonAirportRentDuringStrike), fromPlayer: (p) => flag(p.nonAirportRentDuringStrike) },
  { key: 'tradesDuringCombo', fromRecord: (v) => nonNegative(v?.tradesDuringCombo), fromPlayer: (p) => nonNegative(p.tradesDuringCombo) },
  { key: 'groupTherapyTrade', fromRecord: (v) => flag(v?.groupTherapyTrade), fromPlayer: (p) => flag(p.groupTherapyTrade) },
  { key: 'unanimousVote', fromRecord: (v) => flag(v?.unanimousVote), fromPlayer: (p) => flag(p.unanimousVote) },
  { key: 'publicEnemy', fromRecord: (v) => flag(v?.publicEnemy), fromPlayer: (p) => flag(p.publicEnemy) },
  { key: 'compromisedCouncil', fromRecord: (v) => flag(v?.compromisedCouncil), fromPlayer: (p) => flag(p.compromisedCouncil) },
  { key: 'coalitionTrade', fromRecord: (v) => flag(v?.coalitionTrade), fromPlayer: (p) => flag(p.coalitionTrade) },
  { key: 'bailoutReceived', fromRecord: (v) => flag(v?.bailoutReceived), fromPlayer: (p) => flag(p.bailoutReceived) },
  { key: 'moralHazard', fromRecord: (v) => flag(v?.moralHazard), fromPlayer: (p) => flag(p.moralHazard) },
  { key: 'treasureCardsSeen', fromRecord: (v) => nonNegative(v?.treasureCardsSeen), fromPlayer: (p) => setSize(p.treasureCardsSeen) },
  {
    key: 'treasureCardsSeenList',
    fromRecord: (v) => (Array.isArray(v?.treasureCardsSeenList) ? v.treasureCardsSeenList.slice(0, 32).map((value: unknown) => String(value).slice(0, 160)) : []),
    fromPlayer: (p) => (p.treasureCardsSeen instanceof Set ? [...p.treasureCardsSeen].slice(0, 32) : []),
  },
  { key: 'underdogAtHalfway', fromRecord: (v) => flag(v?.underdogAtHalfway), fromPlayer: (p) => flag(p.underdogAtHalfway) },
  { key: 'oneMoreTurn', fromRecord: (v) => flag(v?.oneMoreTurn), fromPlayer: (p) => flag(p.oneMoreTurn) },
  { key: 'moveCount', fromRecord: (v) => nonNegative(v?.moveCount), fromPlayer: (p) => nonNegative(p.moveCount) },
  { key: 'hiddenMovementSequence', fromRecord: (v) => flag(v?.hiddenMovementSequence), fromPlayer: (p) => flag(p.hiddenMovementSequence) },
];

// Optional per-participant counters are only serialized when the live player
// actually owns the field. This preserves the legacy participant shape while
// allowing completed trades to contribute truthful season metrics.
const OPTIONAL_PARTICIPANT_FIELDS: readonly ParticipantField[] = [
  { key: 'tradesCompleted', fromRecord: (v) => nonNegative(v?.tradesCompleted), fromPlayer: (p) => nonNegative(p.tradesCompleted) },
  { key: 'itemsHeld', source: 'items', fromRecord: (v) => nonNegative(v?.itemsHeld), fromPlayer: (p) => (Array.isArray(p.items) ? p.items.length : 0) },
  { key: 'matchRebate', fromRecord: (v) => nonNegative(v?.matchRebate), fromPlayer: (p) => nonNegative(p.matchRebate) },
  { key: 'bestTradeNet', fromRecord: (v) => nonNegative(v?.bestTradeNet), fromPlayer: (p) => nonNegative(p.bestTradeNet) }
];

const MATCH_DETAIL_FIELDS: readonly ParticipantField[] = [
  { key: 'avatarAtMatch', fromRecord: (v) => avatarFromRecord(v?.avatarAtMatch), fromPlayer: (p) => avatarFromRecord(p.avatarGrid) },
  { key: 'completedGroups', fromRecord: (v) => nonNegative(v?.completedGroups ?? v?.fullGroups), fromPlayer: (p) => setSize(p.fullGroups) },
  { key: 'achievementsUnlocked', fromRecord: (v) => stringList(v?.achievementsUnlocked, 32), fromPlayer: (p) => stringList(p.achievementsUnlocked, 32) },
  { key: 'mythicalUnlocked', fromRecord: (v) => flag(v?.mythicalUnlocked), fromPlayer: (p) => flag(p.mythicalUnlocked) },
];

// Build one participant from a record-shaped object (matchStore input).
export function sanitizeParticipant(participant: unknown): MatchParticipant {
  const source = participant as StoredParticipant;
  const result: MatchParticipant = {};
  PARTICIPANT_FIELDS.forEach((field) => {
    result[field.key] = field.fromRecord(source);
  });
  OPTIONAL_PARTICIPANT_FIELDS.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(participant || {}, field.key)) result[field.key] = field.fromRecord(source);
  });
  if (MATCH_DETAIL_FIELDS.some(field => Object.prototype.hasOwnProperty.call(participant || {}, field.key))) {
    MATCH_DETAIL_FIELDS.forEach((field) => { result[field.key] = field.fromRecord(source); });
  }
  return result;
}

// Build one participant from a live player (accountStore input).
export function participantFromPlayer(player: MatchPlayer, context: MatchPlacement): MatchParticipant {
  const result: MatchParticipant = {};
  PARTICIPANT_FIELDS.forEach((field) => {
    result[field.key] = field.fromPlayer(player, context);
  });
  OPTIONAL_PARTICIPANT_FIELDS.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(player || {}, field.source || field.key)) result[field.key] = field.fromPlayer(player, context);
  });
  if (context?.includeMatchDetails) {
    MATCH_DETAIL_FIELDS.forEach((field) => { result[field.key] = field.fromPlayer(player, context); });
  }
  return result;
}
