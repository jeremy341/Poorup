// Opponent minds: beliefs, desires, intentions, emotions and the relationship ledger for one bot seat (deterministic, testable).
// Theory-of-mind depth is capped at 2 (I model you modeling me, for vetoes), per the literature: decisive without search.
// The coalition signal uses only existing state (contracts, votes, live offers), so no persistence migration is needed. Money math is whole dollars.
import { finiteNumber } from './numberUtils.js';
import { livePlayers } from './botTableBrain.js';
export { summarizePublicActionProfile } from './publicActionHistory.js';
function groupTiles(game, group) {
    if (typeof game?.getGroupTiles === 'function') {
        try {
            return game.getGroupTiles(group) || [];
        }
        catch {
            return [];
        }
    }
    const tiles = Array.isArray(game?.tiles) ? game.tiles : [];
    return tiles.filter((tile) => tile?.group === group);
}
function allGroups(game) {
    const tiles = Array.isArray(game?.tiles) ? game.tiles : [];
    return [...new Set(tiles.map(tile => tile?.group).filter((group) => Boolean(group)))];
}
function groupOwnership(game, group, owner) {
    const tiles = groupTiles(game, group);
    return { group, owned: tiles.filter(tile => tile?.ownerId === owner).length, total: tiles.length };
}
// Wanted groups, most-urgent first: owned/total fraction then group size.
export function wantedGroups(game, opponentId) {
    return allGroups(game).map(group => groupOwnership(game, group, opponentId))
        .filter(({ owned, total }) => owned > 0 && owned < total)
        .sort((a, b) => b.owned / b.total - a.owned / a.total || a.total - b.total);
}
function portfolioStatus({ owned, total }) {
    if (!total)
        return 'empty';
    if (owned >= total)
        return 'complete';
    return owned >= total - 1 ? 'near' : 'partial';
}
function portfolioDesire(game, seat, cash) {
    const groups = allGroups(game).map(group => portfolioStatus(groupOwnership(game, group, seat)));
    if (groups.includes('complete'))
        return cash >= 100 ? 'developer' : 'monopolist';
    return groups.includes('near') ? 'monopolist' : 'drifter';
}
function startingCash(game) {
    return Math.max(1, Math.floor(finiteNumber(game?.settings?.startingCash, 1500)));
}
function availableCash(opponent) {
    return Math.max(0, Math.floor(finiteNumber(opponent.cash)));
}
function owesPayment(game, opponent) {
    return game?.pendingPayment?.playerId === opponent.id;
}
// Desire class from portfolio facts: monopolist / developer / survivor /
// spoiler / drifter. Drives stage-gated risk and targeting.
export function desireClass(game, opponent) {
    if (!opponent)
        return 'drifter';
    const cash = availableCash(opponent);
    const starting = startingCash(game);
    if (owesPayment(game, opponent) || cash < starting * 0.35)
        return 'survivor';
    return portfolioDesire(game, opponent.id, cash);
}
function receivesSupport(bot, opponentId) {
    const gratitude = finiteNumber(bot?.gratitude?.[opponentId]);
    const sponsorship = finiteNumber(bot?.sponsoredBy?.[opponentId]);
    return gratitude > 0 || sponsorship > 0;
}
// Emotion readout, derived from facts only (chat is never trusted):
// desperate (debt + broke), tilting (serial rescues + casino bleed),
// cooperative (funded me / dealt fairly, from my ledger).
export function emotionReadout(game, bot, opponent) {
    if (!opponent)
        return 'unknown';
    const cash = availableCash(opponent);
    const starting = startingCash(game);
    if (owesPayment(game, opponent) && cash < starting * 0.35)
        return 'desperate';
    if (finiteNumber(opponent.casinoNet) < -starting * 0.5)
        return 'tilting';
    if (receivesSupport(bot, opponent.id))
        return 'cooperative';
    return finiteNumber(bot?.grudge?.[opponent.id]) >= 3 ? 'hostile' : 'steady';
}
function interSeatDeal(deal, aId, bId) {
    if (!deal)
        return false;
    if (deal.fromPlayerId === aId)
        return deal.toPlayerId === bId;
    return deal.fromPlayerId === bId && deal.toPlayerId === aId;
}
function liveContractEvidence(game, aId, bId) {
    const contracts = game?.playerContracts || [];
    return contracts.filter(contract => {
        if (contract?.status !== 'active' && contract?.status !== 'due')
            return false;
        return interSeatDeal(contract, aId, bId);
    }).length * 2;
}
function getMindSeat(game, id) {
    return typeof game?.getPlayerById === 'function' ? game.getPlayerById(id) : null;
}
function tableAlignment(a, b) {
    const vote = a?.lastVoteChoice && a.lastVoteChoice === b?.lastVoteChoice ? 1 : 0;
    const coalition = a?.coalitionTrade && b?.coalitionTrade ? 1 : 0;
    return vote + coalition;
}
function sponsorshipEvidence(sponsor, aId, bId) {
    if (!sponsor)
        return 0;
    const sponsors = (sponsor.contributions || []).map(entry => entry.sponsorId);
    const counterpart = sponsor.buyerId === aId ? bId : sponsor.buyerId === bId ? aId : null;
    return counterpart !== null && sponsors.includes(counterpart) ? 1 : 0;
}
// Alliance score between two seats from existing state only:
// active contracts (2 each) + vote alignment (1) + coalition flag (1) +
// live pending trade/sponsor between them (1 each). Bounded small ints.
export function allianceScore(game, aId, bId) {
    if (!aId || !bId)
        return 0;
    if (aId === bId)
        return 0;
    const contracts = liveContractEvidence(game, aId, bId);
    const a = getMindSeat(game, aId);
    const b = getMindSeat(game, bId);
    const alignment = tableAlignment(a, b);
    const trade = interSeatDeal(game?.pendingTrade, aId, bId) ? 1 : 0;
    return contracts + alignment + trade + sponsorshipEvidence(game?.pendingSponsoredPurchase, aId, bId);
}
// Strongest teaming signal against me: max alliance between any two OTHER
// seats, plus whether I am the odd one out of the top pair.
export function coalitionAgainst(game, botId) {
    const others = livePlayers(game).map(player => player.id).filter(id => id !== botId);
    let top = { pair: [], score: 0 };
    for (let i = 0; i < others.length; i += 1) {
        for (let j = i + 1; j < others.length; j += 1) {
            const score = allianceScore(game, others[i], others[j]);
            if (score > top.score)
                top = { pair: [others[i], others[j]], score };
        }
    }
    return { ...top, teaming: top.score >= 3 };
}
function decayRelationship(ledger) {
    if (!ledger || typeof ledger !== 'object')
        return;
    for (const id of Object.keys(ledger)) {
        const remaining = Math.floor(finiteNumber(ledger[id]) * 0.9);
        ledger[id] = remaining;
        if (remaining <= 0)
            delete ledger[id];
    }
}
function pruneCooldowns(cooldowns, roundNumber) {
    if (!cooldowns || typeof cooldowns !== 'object')
        return;
    const round = finiteNumber(roundNumber);
    for (const key of Object.keys(cooldowns)) {
        if (finiteNumber(cooldowns[key]) <= round)
            delete cooldowns[key];
    }
}
// Relationship ledger on my own seat: gratitude/grudge per opponent with
// per-round decay. Call once per decision tick; pure besides bot fields.
export function tickLedger(bot, roundNumber) {
    if (!bot || bot.ledgerRound === roundNumber)
        return;
    bot.ledgerRound = roundNumber;
    decayRelationship(bot.grudge);
    decayRelationship(bot.gratitude);
    pruneCooldowns(bot.tradeCooldowns, roundNumber);
}
// Per-offer cool-off after a decline. The grudge ledger blocks a whole partner and decays after a turn, so an identical offer
// would come straight back. This key (partner plus the exact deeds on each side, cash ignored) keeps that one offer off the
// table for several rounds while other deals with the same partner stay open.
export function tradePairKey(partnerId, giveIndexes, requestIndexes) {
    const side = (list) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter(Number.isInteger))]
        .sort((a, b) => a - b).join(',');
    return String(partnerId) + '|' + side(giveIndexes) + '|' + side(requestIndexes);
}
export function coolOffTradePair(bot, key, untilRound) {
    if (!bot || !key)
        return;
    bot.tradeCooldowns = bot.tradeCooldowns || {};
    bot.tradeCooldowns[key] = Math.max(finiteNumber(bot.tradeCooldowns[key]), Math.floor(finiteNumber(untilRound)));
}
export function tradePairCoolingOff(bot, key, roundNumber) {
    return finiteNumber(bot?.tradeCooldowns?.[key]) > finiteNumber(roundNumber);
}
export function addGrudge(bot, opponentId, amount = 1) {
    if (!bot || !opponentId)
        return;
    bot.grudge = bot.grudge || {};
    bot.grudge[opponentId] = finiteNumber(bot.grudge[opponentId]) + Math.max(1, Math.floor(finiteNumber(amount, 1)));
}
export function addGratitude(bot, opponentId, amount = 1) {
    if (!bot || !opponentId)
        return;
    bot.gratitude = bot.gratitude || {};
    bot.gratitude[opponentId] = finiteNumber(bot.gratitude[opponentId]) + Math.max(1, Math.floor(finiteNumber(amount, 1)));
}
// Full mind readout for one opponent, for traces and advisor context.
export function readMind(game, bot, opponentId) {
    const opponent = getMindSeat(game, opponentId);
    const others = livePlayers(game).map(player => player.id).filter(id => id !== bot?.id && id !== opponentId);
    return {
        id: opponentId,
        wanted: wantedGroups(game, opponentId).slice(0, 3),
        desire: desireClass(game, opponent),
        emotion: emotionReadout(game, bot, opponent),
        withMe: allianceScore(game, bot?.id, opponentId),
        maxWithOthers: others.length ? Math.max(...others.map(id => allianceScore(game, opponentId, id))) : 0,
        grudge: finiteNumber(bot?.grudge?.[opponentId]),
        gratitude: finiteNumber(bot?.gratitude?.[opponentId]),
    };
}
