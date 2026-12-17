import { PROPERTY_RENT_MULTIPLIERS, RAILROAD_RENT, UTILITY_DICE_MULTIPLIERS } from './gameData.js';


type SeatId = string | number;
type ForecastOwner = { id: SeatId };
type MaybeOwner = ForecastOwner | null | undefined;
type EffectTable = Record<string, unknown>;
type ForecastEvent = {
  id?: string;
  phase?: string;
  resolvedChoice?: string | null;
  targetPlayerId?: SeatId | null;
  targetSeat?: string;
  effects?: EffectTable | null;
};
type MaybeEvent = ForecastEvent | null | undefined;
type EventId = string | null | undefined;

export interface RentForecastTile {
  type?: string;
  group?: string | null;
  ownerId?: SeatId | null;
  mortgaged?: boolean;
  houseCount?: number;
  rent?: number;
}
type MaybeTile = RentForecastTile | null | undefined;
export interface RentForecastGame {
  players?: readonly ForecastOwner[];
  tiles?: readonly RentForecastTile[];
  lastDice?: readonly number[] | null;
  settings?: { doubleRent?: unknown } | null;
  globalEvent?: ForecastEvent | null;
  getPlayerById?(id: SeatId | null | undefined): MaybeOwner;
  hasFullSet(id: SeatId, group: string): boolean;
  activeEventEffects?(): EffectTable;
}
export interface RentForecastSnapshotTile extends RentForecastTile { ownerSeat?: string | null }
export interface RentForecastSnapshot {
  board?: readonly RentForecastSnapshotTile[] | null;
  rulesDigest?: { doubleRent?: unknown; globalEvents?: { activeEffects?: EffectTable | null } | null } | null;
  activeEvent?: ForecastEvent | null;
}

type EventInput = {
  tile: RentForecastTile;
  event: MaybeEvent;
  effects: EffectTable;
  ownerSeat: string;
  ownerId?: SeatId | null;
};
type EventContext = Omit<EventInput, 'effects'> & { eventId: EventId };
type RentRule = { id: string; factor: number; factorKey?: string; matches(context: EventContext): boolean };
type RentFactsInput<Factor> = {
  tile?: MaybeTile;
  hasFullSet?: unknown;
  doubleRent?: unknown;
  ownedRailroadCount?: unknown;
  ownedUtilityCount?: unknown;
  diceTotal?: unknown;
  eventFactors?: readonly Factor[] | null;
  rentCap?: unknown;
};
export interface RentFacts<Factor = number> {
  tile: RentForecastTile;
  hasFullSet: boolean;
  doubleRent: boolean;
  ownedRailroadCount: number;
  ownedUtilityCount: number;
  diceTotal: number;
  eventFactors: readonly Factor[];
  rentCap: number | null;
}

// The "premium districts" every premium mechanism keys on. Hoisted above the rule table so both paths agree on membership:
// the boom hardcoded Dark Blue while premiumEventFactors listed Metro Silver, and the boom suppresses the generic path,
// so Metro Silver's surge was dropped entirely. Metro Gold is in neither list: a design question, not a bug.
const PREMIUM_GROUPS: readonly (string | null | undefined)[] = ['Dark Blue', 'Metro Silver'];

const DIRECT_EVENT_RULES: readonly RentRule[] = [
  { id: 'housing-bubble', factor: 0.65, matches: ({ tile }) => tile.type === 'property' },
  { id: 'airport-strike', factor: 0, matches: ({ tile }) => tile.type === 'railroad' },
  // Not read via factorKey: rent.test.js pins 'tourism-skips-premium-multiplier' at 45 with premiumRentMultiplier 2,
  // so the boom ignores the effect payload and uses its own 1.3. Premium groups still come from PREMIUM_GROUPS.
  { id: 'tourism-boom', factor: 1.3, matches: ({ tile }) => PREMIUM_GROUPS.includes(tile.group) },
  // factorKey reads the declared event effect so tuning the effect (e.g.
  // globalEventData anti-monopoly leaderRentMultiplier) reaches live rent
  // instead of desyncing a hardcoded duplicate.
  { id: 'anti-monopoly', factor: 0.6, factorKey: 'leaderRentMultiplier', matches: antiMonopolyTargetsOwner },
  { id: 'energy-crisis', factor: 1.5, matches: ({ tile }) => tile.type === 'utility' },
  { id: 'city-election', factor: 0.75, matches: cityElectionTargetsProperty },
];

