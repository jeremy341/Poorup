// Candidate projection only. These functions mutate the detached planner
// state, never the source snapshot / authoritative game or market.
import { finiteNumber, nonNegativeWhole } from './numberUtils.js';
export function marketQuote(snapshot, instrumentId) {
    const quote = Number(snapshot.marketQuotes?.[instrumentId]);
    return Number.isFinite(quote) && quote > 0 ? quote : null;
}
export function createBotPlannerMutators({ MARKET_FEE_RATE, tileFor, applyOpenMargin, applyReduceMargin, applyOpenShort, applyCoverShort, applySettleShortDefault, }) {
    function applyPropertyTransfer(state, indexes, fromSeat, toSeat) {
        (indexes || []).forEach(index => {
            const tile = state.board.find(entry => entry.index === Number(index));
            if (!tile || tile.ownerSeat !== fromSeat)
                return;
            tile.ownerSeat = toSeat;
            tile.houseCount = 0;
        });
        state.properties = state.board.filter(tile => tile.ownerSeat === 'self' && tile.group).map(tile => ({ ...tile }));
    }
    function applyBuyCandidate(state, candidate, tile) {
        if (!tile)
            return false;
        state.cash = Math.max(0, state.cash - nonNegativeWhole(candidate.price || tile.price));
        const target = state.board.find(entry => entry.index === tile.index);
        if (target)
            Object.assign(target, { ownerSeat: 'self', mortgaged: false, houseCount: 0 });
        state.properties = state.board.filter(entry => entry.ownerSeat === 'self' && entry.group).map(entry => ({ ...entry }));
        return true;
    }
    function applyBuildCandidate(state, candidate, tile) {
        if (!tile)
            return false;
        state.cash = Math.max(0, state.cash - nonNegativeWhole(candidate.cost));
        const target = state.board.find(entry => entry.index === tile.index);
        if (target)
            target.houseCount = Math.min(5, nonNegativeWhole(target.houseCount) + 1);
        return Boolean(target);
    }
    function applyMortgageCandidate(state, candidate, tile) {
        if (!tile)
            return false;
        state.cash += nonNegativeWhole(candidate.proceeds);
        const target = state.board.find(entry => entry.index === tile.index);
        if (target)
            target.mortgaged = true;
        return Boolean(target);
    }
    function applyLoanCandidate(state, candidate) {
        if (nonNegativeWhole(candidate.principal) <= 0)
            return false;
        state.cash += nonNegativeWhole(candidate.principal);
        state.bankLoan = { status: 'active', remaining: nonNegativeWhole(candidate.totalDue || candidate.principal), dueRound: candidate.dueRound || null };
        return true;
    }
    function marketOrderContext(snapshot, candidate) {
        if (!['buy', 'sell'].includes(candidate.side))
            return null;
        if (!candidate.instrumentId)
            return null;
        const quote = marketQuote(snapshot, candidate.instrumentId);
        if (quote === null)
            return null;
        const quantity = nonNegativeWhole(candidate.quantity || 1);
        const fee = Math.max(1, Math.ceil(quote * quantity * MARKET_FEE_RATE));
        return { quote, quantity, fee, instrumentId: candidate.instrumentId };
    }
    function applyMarketSell(state, context) {
        const position = state.marketPositions[context.instrumentId];
        if (!position || position.quantity < context.quantity)
            return false;
        state.cash += Math.max(0, context.quote * context.quantity - context.fee);
        position.realizedPnl = finiteNumber(position.realizedPnl) + (context.quote - finiteNumber(position.averageCost)) * context.quantity - context.fee;
        position.quantity -= context.quantity;
        if (position.quantity <= 0)
            delete state.marketPositions[context.instrumentId];
        return true;
    }
    function applyMarketBuy(state, context) {
        state.cash = Math.max(0, state.cash - context.quote * context.quantity - context.fee);
        const position = state.marketPositions[context.instrumentId] || { quantity: 0, averageCost: 0, realizedPnl: 0 };
        const existingQuantity = nonNegativeWhole(position.quantity);
        const existingCost = finiteNumber(position.averageCost) * existingQuantity;
        position.quantity += context.quantity;
        position.averageCost = (existingCost + context.quote * context.quantity + context.fee) / Math.max(1, existingQuantity + context.quantity);
        state.marketPositions[context.instrumentId] = position;
        return true;
    }
    // The server refuses every market order (sells included) while a global event
    // pauses trading, so a paused market has no legal outcome to project.
    function marketTradingPaused(snapshot) {
        return snapshot.rulesDigest?.globalEvents?.activeEffects?.tradingEnabled === false;
    }
    function applyMarketCandidate(snapshot, state, candidate) {
        if (marketTradingPaused(snapshot))
            return false;
        const context = marketOrderContext(snapshot, candidate);
        if (!context)
            return false;
        if (candidate.side === 'sell')
            return applyMarketSell(state, context);
        return applyMarketBuy(state, context);
    }
    function applyCasinoCandidate(snapshot, state, candidate) {
        const fee = nonNegativeWhole(snapshot.rulesDigest?.casino?.entryFee);
        const stake = nonNegativeWhole(candidate.stake);
        // Expected cost of one spin: 37 pockets at 1:1 (colours) or 35:1 (green)
        // return stake * 36/37 in expectation, so the house edge is stake/37. The
        // full stake is only lost on a losing spin, which the expectation nets out.
        const houseEdge = Math.ceil(stake / 37);
        state.cash = Math.max(0, state.cash - houseEdge - fee);
        state.casinoNet -= houseEdge + fee;
        return true;
    }
    function applyTradeCandidate(state, candidate) {
        state.cash = Math.max(0, state.cash - nonNegativeWhole(candidate.giveCash) + nonNegativeWhole(candidate.requestCash));
        const partnerSeat = candidate.toPlayerSeat || 'opponent-1';
        applyPropertyTransfer(state, candidate.givePropertyIndexes, 'self', partnerSeat);
        applyPropertyTransfer(state, candidate.requestPropertyIndexes, partnerSeat, 'self');
        return true;
    }
    // The leading auction bid is reserved cash: the engine will not fund a
    // short-default repayment out of it (marketExpansion.settleShortDefault
    // spends spendableCash), so the forecast must not either.
    function reservedAuctionCash(snapshot) {
        const auction = snapshot?.obligations?.auction;
        if (!auction || auction.highestBidderSeat !== 'self')
            return 0;
        return nonNegativeWhole(auction.highestBid);
    }
    function applySettleShortDefaultCandidate(snapshot, state, candidate) {
        const spendable = Math.max(0, state.cash - reservedAuctionCash(snapshot));
        const amount = Math.min(nonNegativeWhole(candidate.amount), spendable);
        if (amount <= 0)
            return false;
        return applySettleShortDefault(state, { ...candidate, amount });
    }
    function marketExpansionNeedsQuote(kind) {
        return ['open-margin', 'open-short', 'cover-short'].includes(kind);
    }
    function marketExpansionQuoteMissing(kind, quote) {
        if (!marketExpansionNeedsQuote(kind))
            return false;
        return quote === null;
    }
    function marketExpansionState(state) {
        const expansion = state.marketExpansion || (state.marketExpansion = {});
        const margin = expansion.margin || (expansion.margin = { balance: 0, maintenance: 0, collateral: 0, positions: {} });
        margin.positions ||= {};
        const shorts = expansion.shorts || (expansion.shorts = {});
        shorts.positions ||= {};
        return { margin: margin, shorts, shortPositions: shorts.positions };
    }
    function expansionOrderFee(quote, candidate) {
        // Repayment and provisional option projections may carry no spot quote.
        const quantity = nonNegativeWhole(candidate.quantity || 1);
        return Math.max(1, Math.ceil(Number(quote) * quantity * MARKET_FEE_RATE));
    }
    function marketExpansionContext(snapshot, state, candidate) {
        const quote = marketQuote(snapshot, candidate.instrumentId);
        if (marketExpansionQuoteMissing(candidate.kind, quote))
            return null;
        const positionState = marketExpansionState(state);
        return {
            quote,
            projectionQuote: quote ?? 0,
            quantity: nonNegativeWhole(candidate.quantity || 1),
            fee: expansionOrderFee(quote, candidate),
            pool: snapshot.rulesDigest?.market?.borrowableUnits,
            ...positionState,
        };
    }
    function openOptionCandidate(state, candidate, context) {
        if (!candidate.instrumentId)
            return false;
        state.cash = Math.max(0, state.cash - nonNegativeWhole(candidate.premium || 10) * context.quantity);
        return true;
    }
    const MARKET_EXPANSION_APPLIERS = {
        'open-margin': applyOpenMargin,
        'reduce-margin': applyReduceMargin,
        'open-short': applyOpenShort,
        'cover-short': applyCoverShort,
        'open-option': openOptionCandidate,
    };
    function applyMarketExpansionCandidate(snapshot, state, candidate) {
        const apply = MARKET_EXPANSION_APPLIERS[candidate.kind];
        if (!apply || marketTradingPaused(snapshot))
            return false;
        const context = marketExpansionContext(snapshot, state, candidate);
        if (!context)
            return false;
        return apply(state, candidate, context);
    }
    const CANDIDATE_APPLIERS = {
        buy: (snapshot, state, candidate, tile) => tile && applyBuyCandidate(state, candidate, tile),
        // Real purchase offers arrive as kind 'purchase' with the same shape;
        // without this alias they evaluated as free (cash untouched).
        purchase: (snapshot, state, candidate, tile) => tile && applyBuyCandidate(state, candidate, tile),
        build: (snapshot, state, candidate, tile) => tile && applyBuildCandidate(state, candidate, tile),
        mortgage: (snapshot, state, candidate, tile) => tile && applyMortgageCandidate(state, candidate, tile),
        loan: (_snapshot, state, candidate) => applyLoanCandidate(state, candidate),
        repay: (_snapshot, state, candidate) => applyRepayCandidate(state, candidate),
        sell: (_snapshot, state, candidate, tile) => applySellCandidate(state, candidate, tile),
        unmortgage: (_snapshot, state, candidate, tile) => applyUnmortgageCandidate(state, candidate, tile),
        'bank-repay': (_snapshot, state, candidate) => applyBankRepayment(state, candidate),
        'contract-propose': (_snapshot, state, candidate) => applyContractProposal(state, candidate),
        'exercise-option': (snapshot, state, candidate) => applyOptionCandidate(snapshot, state, candidate),
        market: applyMarketCandidate,
        'open-margin': applyMarketExpansionCandidate,
        'reduce-margin': applyMarketExpansionCandidate,
        'open-short': applyMarketExpansionCandidate,
        'cover-short': applyMarketExpansionCandidate,
        'open-option': applyMarketExpansionCandidate,
        // Paying forced buy-in debt is an obligation, not a trade: it stays legal while a global event pauses trading.
        'settle-short-default': (snapshot, state, candidate) => applySettleShortDefaultCandidate(snapshot, state, candidate),
        'close-position': (snapshot, state, candidate) => applyOptionCandidate(snapshot, state, candidate, true),
        'jail-fine': (snapshot, state, candidate) => applyJailCandidate(snapshot, state, candidate),
        'jail-free': (snapshot, state, candidate) => applyJailCandidate(snapshot, state, candidate),
        'end-finance-window': () => true,
        'end-turn': () => true,
        chat: () => true,
        casino: applyCasinoCandidate,
        trade: (_snapshot, state, candidate) => applyTradeCandidate(state, candidate),
        roll: () => true
    };
    function applyCandidate(snapshot, state, candidate) {
        if (['end-turn', 'end-finance-window', 'chat'].includes(candidate?.kind))
            return 'neutral';
        const handler = CANDIDATE_APPLIERS[candidate?.kind];
        if (!handler)
            return 'unsupported';
        const tile = tileFor(snapshot, candidate?.tileIndex);
        const applied = handler(snapshot, state, candidate, tile);
        return applied === false || applied == null ? 'unsupported' : 'projected';
    }
    function applyRepayCandidate(state, candidate) {
        const contract = state.contracts.find(entry => entry.id === candidate.contractId);
        if (!contract)
            return false;
        // A contract can only be repaid out of the principal it still owes: an
        // equity contract carries none, so there is nothing to repay.
        const amount = Math.min(state.cash, nonNegativeWhole(candidate.amount), nonNegativeWhole(contract.remaining));
        if (amount <= 0)
            return false;
        state.cash -= amount;
        contract.remaining = Math.max(0, nonNegativeWhole(contract.remaining) - amount);
        if (contract.remaining === 0)
            contract.status = 'paid';
        return true;
    }
    // Sell and unmortgage edit the projected board entry, never the snapshot's
    // own tile (tileFor returns that object), so the provider snapshot stays intact.
    function applySellCandidate(state, candidate, tile) {
        const target = tile && state.board.find(entry => entry.index === tile.index);
        if (!target || nonNegativeWhole(target.houseCount) <= 0)
            return false;
        state.cash += nonNegativeWhole(candidate.proceeds);
        target.houseCount -= 1;
        state.properties = state.board.filter(entry => entry.ownerSeat === 'self' && entry.group).map(entry => ({ ...entry }));
        return true;
    }
    function applyUnmortgageCandidate(state, candidate, tile) {
        const target = tile && state.board.find(entry => entry.index === tile.index);
        if (!target || !target.mortgaged)
            return false;
        state.cash = Math.max(0, state.cash - nonNegativeWhole(candidate.cost));
        target.mortgaged = false;
        return true;
    }
    function applyBankRepayment(state, candidate) {
        if (!state.bankLoan || !['active', 'due'].includes(state.bankLoan.status))
            return false;
        const amount = Math.min(state.cash, nonNegativeWhole(candidate.amount), nonNegativeWhole(state.bankLoan.remaining));
        if (amount <= 0)
            return false;
        state.cash -= amount;
        state.bankLoan.remaining -= amount;
        if (state.bankLoan.remaining === 0)
            state.bankLoan.status = 'paid';
        return true;
    }
    function applyContractProposal(state, candidate) {
        const offer = candidate.offer;
        if (!validContractProposal(offer))
            return false;
        const amount = nonNegativeWhole(offer.amount);
        state.cash = Math.max(0, state.cash - amount);
        state.contracts.push({ kind: offer.kind, status: 'pending', role: 'lender', amount, premiumRate: finiteNumber(offer.premiumRate), durationRounds: nonNegativeWhole(offer.durationRounds) });
        return true;
    }
    function validContractProposal(offer) {
        if (!offer)
            return false;
        if (!Number.isFinite(Number(offer.amount)))
            return false;
        return Number(offer.amount) > 0;
    }
    function currentOption(state, candidate) {
        return (state.marketExpansion?.options || []).find(entry => entry.id === candidate.optionId && entry.status === 'open');
    }
    function optionStillAvailable(snapshot, option) {
        if (!option)
            return false;
        if (snapshot.roundNumber != null && Number(snapshot.roundNumber) > Number(option.expiryRound))
            return false;
        return option.role !== 'writer';
    }
    function optionIntrinsicValue(option, quote) {
        if (option.side === 'call')
            return Math.max(0, quote - nonNegativeWhole(option.strike));
        return Math.max(0, nonNegativeWhole(option.strike) - quote);
    }
    function optionPayout(option, intrinsic, close) {
        const quantity = nonNegativeWhole(option.quantity);
        const gross = intrinsic * quantity;
        const closeValue = Math.floor(gross * 0.8);
        return Math.min(close ? closeValue : gross, nonNegativeWhole(option.reserveHeld));
    }
    function applyOptionCandidate(snapshot, state, candidate, close = false) {
        const option = currentOption(state, candidate);
        if (!optionStillAvailable(snapshot, option))
            return false;
        const quote = marketQuote(snapshot, option.instrumentId);
        if (quote === null)
            return false;
        const intrinsic = optionIntrinsicValue(option, quote);
        // The engine refuses an exercise with no exercise value
        // (marketExpansion.exerciseValueError), so the planner must not project
        // one as a legal action either.
        if (!close && intrinsic <= 0)
            return false;
        state.cash += optionPayout(option, intrinsic, close);
        option.reserveHeld = 0;
        option.status = close ? 'closed' : 'exercised';
        option.exercised = !close;
        return true;
    }
    function applyJailCandidate(snapshot, state, candidate) {
        if (!state.inJail)
            return false;
        const paysFine = candidate.kind === 'jail-fine';
        // The fine the engine charges is the one the rules digest carries, not a
        // hard-coded default.
        const fine = nonNegativeWhole(candidate.fine) || nonNegativeWhole(finiteNumber(snapshot?.rulesDigest?.jailFine, 50));
        if (paysFine && state.cash < fine)
            return false;
        if (!paysFine && state.jailFreeCards <= 0)
            return false;
        if (paysFine)
            state.cash -= fine;
        else
            state.jailFreeCards -= 1;
        state.inJail = false;
        state.jailTurns = 0;
        return true;
    }
    return { applyCandidate };
}
