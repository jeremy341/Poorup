// Generated from client-v2/src/gameplay; do not edit.
const fields = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
const list = (value) => Array.isArray(value) ? value : [];
const numberOrZero = (value) => Number(value) || 0;
const finiteNatural = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
function voteStatus(value) {
    switch (value) {
        case 'open':
        case 'active':
        case 'passed':
        case 'failed':
        case 'expired':
        case 'closed': return value;
        default: return null;
    }
}
const count = (value) => finiteNatural(value) ? Math.floor(value) : 0;
const timestamp = (value) => finiteNatural(value) ? value : null;
export function projectVoteKick(value) {
    const vote = fields(value);
    const status = voteStatus(vote?.status);
    if (!vote || !status)
        return null;
    if (typeof vote.voteId !== 'string' || typeof vote.targetPlayerId !== 'string')
        return null;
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
function quoteBasis(value) {
    return value === 'arrival' || value === 'departure' ? value : 'default';
}
function quotePayee(value) {
    return typeof value === 'string' && value ? value : null;
}
function readFlightQuote(option) {
    const quote = fields(option);
    if (!quote)
        return [];
    return [{
            tileIndex: numberOrZero(quote.tileIndex),
            fare: Math.max(0, numberOrZero(quote.fare)),
            basis: quoteBasis(quote.basis),
            payeeId: quotePayee(quote.payeeId),
            affordable: quote.affordable === true,
        }];
}
export function projectFlights(value) {
    const offer = fields(value);
    return {
        enabled: offer?.enabled === true,
        defaultFare: numberOrZero(offer?.defaultFare) || 100,
        maxFee: numberOrZero(offer?.maxFee) || 200,
        options: list(offer?.options).flatMap(readFlightQuote),
    };
}
function activityLine(text, timestampValue) {
    return typeof text === 'string' && text ? [{ text, timestamp: numberOrZero(timestampValue) }] : [];
}
function roomFeedLine(entry) {
    if (typeof entry === 'string')
        return activityLine(entry, undefined);
    const line = fields(entry);
    return activityLine(line?.text, line?.timestamp ?? line?.createdAt);
}
function noticeLine(entry) {
    const line = fields(entry);
    return activityLine(line?.text, line?.timestamp);
}
export function projectRoomActivity(feed, notices) {
    const rawFeed = list(feed).slice();
    const gameLines = rawFeed.flatMap(roomFeedLine);
    const transient = list(notices).flatMap(noticeLine);
    const log = [...gameLines, ...transient]
        .map((entry, order) => ({ ...entry, order }))
        .sort((a, b) => b.timestamp - a.timestamp || a.order - b.order)
        .slice(0, 40)
        .map(entry => entry.text);
    return { rawFeed, log };
}
const EMPTY_FIELDS = Object.freeze({});
const BUILDING_SUPPLY = new Set(['houseLimit', 'hotelLimit']);
function withoutBuildingSupplySettings(value) {
    const active = { ...fields(value) };
    for (const key of BUILDING_SUPPLY)
        delete active[key];
    return active;
}
function overrideEntries(value) {
    if (Array.isArray(value))
        return value;
    const indexed = fields(value) ?? EMPTY_FIELDS;
    return Object.entries(indexed).map(([key, value]) => ({ key, value }));
}
function withoutBuildingSupplyOverrides(value) {
    return overrideEntries(value).filter(entry => {
        const key = fields(entry)?.key;
        return typeof key !== 'string' || !BUILDING_SUPPLY.has(key);
    });
}
function inheritedRoomFlags(effective, incoming, previous) {
    // False is an explicit setting, not a signal to continue to the older source.
    return {
        vacationPool: effective.vacationCash ?? incoming.vacationCash ?? previous.vacationPool,
        noRentInJail: effective.noRentWhileInPrison ?? incoming.noRentWhileInPrison ?? previous.noRentInJail,
    };
}
function effectiveRoomSettings(room, previous) {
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
function projectRulesetSnapshot(value) {
    const source = fields(value);
    if (!source)
        return null;
    const ruleset = { ...source, effectiveSettings: withoutBuildingSupplySettings(source.effectiveSettings) };
    for (const key of ['overrides', 'rulesetOverrides']) {
        const current = ruleset[key];
        if (current && typeof current === 'object')
            ruleset[key] = withoutBuildingSupplyOverrides(current);
    }
    return ruleset;
}
export function projectRoomSettings(roomValue, previousValue, rulesetValue) {
    const settings = effectiveRoomSettings(fields(roomValue) ?? EMPTY_FIELDS, fields(previousValue) ?? EMPTY_FIELDS);
    settings.rulesetOverrides = withoutBuildingSupplyOverrides(settings.rulesetOverrides);
    return { settings, ruleset: projectRulesetSnapshot(rulesetValue) };
}
export function projectAuction(value, localPlayerId) {
    const auction = fields(value);
    if (!auction)
        return null;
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