function antiMonopolyTargetsOwner({ tile, event, ownerSeat, ownerId }: EventContext) {
  if (event!.resolvedChoice === 'dismiss') return false;
  if (event!.targetPlayerId) return event!.targetPlayerId === ownerId;
  return event!.targetSeat === ownerSeat && Boolean(tile);
}

function cityElectionTargetsProperty({ tile, event }: EventContext) {
  return event!.resolvedChoice === 'public-works' && tile.type === 'property';
}

function directEventFactors(context: EventContext) {
  // No active event means no rule can match (every rule names an event id), so the rule table is not scanned.
  if (context.eventId === null) return [];
  return DIRECT_EVENT_RULES
    .filter(rule => rule.id === context.eventId && rule.matches(context))
    .map(rule => (rule.factorKey ? Number(context.event?.effects?.[rule.factorKey]) || rule.factor : rule.factor));
}

function infrastructureEventFactors(tile: RentForecastTile, eventId: EventId, effects: EffectTable) {
  const factors = [];
  if (tile.type === 'railroad' && eventId !== 'airport-strike') factors.push(effects.airportRentMultiplier);
  if (tile.type === 'utility' && eventId !== 'energy-crisis') factors.push(effects.utilityRentMultiplier);
  return factors;
}

function premiumEventFactors(tile: RentForecastTile, eventId: EventId, effects: EffectTable) {
  // tourism-boom applies its own direct factor above, so it suppresses this
  // path instead of double-surging the same districts.
  if (!PREMIUM_GROUPS.includes(tile.group) || eventId === 'tourism-boom') return [];
  return [effects.premiumRentMultiplier];
}

function globalEventFactors(eventId: EventId, effects: EffectTable) {
  if (eventId === 'housing-bubble') return [];
  const multiplier = Number(effects.rentMultiplier);
  return multiplier > 0 ? [multiplier] : [];
}

function eventFactorsFor({ tile, event, effects, ownerSeat, ownerId = null }: EventInput) {
  const eventId = event?.phase === 'active' ? event.id : null;
  const context = { tile, event, ownerSeat, ownerId, eventId };
  const factors = [
    ...directEventFactors(context),
    ...infrastructureEventFactors(tile, eventId, effects),
    ...premiumEventFactors(tile, eventId, effects),
    ...globalEventFactors(eventId, effects),
  ];
  return factors.filter(value => Number.isFinite(Number(value))).map(Number);
}

function normalizeFacts<Factor>({ tile, hasFullSet = false, doubleRent = false, ownedRailroadCount = 0, ownedUtilityCount = 0, diceTotal = 2, eventFactors = [], rentCap = null }: RentFactsInput<Factor>, { copyTile = true } = {}): RentFacts<Factor> {
  return {
    tile: copyTile && tile ? { ...tile } : tile || {},
    hasFullSet: hasFullSet === true,
    doubleRent: doubleRent === true,
    ownedRailroadCount: Math.max(0, Math.floor(Number(ownedRailroadCount) || 0)),
    ownedUtilityCount: Math.max(0, Math.floor(Number(ownedUtilityCount) || 0)),
    diceTotal: Math.max(2, Math.floor(Number(diceTotal) || 0)),
    eventFactors: Array.isArray(eventFactors) ? eventFactors : [],
    rentCap: Number.isFinite(Number(rentCap)) ? Number(rentCap) : null
  };
}

function rentForProperty(tile: RentForecastTile, facts: RentFacts<unknown>) {
  const baseRent = Number(tile.rent) || 0;
  const level = Math.max(0, Math.min(5, Math.floor(Number(tile.houseCount) || 0)));
  if (level > 0) return Math.floor(baseRent * PROPERTY_RENT_MULTIPLIERS[level]);
  const setMultiplier = facts.doubleRent && facts.hasFullSet ? 2 : 1;
  return baseRent * setMultiplier;
}

