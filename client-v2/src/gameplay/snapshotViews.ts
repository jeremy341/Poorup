// Optional gameplay fields are less rigid than the core room envelope. Keep
// their server values at the boundary and project only the fields each view uses.
type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Fields : undefined;
const list = (value: unknown): readonly unknown[] => Array.isArray(value) ? value : [];
const numberOrZero = (value: unknown): number => Number(value) || 0;
const finiteNatural = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

type VoteStatus = 'open' | 'active' | 'passed' | 'failed' | 'expired' | 'closed';
function voteStatus(value: unknown): VoteStatus | null {
  switch (value) {
    case 'open': case 'active': case 'passed': case 'failed': case 'expired': case 'closed': return value;
    default: return null;
  }
}
const count = (value: unknown): number => finiteNatural(value) ? Math.floor(value) : 0;
const timestamp = (value: unknown): number | null => finiteNatural(value) ? value : null;

export function projectVoteKick(value: unknown) {
  const vote = fields(value);
  const status = voteStatus(vote?.status);
  if (!vote || !status) return null;
  if (typeof vote.voteId !== 'string' || typeof vote.targetPlayerId !== 'string') return null;
  return {
    voteId: vote.voteId,
    targetPlayerId: vote.targetPlayerId,
    openedAt: timestamp(vote.openedAt),
    expiresAt: timestamp(vote.expiresAt),
    eligibleCount: count(vote.eligibleCount),
    yesCount: count(vote.yesCount),
    noCount: count(vote.noCount),
    requiredYes: count(vote.requiredYes),
    status,
    summary: typeof vote.summary === 'string' ? vote.summary.slice(0, 200) : '',
  };
}

export interface FlightQuote {
  readonly tileIndex: number;
  readonly fare: number;
  readonly basis: 'arrival' | 'departure' | 'default';
  readonly payeeId: string | null;
  readonly affordable: boolean;
}

function quoteBasis(value: unknown): FlightQuote['basis'] {
  return value === 'arrival' || value === 'departure' ? value : 'default';
}

function quotePayee(value: unknown): FlightQuote['payeeId'] {
  return typeof value === 'string' && value ? value : null;
}

function readFlightQuote(option: unknown): FlightQuote[] {
  const quote = fields(option);
  if (!quote) return [];
  return [{
    tileIndex: numberOrZero(quote.tileIndex),
    fare: Math.max(0, numberOrZero(quote.fare)),
    basis: quoteBasis(quote.basis),
    payeeId: quotePayee(quote.payeeId),
    affordable: quote.affordable === true,
  }];
}

export function projectFlights(value: unknown) {
  const offer = fields(value);
  return {
    enabled: offer?.enabled === true,
    defaultFare: numberOrZero(offer?.defaultFare) || 100,
    maxFee: numberOrZero(offer?.maxFee) || 200,
    options: list(offer?.options).flatMap(readFlightQuote),
  };
}

interface ActivityLine { readonly text: string; readonly timestamp: number }

function activityLine(text: unknown, timestampValue: unknown): ActivityLine[] {
  return typeof text === 'string' && text ? [{ text, timestamp: numberOrZero(timestampValue) }] : [];
}

function roomFeedLine(entry: unknown): ActivityLine[] {
  if (typeof entry === 'string') return activityLine(entry, undefined);
  const line = fields(entry);
  return activityLine(line?.text, line?.timestamp ?? line?.createdAt);
}

function noticeLine(entry: unknown): ActivityLine[] {
  const line = fields(entry);
  return activityLine(line?.text, line?.timestamp);
}

export function projectRoomActivity(feed: unknown, notices: unknown) {
  const rawFeed = list(feed).slice();
  const gameLines = rawFeed.flatMap(roomFeedLine);
  const transient = list(notices).flatMap(noticeLine);
  const log = [...gameLines, ...transient]
    .map((entry, order) => ({ ...entry, order }))
    .sort((a,b) => b.timestamp - a.timestamp || a.order - b.order)
    .slice(0, 40)
    .map(entry => entry.text);
  return { rawFeed, log };
}

