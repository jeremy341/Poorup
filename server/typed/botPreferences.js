// Preferences only: choose or value an existing, authoritative opportunity.
// Live room/game actions and guarded advisor execution remain in the dispatch adapter.
import { isLiveSeat } from './botTurnDispatch.js';
// Property purchase keeps this much cash in reserve before buying.
export const PURCHASE_RESERVE_CASH = 120;
export function createBotPreferences({ playerFinanceEnabled, planningHorizon, groupBuildPlan, vetoTrade, coalitionAgainst, portfolioValue, tradeSetChanges, TRADE_MIN_NET_GAIN, TRADE_DECLINE_COOLDOWN_ROUNDS, borrowerAcceptsContract, completesColourSet, sponsorCanFundBuyer, SPONSORSHIP_RESERVE_CASH, buildBotStrategicContext, evaluateCandidate, auctionBidDecision, declineForCheapAuction, addGrudge, coolOffTradePair, }) {
    const EVENT_POLICY = 'low-tax';
    const TRADE_ACCEPT_RATIO = 0.8;
    // House difficulty is an immediate-outcome policy: its horizon stays at 0, so
    // it must not be floored to one turn (that made House vote like Table).
    function eventChoiceHorizon(game) {
        return planningHorizon(game?.settings?.botDifficulty || 'table');
    }
    function electionNeedsCash(game, bot, fraction) {
        return Number(bot?.cash || 0) < Number(game.settings?.startingCash || 1500) * fraction;
    }
    function lowTaxValue(tiles, game, bot, landingRate) {
        const taxExposure = tiles.filter(tile => tile.type === 'tax')
            .reduce((sum, tile) => sum + Math.max(0, Number(tile.amount || tile.price) || 0), 0);
        const cashNeed = electionNeedsCash(game, bot, 0.5) ? 1.5 : 1;
        return taxExposure * 0.4 * landingRate * cashNeed;
    }
    function electionOwnedGroups(game, properties) {
        return [...new Set(properties.map(index => game.getTile?.(index)?.group).filter((group) => Boolean(group)))];
    }
    function groupBuildSavings(game, owner, group) {
        const board = (game.getGroupTiles?.(group) || []).map(tile => ({
            ...tile,
            ownerSeat: tile.ownerId === owner ? 'self' : 'bank'
        }));
        const plan = groupBuildPlan(board, group, tile => game.getPropertyHouseCost?.(tile));
        return plan ? plan.cost * 0.35 : 0;
    }
    function electionOwnedRent(game, index) {
        const tile = game.getTile?.(index);
        return Math.max(0, Number(game.calculateRent?.(tile) ?? tile?.rent) || 0);
    }
    function publicWorksValue(game, bot, landingRate) {
        const groups = electionOwnedGroups(game, bot?.properties || []);
        const buildSavings = groups.reduce((sum, group) => sum + groupBuildSavings(game, bot.id, group), 0);
        const ownedRent = (bot?.properties || []).reduce((sum, index) => sum + electionOwnedRent(game, index), 0);
        return buildSavings - ownedRent * 0.25 * landingRate;
    }
    function bankFirstValue(game, bot) {
        if (game.settings?.bankLoans === false)
            return -1;
        const offer = game.getBankLoanOffer?.(bot);
        const premiumSavings = offer?.available ? Number(offer.premium || 0) * 0.2 : 0;
        return premiumSavings + (electionNeedsCash(game, bot, 0.35) ? 25 : 0);
    }
    function cityElectionChoiceUtility(game, bot, choice) {
        const horizon = eventChoiceHorizon(game);
        const tiles = Array.isArray(game?.tiles) ? game.tiles : [];
        const landingRate = 0.08 * horizon;
        if (choice.id === 'low-tax')
            return lowTaxValue(tiles, game, bot, landingRate);
        if (choice.id === 'public-works')
            return publicWorksValue(game, bot, landingRate);
        if (choice.id === 'bank-first')
            return bankFirstValue(game, bot);
        return 0;
    }
    // The cash share below which a seat counts as distressed, and the rescue a
    // bailout pays. Both mirror the engine rules (globalEventData.js).
    const EVENT_DISTRESS_RATIO = 0.35;
    function eventStartingCash(game) {
        return Math.max(1, Number(game?.settings?.startingCash) || 1500);
    }
    function eventDistressed(game, bot) {
        return Number(bot?.cash || 0) < eventStartingCash(game) * EVENT_DISTRESS_RATIO;
    }
    // The anti-monopoly target is the portfolio under review: the target wants the
    // audit dismissed, every other seat wants the leader's rent capped.
    function antiMonopolyChoiceUtility(globalEvent, choice, _game, bot) {
        const isTarget = Boolean(globalEvent?.targetPlayerId) && globalEvent?.targetPlayerId === bot?.id;
        if (choice?.id === 'enforce')
            return isTarget ? -12 : 4;
        if (choice?.id === 'dismiss')
            return isTarget ? 6 : -1;
        return 0;
    }
    // The bailout pays the seats below the distress line: a distressed seat wants
    // the rescue, a solvent seat does not pay for it, and a loan-backed seat would
    // carry the moral-hazard premium that comes with the money.
    function bailoutChoiceUtility(_globalEvent, choice, game, bot) {
        const rescue = Math.max(50, Math.floor(eventStartingCash(game) * 0.1));
        const distressed = eventDistressed(game, bot);
        if (choice?.id === 'emergency-bailout') {
            if (distressed)
                return rescue;
            return ['active', 'due'].includes(bot?.bankLoan?.status) ? -15 : 0;
        }
        if (choice?.id === 'let-the-ledger-run')
            return distressed ? -rescue : 1;
        return 0;
    }
    // The audit keeps the tax multiplier alive: a strained seat takes the quiet
    // exit, a solvent seat keeps the books clean instead of buying the stigma.
    function legitimacyCrisisChoiceUtility(_globalEvent, choice, game, bot) {
        const strained = Number(bot?.cash || 0) < eventStartingCash(game) * 0.5;
        if (choice?.id === 'publish-audit')
            return strained ? -2 : 2;
        if (choice?.id === 'bury-audit')
            return strained ? 3 : -2;
        return 0;
    }
    // Every vote with a choice the bot can weigh on its own table. An event that
    // is not listed here keeps the legacy first-choice fallback.
    const EVENT_CHOICE_UTILITIES = {
        'anti-monopoly': antiMonopolyChoiceUtility,
        'bank-run': bailoutChoiceUtility,
        'moral-hazard': bailoutChoiceUtility,
        'legitimacy-crisis': legitimacyCrisisChoiceUtility
    };
    function globalEventPolicyUtility(globalEvent, choice, game, bot) {
        if (globalEvent?.id === 'city-election')
            return cityElectionChoiceUtility(game, bot, choice);
        const eventUtility = EVENT_CHOICE_UTILITIES[globalEvent?.id];
        if (eventUtility)
            return eventUtility(globalEvent, choice, game, bot);
        return choice?.id === EVENT_POLICY ? 1 : 0;
    }
    function selectGlobalEventPolicy(globalEvent, game = null, bot = null) {
        const choices = Array.isArray(globalEvent?.choices) ? globalEvent.choices : [];
        if (!choices.length)
            return null;
        if (!game || !bot)
            return choices.find(choice => choice.id === EVENT_POLICY) || choices[0];
        return choices.reduce((best, choice) => !best
            || globalEventPolicyUtility(globalEvent, choice, game, bot) > globalEventPolicyUtility(globalEvent, best, game, bot)
            ? choice : best, null);
    }
    function tradeLegValue(leg, getTile) {
        const cash = Number(leg?.cash || 0);
        const properties = (leg?.propertyIndexes || []).reduce((sum, index) => sum + Number(getTile(index)?.price || 0), 0);
        return cash + properties;
    }
    function clearsTradeBar(giveValue, askValue, factor) {
        // Game currency is whole dollars. Compare cents after scaling so a fair
        // $440 offer is not rejected as 440.00000000000006 by binary floating point.
        return Math.round(giveValue * 100) >= Math.round(askValue * factor * 100);
    }
    // Monopoly veto first: never hand over a build-ready monopoly completer, however flattering the face value.
    // Shapes without player ids or grouped tiles (including legacy unit tests) skip the veto and keep the pinned face-value behavior.
    function tradeVetoed(game, trade) {
        if (!game)
            return false;
        if (!trade?.toPlayerId)
            return false;
        return vetoTrade(game, trade, trade.toPlayerId).vetoed;
    }
    // Teaming premium: a proposer colluding with a third seat pays 1.5x.
    // Thin stubs without player lists simply skip the premium.
    function colludingProposer(game, trade) {
        if (!game)
            return false;
        if (!trade?.fromPlayerId)
            return false;
        if (!trade?.toPlayerId)
            return false;
        try {
            const table = coalitionAgainst(game, trade.toPlayerId);
            return Boolean(table.teaming && table.pair.includes(trade.fromPlayerId));
        }
        catch {
            return false;
        }
    }
    function teamingAcceptFactor(game, trade, factor) {
        return colludingProposer(game, trade) ? factor * 1.5 : factor;
    }
    // A deed leg the engine cannot deliver at settlement time: the deed is gone,
    // not owned by the seat that must hand it over, or encumbered.
    function tradeLegDeliverable(game, tile, ownerId) {
        if (!tile)
            return false;
        if (typeof game.tradeLegTileUnavailable === 'function') {
            return !game.tradeLegTileUnavailable(tile, ownerId);
        }
        // A board stub without the engine's own leg check: only a deed that names a
        // different owner is known to be undeliverable.
        if (tile.ownerId == null)
            return true;
        return tile.ownerId === ownerId;
    }
    function spendableCashOf(game, player) {
        if (typeof game.spendableCash === 'function')
            return Number(game.spendableCash(player));
        return Number(player?.cash || 0);
    }
    function knownSeatLive(seat) {
        return !seat || isLiveSeat(seat);
    }
    function tradeDeedsDeliverable(game, trade) {
        const giveTiles = (trade.givePropertyIndexes || []).map(index => game.getTile?.(index));
        const requestTiles = (trade.requestPropertyIndexes || []).map(index => game.getTile?.(index));
        return giveTiles.every(tile => tradeLegDeliverable(game, tile, trade.fromPlayerId))
            && requestTiles.every(tile => tradeLegDeliverable(game, tile, trade.toPlayerId));
    }
    function tradeCashDeliverable(game, trade, from, to) {
        if (to && spendableCashOf(game, to) < Number(trade.requestCash || 0))
            return false;
        // The engine checks the proposer's raw cash against giveCash at settlement.
        if (!from)
            return true;
        const available = Number(from.cash || 0);
        if (available < Number(trade.giveCash || 0))
            return false;
        return true;
    }
    // The accept-side guards the engine runs when an offer is answered (tradeApi.js settlement guards): both seats must
    // be alive, both deed legs deliverable, and the answering seat able to fund its cash leg. An offer that fails them is void
    // the moment the bot says yes, so the bot never accepts one.
    function tradeSettlementReady(game, trade) {
        if (!game || !trade)
            return true;
        if (typeof game.getPlayerById !== 'function')
            return true;
        const from = game.getPlayerById(trade.fromPlayerId);
        const to = game.getPlayerById(trade.toPlayerId);
        // A seat the board cannot resolve (a bare stub) is left to the engine.
        if (!knownSeatLive(from) || !knownSeatLive(to))
            return false;
        if (!tradeDeedsDeliverable(game, trade))
            return false;
        return tradeCashDeliverable(game, trade, from, to);
    }
    function hasPortfolio(seat) {
        return Boolean(seat && Array.isArray(seat.properties));
    }
    function changeInPortfolio(game, responder, outgoing, incoming) {
        const nextProperties = [...new Set([
                ...responder.properties.filter(index => !outgoing.includes(Number(index))),
                ...incoming
            ])];
        return portfolioValue(game, responder.id, nextProperties) - portfolioValue(game, responder.id, responder.properties);
    }
    function tradeCashDelta(trade) {
        return Number(trade.giveCash || 0) - Number(trade.requestCash || 0);
    }
    function exchangesDeeds(outgoing, incoming) {
        return outgoing.length > 0 && incoming.length > 0;
    }
    function acceptsPortfolioTrade(trade, getTile, game, responder, factor) {
        const outgoing = (trade.requestPropertyIndexes || []).map(Number);
        const incoming = (trade.givePropertyIndexes || []).map(Number);
        const propertyDelta = changeInPortfolio(game, responder, outgoing, incoming);
        // Set protection: losing a complete set requires gaining another one.
        const sets = tradeSetChanges(game, responder.id, outgoing, incoming);
        if (sets.breaks.length > sets.completes.length)
            return false;
        const net = tradeCashDelta(trade) + propertyDelta;
        // Value-neutral deed swaps merely churn the board.
        if (exchangesDeeds(outgoing, incoming) && net < TRADE_MIN_NET_GAIN)
            return false;
        const askValue = tradeLegValue({ cash: trade.requestCash, propertyIndexes: outgoing }, getTile);
        return clearsTradeBar(net, askValue, factor - 1);
    }
    function acceptsFaceValueTrade(trade, getTile, factor) {
        const giveValue = tradeLegValue({ cash: trade.giveCash, propertyIndexes: trade.givePropertyIndexes }, getTile);
        const askValue = tradeLegValue({ cash: trade.requestCash, propertyIndexes: trade.requestPropertyIndexes }, getTile);
        return clearsTradeBar(giveValue, askValue, factor);
    }
    function shouldAcceptTrade(trade, getTile, game = null) {
        if (!tradeSettlementReady(game, trade))
            return false;
        if (tradeVetoed(game, trade))
            return false;
        const factor = teamingAcceptFactor(game, trade, TRADE_ACCEPT_RATIO);
        const responder = typeof game?.getPlayerById === 'function' ? game.getPlayerById(trade?.toPlayerId) : null;
        if (hasPortfolio(responder))
            return acceptsPortfolioTrade(trade, getTile, game, responder, factor);
        return acceptsFaceValueTrade(trade, getTile, factor);
    }
    // The bot is the recipient of the offer. The terms it will sign live in
    // botContractPolicy.js (premium, collateral, set protection, equity price).
    function shouldAcceptPlayerContract(offer, bot, lender, game = null) {
        return borrowerAcceptsContract(offer, bot, { lender, game });
    }
    // The deed completing a colour set is worth more than its face price (the auction prices it that way), so it is exempt
    // from the cash floor, though the planner still weighs the thin cash it leaves. Without a board, only the flat floor applies.
    function shouldBuyProperty(bot, tile, game = null) {
        if (!tile)
            return false;
        const floor = completesColourSet(game, bot, tile) ? 0 : PURCHASE_RESERVE_CASH;
        return bot.cash >= Number(tile.price || 0) + floor;
    }
    function activePurchaseOffer(game, bot) {
        const offer = game?.pendingPurchaseOffer;
        if (!offer)
            return null;
        if (offer.playerId !== bot.id)
            return null;
        return offer;
    }
    function purchaseShortfall(bot, tile) {
        const needed = Math.max(0, Number(tile.price || 0) - Number(bot.cash || 0));
        if (needed <= 0)
            return null;
        return needed;
    }
    function sponsorshipGap(game, bot, tile) {
        if (!activePurchaseOffer(game, bot))
            return null;
        if (!tile)
            return null;
        if (shouldBuyProperty(bot, tile, game))
            return null;
        return purchaseShortfall(bot, tile);
    }
    function shouldSeekSponsorship(game, bot, tile) {
        if (!playerFinanceEnabled(game))
            return false;
        const needed = sponsorshipGap(game, bot, tile);
        return needed != null && availableSponsorCash(game, bot) >= needed;
    }
    // Only sponsors who could really give to this buyer count: a bot that
    // is round-gated, gifted-out, or loan-backed would never contribute, and a
    // request opened on its cash would park the table.
    function availableSponsorCash(game, bot) {
        return game.players
            .filter(player => player.id !== bot.id && player.isBot && !player.bankrupt && !player.disconnected)
            .filter(player => sponsorCanFundBuyer(game, player, bot))
            .reduce((sum, player) => sum + Math.max(0, Number(player.cash || 0) - SPONSORSHIP_RESERVE_CASH), 0);
    }
    // The largest standard (unimproved) rent on the board: the minimum cash a bot
    // keeps after an early purchase so one ordinary rent can still be paid.
    function earlyLapRentCover(game) {
        const tiles = Array.isArray(game?.tiles) ? game.tiles : [];
        return tiles.reduce((largest, entry) => (entry?.type === 'property'
            ? Math.max(largest, Number(entry.rent) || 0)
            : largest), 0);
    }
    // Early laps: waive the cash reserve (aggressive doctrine). The waiver still leaves one standard rent covered.
    function earlyLapCashBuy(game, bot, tile) {
        if (!tile)
            return false;
        const lap = game?.roundNumber || 99;
        if (lap > 3)
            return false;
        return bot.cash - Number(tile.price || 0) >= earlyLapRentCover(game);
    }
    function plannedPurchaseDecision(game, bot, tile) {
        const snapshot = buildBotStrategicContext(game, bot, 'purchase', game.botDecisionSequence || 0);
        const difficulty = game.settings?.botDifficulty || 'table';
        const seed = `${game.startedAt || 'pending'}:purchase`;
        const options = { difficulty, seed };
        const buy = evaluateCandidate(snapshot, { id: `buy:${tile.index}`, kind: 'buy', tileIndex: tile.index, price: tile.price, risk: 0, score: 0 }, options);
        // evaluateCandidate scores against standing still (the planner's roll baseline, always 0), so a deed is bought
        // only when its marginal value is not negative. A `pass` has no planner applier and would score 0 by construction.
        return buy.score >= 0;
    }
    // The price the bot would pay at auction right now covers the face price: declining
    // on landing would only hand rivals the deed or let the bot win it back later at
    // no better a price than the one on the card.
    function auctionWouldPayFacePrice(game, bot, tile) {
        const opening = { propertyTile: tile, highestBid: 0 };
        return auctionBidDecision(opening, bot, 0, game).maximum >= Number(tile.price || 0);
    }
    function shouldBuyWithPlan(game, bot, tile) {
        if (earlyLapCashBuy(game, bot, tile))
            return true;
        if (!shouldBuyProperty(bot, tile, game))
            return false;
        // Strategic decline: affordable but everyone is broke and the deed is not
        // my completer: let it go to auction and win it cheap.
        if (declineForCheapAuction(game, bot, tile))
            return false;
        if (!Array.isArray(game.tiles))
            return true;
        return plannedPurchaseDecision(game, bot, tile) || auctionWouldPayFacePrice(game, bot, tile);
    }
    function nearMissThresholdOk(give, ask, factor) {
        if (ask <= 0)
            return give > 0;
        return give * 100 >= Math.round(ask * factor * 60);
    }
    // Face-value ratio for rejected offers: >= 0.6 of the common acceptance bar is a
    // near-miss worth a premium counter; below that, decline outright.
    function nearMissTrade(trade, getTile) {
        if (!trade)
            return false;
        const give = tradeLegValue({ cash: trade.giveCash, propertyIndexes: trade.givePropertyIndexes }, getTile);
        const ask = tradeLegValue({ cash: trade.requestCash, propertyIndexes: trade.requestPropertyIndexes }, getTile);
        return nearMissThresholdOk(give, ask, TRADE_ACCEPT_RATIO);
    }
    function ownPendingTrade(game, bot) {
        const trade = game?.pendingTrade;
        if (!trade)
            return null;
        if (trade.fromPlayerId !== bot?.id)
            return null;
        return trade;
    }
    function tradeCanSettle(game, trade) {
        const recipient = typeof game.getPlayerById === 'function' ? game.getPlayerById(trade.toPlayerId) : null;
        if (!recipient)
            return false;
        if (recipient.bankrupt || recipient.disconnected)
            return false;
        // Negotiation depth only forbids another counter: the engine still settles an
        // offer at depth two, so the offer stays until it is answered or expires.
        return true;
    }
    // Cancel my own pending trade when it can never settle: recipient gone or
    // negotiation depth exhausted. Returns true when it acted.
    function pruneStaleOwnDeal(room, bot, game) {
        const trade = ownPendingTrade(game, bot);
        if (!trade)
            return false;
        if (tradeCanSettle(game, trade))
            return false;
        const result = room.runBotAction(bot.id, actor => room.cancelTrade(actor, { tradeId: trade.id }));
        if (result?.success === true)
            bot.lastTradeProposal = null;
        return result?.success === true;
    }
    // Grudge weight for a declined offer: three is the threshold at which the trade
    // and contract gates stop proposing to that partner, so one rejected offer
    // cools the same offer off for a few rounds of ledger decay.
    const DECLINED_OFFER_GRUDGE = 3;
    // A proposal the partner let lapse (declined, or replaced by a counter) must leave a trace, or the identical offer
    // is sent again every turn and the grudge gate reads an empty ledger. Settled and withdrawn proposals are not rejections.
    // Returns true when it recorded a declined offer.
    function recordDeclinedProposal(bot, game) {
        const proposal = bot?.lastTradeProposal;
        if (!proposal)
            return false;
        if (game?.pendingTrade?.id === proposal.id)
            return false;
        bot.lastTradeProposal = null;
        if ((Number(bot.tradesCompleted) || 0) > proposal.completedBefore)
            return false;
        addGrudge(bot, proposal.toPlayerId, DECLINED_OFFER_GRUDGE);
        // The grudge only blocks the partner for a turn; the identical offer (same
        // deeds, either price) also stays off the table for several rounds.
        if (proposal.pairKey) {
            coolOffTradePair(bot, proposal.pairKey, (Number(game?.roundNumber) || 0) + TRADE_DECLINE_COOLDOWN_ROUNDS);
        }
        return true;
    }
    return {
        globalEventPolicyUtility, selectGlobalEventPolicy, tradeLegValue, shouldAcceptTrade,
        shouldAcceptPlayerContract, shouldBuyProperty, shouldBuyWithPlan, shouldSeekSponsorship,
        nearMissTrade, pruneStaleOwnDeal, recordDeclinedProposal,
    };
}