function rentForRailroad(facts: RentFacts<unknown>) {
  const count = Math.min(Math.max(facts.ownedRailroadCount, 1), RAILROAD_RENT.length);
  return RAILROAD_RENT[count - 1];
}

function rentForUtility(tile: RentForecastTile, facts: RentFacts<unknown>) {
  if (facts.ownedUtilityCount <= 0) return Number(tile.rent) || 20;
  const count = Math.min(facts.ownedUtilityCount, UTILITY_DICE_MULTIPLIERS.length);
  return facts.diceTotal * UTILITY_DICE_MULTIPLIERS[count - 1];
}

function baseRentFor(tile: RentForecastTile, facts: RentFacts<unknown>) {
  if (tile.type === 'property') return rentForProperty(tile, facts);
  if (tile.type === 'railroad') return rentForRailroad(facts);
  if (tile.type === 'utility') return rentForUtility(tile, facts);
  return Number(tile.rent) || 0;
}

function applyRentFactors(rent: number, factors: readonly unknown[]) {
  return factors.reduce<number>((value, factor) => {
    if (!Number.isFinite(Number(factor))) return value;
    return value * Number(factor);
  }, rent);
}

// The rent cap is a per-payment ceiling the live engine charges once, after
// the event factors. Projects that price rent elsewhere (the bot auction
// ceiling) share this helper so they cannot disagree with the charge.
export function applyRentCap(rent: number, rentCap: number | null | undefined) {
  return rentCap! > 0 ? Math.min(rent, rentCap!) : rent;
}

function rentFromNormalized(normalized: RentFacts<unknown>) {
  if (normalized.tile.mortgaged) return 0;
  const baseRent = baseRentFor(normalized.tile, normalized);
  const adjustedRent = applyRentFactors(baseRent, normalized.eventFactors);
  return Math.max(0, Math.floor(applyRentCap(adjustedRent, normalized.rentCap)));
}

export function calculateRentFromFacts(facts?: RentFactsInput<unknown> | null) {
  return rentFromNormalized(normalizeFacts(facts || {}));
}

function gameOwner(game: RentForecastGame, tile: MaybeTile) {
  if (typeof game?.getPlayerById !== 'function') return null;
  return game.getPlayerById(tile?.ownerId);
}

function gameOwnerSeat(game: RentForecastGame, owner: MaybeOwner) {
  if (!owner) return 'bank';
  const ownerIndex = (game.players || []).indexOf(owner);
  return ownerIndex === 0 ? 'self' : `opponent-${ownerIndex}`;
}

function countOwnedGameAssets(game: RentForecastGame, ownerId: SeatId | null | undefined, type: string) {
  return (game?.tiles || []).filter(entry => entry.type === type && entry.ownerId === ownerId && !entry.mortgaged).length;
}

function storedGameDiceTotal(game: RentForecastGame) {
  const dice = game?.lastDice || [];
  return Math.max(2, (dice[0] || 0) + (dice[1] || 0));
}

function gameDiceTotal(game: RentForecastGame, diceTotal: number | null | undefined) {
  return diceTotal ?? storedGameDiceTotal(game);
}

function gameRentEffects(game: RentForecastGame) {
  if (typeof game?.activeEventEffects !== 'function') return {};
  return game.activeEventEffects();
}

function gameRentCap(effects: EffectTable) {
  const cap = Number(effects.rentCap);
  return cap;
}

function gameOwnedCount(game: RentForecastGame, owner: MaybeOwner, tile: MaybeTile, type: string) {
  if (!owner) return 0;
  return countOwnedGameAssets(game, tile?.ownerId, type);
}

function gameRentContext(game: RentForecastGame, tile: MaybeTile) {
  const owner = gameOwner(game, tile);
  const ownerSeat = gameOwnerSeat(game, owner);
  const effects = gameRentEffects(game);
  return { owner, ownerSeat, effects, event: game?.globalEvent || null, rentCap: gameRentCap(effects) };
}

function ownerHasFullSet(game: RentForecastGame, owner: MaybeOwner, tile: MaybeTile) {
  if (!owner) return false;
  if (!tile?.group) return false;
  return game.hasFullSet(owner.id, tile.group);
}

