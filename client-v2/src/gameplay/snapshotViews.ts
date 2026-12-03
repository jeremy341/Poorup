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
  if (!vote || !status || typeof vote.voteId !== 'string' || typeof vote.targetPlayerId !== 'string') return null;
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

export function projectFlights(value: unknown) {
  const offer = fields(value);
  const options = list(offer?.options).flatMap(option => {
    const quote = fields(option);
    if (!quote) return [];
    const result: FlightQuote = {
      tileIndex: numberOrZero(quote.tileIndex),
      fare: Math.max(0, numberOrZero(quote.fare)),
      basis: quote.basis === 'arrival' || quote.basis === 'departure' ? quote.basis : 'default',
      payeeId: typeof quote.payeeId === 'string' && quote.payeeId ? quote.payeeId : null,
      affordable: quote.affordable === true,
    };
    return [result];
  });
  return {
    enabled: offer?.enabled === true,
    defaultFare: numberOrZero(offer?.defaultFare) || 100,
    maxFee: numberOrZero(offer?.maxFee) || 200,
    options,
  };
}

interface ActivityLine { readonly text: string; readonly timestamp: number }
export function projectRoomActivity(feed: unknown, notices: unknown) {
  const rawFeed = list(feed).slice();
  const gameLines = rawFeed.flatMap((entry): ActivityLine[] => {
    const fieldsOfEntry = fields(entry);
    const text = typeof entry === 'string' ? entry : fieldsOfEntry?.text;
    if (typeof text !== 'string' || !text) return [];
    return [{ text, timestamp: numberOrZero(fieldsOfEntry?.timestamp ?? fieldsOfEntry?.createdAt) }];
  });
  const transient = list(notices).flatMap((entry): ActivityLine[] => {
    const notice = fields(entry);
    return typeof notice?.text === 'string' && notice.text
      ? [{ text: notice.text, timestamp: numberOrZero(notice.timestamp) }] : [];
  });
  const log = [...gameLines, ...transient]
    .map((entry, order) => ({ ...entry, order }))
    .sort((a,b) => b.timestamp - a.timestamp || a.order - b.order)
    .slice(0, 40)
    .map(entry => entry.text);
  return { rawFeed, log };
}

function withoutBuildingSupplySettings(value: unknown): Record<string, unknown> {
  const active = { ...fields(value) };
  delete active.houseLimit;
  delete active.hotelLimit;
  return active;
}
function withoutBuildingSupplyOverrides(value: unknown): unknown[] {
  const indexed = fields(value);
  const source = Array.isArray(value) ? list(value)
    : indexed ? Object.entries(indexed).map(([key, value]) => ({ key, value })) : [];
  return source.filter(entry => {
    const key = fields(entry)?.key;
    return key !== 'houseLimit' && key !== 'hotelLimit';
  });
}

export function projectRoomSettings(roomValue: unknown, previousValue: unknown, rulesetValue: unknown) {
  const room = fields(roomValue);
  const previous = fields(previousValue);
  const incoming = fields(room?.settings);
  const roomRules = fields(room?.ruleset);
  const effective = fields(roomRules?.effectiveSettings);
  const settings = withoutBuildingSupplySettings({
    ...previous, ...incoming, ...effective,
    vacationPool: effective?.vacationCash ?? incoming?.vacationCash ?? previous?.vacationPool,
    noRentInJail: effective?.noRentWhileInPrison ?? incoming?.noRentWhileInPrison ?? previous?.noRentInJail,
    rulesetOverrides: roomRules?.overrides || incoming?.rulesetOverrides || previous?.rulesetOverrides,
    boardVariant: roomRules?.boardVariant || incoming?.boardVariant || previous?.boardVariant,
    marketComplexity: effective?.marketComplexity || incoming?.marketComplexity || previous?.marketComplexity,
  });
  settings.rulesetOverrides = withoutBuildingSupplyOverrides(settings.rulesetOverrides);
  const rules = fields(rulesetValue);
  const ruleset: Record<string, unknown> | null = rules
    ? { ...rules, effectiveSettings: withoutBuildingSupplySettings(rules.effectiveSettings) } : null;
  if (ruleset) {
    for (const key of ['overrides', 'rulesetOverrides']) {
      const current = ruleset[key];
      if (current && typeof current === 'object') ruleset[key] = withoutBuildingSupplyOverrides(current);
    }
  }
  return { settings, ruleset };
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