const EMPTY_FIELDS: Fields = Object.freeze({});
const BUILDING_SUPPLY = new Set(['houseLimit', 'hotelLimit']);

function withoutBuildingSupplySettings(value: unknown): Record<string, unknown> {
  const active = { ...fields(value) };
  for (const key of BUILDING_SUPPLY) delete active[key];
  return active;
}

function overrideEntries(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) return value;
  const indexed = fields(value) ?? EMPTY_FIELDS;
  return Object.entries(indexed).map(([key, value]) => ({ key, value }));
}

function withoutBuildingSupplyOverrides(value: unknown): unknown[] {
  return overrideEntries(value).filter(entry => {
    const key = fields(entry)?.key;
    return typeof key !== 'string' || !BUILDING_SUPPLY.has(key);
  });
}

function inheritedRoomFlags(effective: Fields, incoming: Fields, previous: Fields) {
  // False is an explicit setting, not a signal to continue to the older source.
  return {
    vacationPool: effective.vacationCash ?? incoming.vacationCash ?? previous.vacationPool,
    noRentInJail: effective.noRentWhileInPrison ?? incoming.noRentWhileInPrison ?? previous.noRentInJail,
  };
}

function effectiveRoomSettings(room: Fields, previous: Fields) {
  const incoming = fields(room.settings) ?? EMPTY_FIELDS;
  const roomRules = fields(room.ruleset) ?? EMPTY_FIELDS;
  const effective = fields(roomRules.effectiveSettings) ?? EMPTY_FIELDS;

  return withoutBuildingSupplySettings({
    ...previous, ...incoming, ...effective,
    ...inheritedRoomFlags(effective, incoming, previous),
    // An empty string continues to the previous board or market choice.
    rulesetOverrides: roomRules.overrides || incoming.rulesetOverrides || previous.rulesetOverrides,
    boardVariant: roomRules.boardVariant || incoming.boardVariant || previous.boardVariant,
    marketComplexity: effective.marketComplexity || incoming.marketComplexity || previous.marketComplexity,
  });
}

function projectRulesetSnapshot(value: unknown): Record<string, unknown> | null {
  const source = fields(value);
  if (!source) return null;
  const ruleset: Record<string, unknown> = { ...source, effectiveSettings: withoutBuildingSupplySettings(source.effectiveSettings) };
  for (const key of ['overrides', 'rulesetOverrides']) {
    const current = ruleset[key];
    if (current && typeof current === 'object') ruleset[key] = withoutBuildingSupplyOverrides(current);
  }
  return ruleset;
}

export function projectRoomSettings(roomValue: unknown, previousValue: unknown, rulesetValue: unknown) {
  const settings = effectiveRoomSettings(fields(roomValue) ?? EMPTY_FIELDS, fields(previousValue) ?? EMPTY_FIELDS);
  settings.rulesetOverrides = withoutBuildingSupplyOverrides(settings.rulesetOverrides);
  return { settings, ruleset: projectRulesetSnapshot(rulesetValue) };
}

export function projectAuction(value: unknown, localPlayerId: (serverId: string) => string | null) {
  const auction = fields(value);
  if (!auction) return null;
  const endsAt = Number(auction.endsAt);
  const tileIndex = Number(auction.tileIndex);
  return {
    // A dismissal snoozes this auction only, never the next one on the tile.
    id: `${tileIndex}:${numberOrZero(auction.startedAt)}`,
    active: auction.active !== false,
    tileIndex,
    bid: numberOrZero(auction.highestBid),
    leaderId: typeof auction.highestBidderId === 'string' ? localPlayerId(auction.highestBidderId) : null,
    // No invented deadline. Until the server provides one, the view is syncing.
    deadline: Number.isFinite(endsAt) && endsAt > 0 ? endsAt : null,
    caps: {},
  };
}