export function rentFactsFromGame(game: RentForecastGame, tile: MaybeTile, diceTotal?: number | null): RentFacts {
  const context = gameRentContext(game, tile);
  return normalizeFacts({
    tile,
    hasFullSet: ownerHasFullSet(game, context.owner, tile),
    doubleRent: game?.settings?.doubleRent,
    ownedRailroadCount: gameOwnedCount(game, context.owner, tile, 'railroad'),
    ownedUtilityCount: gameOwnedCount(game, context.owner, tile, 'utility'),
    diceTotal: gameDiceTotal(game, diceTotal),
    eventFactors: eventFactorsFor({ tile: tile || {}, ...context, ownerId: context.owner?.id }),
    rentCap: context.rentCap
  });
}

// One pass over the board answers every ownership question a rent lookup asks: the tile's group (size and how much
// the owner holds) and the owner's unmortgaged railroads and utilities. The planner calls this millions of times per
// expert match, so it must not filter the board once per question.
function earnsNetworkRent(tile: RentForecastSnapshotTile, ownerSeat: string) {
  return ownerSeat !== 'bank' && tile.ownerSeat === ownerSeat && !tile.mortgaged;
}

function snapshotBoardCounts(board: readonly RentForecastSnapshotTile[], group: RentForecastTile['group'], ownerSeat: string) {

  let groupSize = 0;
  let groupOwned = 0;
  let railroads = 0;
  let utilities = 0;
  for (let index = 0; index < board.length; index += 1) {
    const entry = board[index];
    const ownedByOwner = entry.ownerSeat === ownerSeat;
    const inGroup = Boolean(group) && entry.group === group;
    const ownedAsset = earnsNetworkRent(entry, ownerSeat);
    if (inGroup) groupSize += 1;
    if (inGroup && ownedByOwner) groupOwned += 1;
    if (ownedAsset && entry.type === 'railroad') railroads += 1;
    if (ownedAsset && entry.type === 'utility') utilities += 1;
  }
  return { hasFullSet: groupSize > 0 && groupSize === groupOwned, railroads, utilities };
}

function snapshotEffects(snapshot: RentForecastSnapshot | null | undefined) {
  return snapshot?.rulesDigest?.globalEvents?.activeEffects || {};
}

function snapshotOwnerSeat(tile: RentForecastSnapshotTile | null | undefined) {
  return tile?.ownerSeat || 'bank';
}

function snapshotRentContext(snapshot: RentForecastSnapshot | null | undefined) {
  const effects = snapshotEffects(snapshot);
  return {
    effects,
    event: snapshot?.activeEvent || null,
    doubleRent: snapshot?.rulesDigest?.doubleRent,
  };
}

function snapshotRentFacts(snapshot: RentForecastSnapshot | null | undefined, tile: RentForecastSnapshotTile | null | undefined, diceTotal: number | null | undefined, copyTile: boolean): RentFacts {
  const board = snapshot?.board || [];
  const ownerSeat = snapshotOwnerSeat(tile);
  const counts = snapshotBoardCounts(board, tile?.group, ownerSeat);
  const context = snapshotRentContext(snapshot);
  return normalizeFacts({
    tile,
    hasFullSet: counts.hasFullSet,
    doubleRent: context.doubleRent,
    ownedRailroadCount: counts.railroads,
    ownedUtilityCount: counts.utilities,
    diceTotal,
    eventFactors: eventFactorsFor({ tile: tile || {}, event: context.event, effects: context.effects, ownerSeat }),
    rentCap: context.effects.rentCap
  }, { copyTile });
}

export function rentFactsFromSnapshot(snapshot: RentForecastSnapshot | null | undefined, tile: RentForecastSnapshotTile | null | undefined, diceTotal?: number | null): RentFacts {
  return snapshotRentFacts(snapshot, tile, diceTotal, true);
}

// The rent a snapshot tile charges, without the facts copy: the facts are consumed by this call alone, so it is the same number
// as calculateRentFromFacts(rentFactsFromSnapshot(...)) with two fewer object copies per call.
export function rentFromSnapshot(snapshot: RentForecastSnapshot | null | undefined, tile: RentForecastSnapshotTile | null | undefined, diceTotal?: number | null) {
  return rentFromNormalized(snapshotRentFacts(snapshot, tile, diceTotal, false));
}
