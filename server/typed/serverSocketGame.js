// The in-game socket domain: dice, property, auction, trade, contract, jail, loan, economy, event-vote and bankruptcy wiring.
// Repetitive room-verb handlers (resolve room, run verb, broadcast, ack) come from GAME_VERB_HANDLERS via socketHandlerSupport's
// factory, the same table-installed pass-through as GAME_PASSTHROUGHS in rooms.js. Event names, ack key order, emit sequence and text are a contract with the client.
import * as contractLogic from '../contractLogic.js';
import { presentationRemainingMs } from '../../public/gamePresentationTiming.js';
import { playerFinanceEnabled } from './financeRules.js';
// The legacy contract module declares the responder for other callers. This
// dispatcher also needs its paired proposer, without moving contract policy.
const { contractLastProposerId, contractResponderId } = contractLogic;
const NO_PENDING_CONTRACT = { success: false, error: 'No pending contract to cancel.' };
const AUCTION_STILL_OPEN = (result, room) => Boolean(result?.success && room.game.auction?.active);
// Small builders that keep the repetitive verbs table free of copy-paste
// accessor arrows: verb arguments are picked by payload key, ack extras are
// picked (in key order) from the result.
function pickArgs(keys) {
    return (payload) => keys.map(key => payload[key]);
}
function pickAckFields(fields) {
    return result => {
        const ack = {};
        fields.forEach(field => {
            ack[field] = result?.[field];
        });
        return ack;
    };
}
// Contract negotiations keep lender and borrower IDs stable while the responder alternates after every counter. The relay routes by the same
// authority the server uses for authorization: the responder is the seat that did NOT act last, and a resolution returns to the last proposer.
// Parity on counterDepth is only a fallback for legacy contracts without lastProposerId; equity transfers pin depth at 2, so parity alone would echo offers back.
function awaitingSeatField(contract) {
    return contractResponderId(contract) === contract?.toPlayerId ? 'toPlayerId' : 'fromPlayerId';
}
function lastProposerField(contract) {
    return contractLastProposerId(contract) === contract?.toPlayerId ? 'toPlayerId' : 'fromPlayerId';
}
const NO_ARGS = () => [];
const WHOLE_PAYLOAD = (payload) => [payload];
function recordHumanAction(room, socket, result) {
    if (result?.success !== false)
        room.game.recordHumanAction?.(room.getPlayerBySocket(socket.id));
}
function publishEquityShareTransfer(runtime, room, result, runEffect) {
    runtime.emitRoomState(room);
    const transfer = result?.transfer;
    const recipient = transfer?.toPlayerId ? room.game.getPlayerById(transfer.toPlayerId) : null;
    if (!transfer)
        return transfer;
    if (!recipient?.socketId)
        return transfer;
    runEffect(runtime, room, () => runtime.io.to(recipient.socketId).emit('player-contract-offer', { contract: transfer }));
    return transfer;
}
const GAME_VERB_HANDLERS = [
    { event: 'purchase-property', verb: 'purchaseProperty', args: pickArgs(['tileIndex']), message: true },
    { event: 'upgrade-bank-account', verb: 'upgradeBankAccount', args: pickArgs(['requestId']), ackExtras: pickAckFields(['tier']) },
    { event: 'fly-to-airport', verb: 'flyToAirport', args: pickArgs(['tileIndex']), message: true, auctionRefresh: r => Boolean(r?.auctionStarted), ackExtras: pickAckFields(['fare', 'basis']) },
    { event: 'set-airport-fees', verb: 'setAirportFees', args: p => [p.tileIndex, { departure: p.departure, arrival: p.arrival }], message: true, ackExtras: pickAckFields(['departureFee', 'arrivalFee']) },
    { event: 'decline-property', verb: 'declineProperty', args: pickArgs(['tileIndex']), auctionRefresh: r => Boolean(r?.auctionStarted) },
    { event: 'auction-bid', verb: 'placeAuctionBid', args: pickArgs(['amount']), auctionRefresh: AUCTION_STILL_OPEN, message: true },
    { event: 'end-turn', verb: 'endTurn', args: NO_ARGS },
    { event: 'manage-property', verb: 'manageProperty', args: p => [{ tileIndex: p.tileIndex, action: p.action, requestId: p.requestId }], message: true },
    { event: 'propose-trade', verb: 'proposeTrade', args: WHOLE_PAYLOAD, relay: { event: 'trade-offer', field: 'trade', recipient: 'toPlayerId' }, ackExtras: pickAckFields(['trade']) },
    { event: 'counter-trade', verb: 'counterTrade', args: WHOLE_PAYLOAD, relay: { event: 'trade-offer', field: 'trade', recipient: 'toPlayerId' }, ackExtras: pickAckFields(['trade', 'countered']) },
    { event: 'adjust-trade', verb: 'adjustTrade', args: WHOLE_PAYLOAD, relay: { event: 'trade-offer', field: 'trade', recipient: 'toPlayerId' }, ackExtras: pickAckFields(['trade', 'adjusted']) },
    { event: 'cancel-trade', verb: 'cancelTrade', args: WHOLE_PAYLOAD, ackExtras: pickAckFields(['canceled']) },
    { event: 'respond-trade', verb: 'respondToTrade', args: WHOLE_PAYLOAD, ackExtras: pickAckFields(['accepted']) },
    { event: 'propose-player-contract', verb: 'proposePlayerContract', args: WHOLE_PAYLOAD, relay: { event: 'player-contract-offer', field: 'contract', recipient: 'toPlayerId' }, ackExtras: pickAckFields(['contract']) },
    { event: 'counter-player-contract', verb: 'counterPlayerContract', args: WHOLE_PAYLOAD, relay: { event: 'player-contract-offer', field: 'contract', recipient: awaitingSeatField }, ackExtras: pickAckFields(['contract', 'countered']) },
    { event: 'adjust-player-contract', verb: 'adjustPlayerContract', args: WHOLE_PAYLOAD, relay: { event: 'player-contract-offer', field: 'contract', recipient: awaitingSeatField }, ackExtras: pickAckFields(['contract', 'adjusted']) },
    { event: 'respond-player-contract', verb: 'respondPlayerContract', args: p => [p.accept === true, p.requestId, p.contractId], relay: { event: 'player-contract-update', field: 'contract', recipient: lastProposerField }, ackExtras: pickAckFields(['contract', 'accepted']) },
    { event: 'repay-player-contract', verb: 'repayPlayerContract', args: WHOLE_PAYLOAD, ackExtras: pickAckFields(['contract']) },
    { event: 'pay-jail-fine', verb: 'payJailFine', args: NO_ARGS, message: true },
    { event: 'use-jail-free', verb: 'useJailFree', args: NO_ARGS, message: true },
    { event: 'use-item', verb: 'useItem', args: p => [{ itemId: p.itemId, requestId: p.requestId }], message: true, ackExtras: pickAckFields(['action', 'itemId', 'cashReceived']) },
    { event: 'sell-item', verb: 'sellItem', args: p => [{ itemId: p.itemId, requestId: p.requestId }], message: true, ackExtras: pickAckFields(['action', 'itemId', 'cashReceived']) },
    { event: 'take-bank-loan', verb: 'takeBankLoan', args: pickArgs(['requestId']), message: true, ackExtras: pickAckFields(['loan']) },
    { event: 'repay-bank-loan', verb: 'repayBankLoan', args: WHOLE_PAYLOAD, ackExtras: pickAckFields(['loan']) },
    { event: 'market-order', verb: 'tradeMarket', args: pickArgs(['instrumentId', 'side', 'quantity', 'requestId']), ackExtras: pickAckFields(['order', 'economy']) },
    { event: 'open-margin', verb: 'openMargin', args: pickArgs(['instrumentId', 'quantity', 'requestId']), ackExtras: pickAckFields(['economy']) },
    { event: 'reduce-margin', verb: 'reduceMargin', args: pickArgs(['amount', 'requestId']), ackExtras: pickAckFields(['economy']) },
    { event: 'open-short', verb: 'openShort', args: pickArgs(['instrumentId', 'quantity', 'requestId']), ackExtras: pickAckFields(['economy']) },
    { event: 'cover-short', verb: 'coverShort', args: pickArgs(['instrumentId', 'quantity', 'requestId']), ackExtras: pickAckFields(['economy']) },
    { event: 'settle-short-default', verb: 'settleShortDefault', args: pickArgs(['amount', 'requestId']), ackExtras: pickAckFields(['paid', 'remaining', 'economy']) },
    { event: 'open-option', verb: 'openOption', args: WHOLE_PAYLOAD, ackExtras: pickAckFields(['option', 'economy']) },
    { event: 'exercise-option', verb: 'exerciseOption', args: pickArgs(['optionId', 'requestId']), ackExtras: pickAckFields(['optionId', 'payout', 'economy']) },
    { event: 'close-position', verb: 'closePosition', args: pickArgs(['optionId', 'requestId']), ackExtras: pickAckFields(['optionId', 'payout', 'economy']) },
    { event: 'vote-global-event', verb: 'voteGlobalEvent', args: p => [p.choiceId, {
                eventId: p.eventId ?? null,
                voteRound: p.voteRound ?? null,
                voteNonce: p.voteNonce ?? null,
                requestId: p.requestId ?? null
            }] },
    { event: 'declare-bankruptcy', verb: 'declareBankruptcy', args: NO_ARGS, auctionRefresh: AUCTION_STILL_OPEN }
];
const BASE_GAME_EVENTS = new Set([
    'purchase-property', 'decline-property', 'auction-bid', 'end-turn',
    'manage-property', 'propose-trade', 'counter-trade', 'cancel-trade', 'respond-trade',
    'pay-jail-fine', 'use-jail-free', 'declare-bankruptcy'
]);
const DIRECT_GAME_SOCKET_EVENTS = [
    'roll-dice', 'cancel-player-contract', 'get-bank-loan-offer', 'get-economy-snapshot',
    'place-casino-bet', 'request-sponsored-purchase', 'contribute-sponsored-purchase',
    'withdraw-sponsored-purchase', 'accept-sponsored-purchase', 'decline-sponsored-purchase',
    'player-presence', 'room-votekick-start', 'room-votekick-cast', 'propose-equity-share-transfer'
];
const GAME_ACTION_VARIANTS = Object.freeze({
    'manage-property': Object.freeze([
        Object.freeze({ action: 'build-house', candidateKind: 'build' }),
        Object.freeze({ action: 'sell-house', candidateKind: 'sell' }),
        Object.freeze({ action: 'mortgage', candidateKind: 'mortgage' }),
        Object.freeze({ action: 'unmortgage', candidateKind: 'unmortgage' })
    ])
});
export const GAME_ACTION_CATALOG = Object.freeze([
    ...GAME_VERB_HANDLERS.map(definition => Object.freeze({
        event: definition.event,
        verb: definition.verb,
        registration: 'registered-game-verb',
        surface: BASE_GAME_EVENTS.has(definition.event) ? 'base' : 'extended',
        ...(GAME_ACTION_VARIANTS[definition.event] ? { variants: GAME_ACTION_VARIANTS[definition.event] } : {})
    })),
    ...DIRECT_GAME_SOCKET_EVENTS.map(event => Object.freeze({
        event,
        verb: null,
        registration: 'direct-socket',
        surface: 'dynamic'
    }))
]);
export function registerGameSocketHandlers(on, socket, runtime, { emitResultMessage, makeRoomVerbHandler, reply, roomVerbAck, runRoomEffect, }) {
    GAME_VERB_HANDLERS.forEach(definition => {
        on(definition.event, makeRoomVerbHandler(socket, runtime, definition));
    });
    on('roll-dice', handleRollDice);
    on('cancel-player-contract', handleCancelPlayerContract);
    on('get-bank-loan-offer', handleBankLoanOffer);
    on('get-economy-snapshot', handleEconomySnapshot);
    on('place-casino-bet', handlePlaceCasinoBet);
    on('player-presence', (payload, callback) => reply(callback, runtime.setPlayerPresence(socket, payload || {})));
    on('room-votekick-start', (payload, callback) => reply(callback, runtime.startRoomVoteKick(socket, payload || {})));
    on('room-votekick-cast', (payload, callback) => reply(callback, runtime.castRoomVoteKick(socket, payload || {})));
    on('propose-equity-share-transfer', handleEquityShareTransfer);
    on('request-sponsored-purchase', (payload, callback) => handleSponsorship('request', payload || {}, callback));
    on('contribute-sponsored-purchase', (payload, callback) => handleSponsorship('contribute', payload || {}, callback));
    on('withdraw-sponsored-purchase', (payload, callback) => handleSponsorship('withdraw', payload || {}, callback));
    on('accept-sponsored-purchase', (payload, callback) => handleSponsorship('accept', payload || {}, callback));
    on('decline-sponsored-purchase', (payload, callback) => handleSponsorship('decline', payload || {}, callback));
    function handleRollDice(_payload, callback) {
        const room = runtime.getRoomForSocket(socket, callback);
        if (!room)
            return;
        if (presentationRemainingMs(room.game, runtime.now?.() ?? Date.now()) > 0) {
            return reply(callback, { success: false, error: 'Wait until the current movement finishes.' });
        }
        const result = room.rollDice(socket.id);
        recordHumanAction(room, socket, result);
        announceRollAuction(runtime, room, result);
        runtime.emitRoomState(room);
        runRoomEffect(runtime, room, () => announceRollOutcomes(emitResultMessage, runtime, socket, room, result));
        reply(callback, roomVerbAck(result));
    }
    function handleCancelPlayerContract(payload, callback) {
        const room = runtime.getRoomForSocket(socket, callback);
        if (!room)
            return;
        const cached = runtime.cachedContractCancel(room, socket, payload);
        if (cached)
            return reply(callback, cached);
        const rejected = contractCancelRejection(room, payload);
        if (rejected)
            return reply(callback, rejected);
        const result = finalizeContractCancel(room, payload);
        recordHumanAction(room, socket, result);
        reply(callback, result);
    }
    function handleEquityShareTransfer(payload = {}, callback) {
        const room = runtime.getRoomForSocket(socket, callback);
        if (!room)
            return;
        const player = room.getPlayerBySocket(socket.id);
        if (!player)
            return reply(callback, { success: false, error: 'Player not found.' });
        const result = room.game.proposeEquityShareTransfer(socket.id, {
            ...payload,
            fromPlayerId: player.id,
        });
        if (result?.success !== false)
            room.game.recordHumanAction?.(player);
        const transfer = publishEquityShareTransfer(runtime, room, result, runRoomEffect);
        reply(callback, { success: result?.success ?? false, error: result?.error, contract: transfer });
    }
    function contractCancelRejection(room, payload = {}) {
        const contract = room.game.pendingPlayerContract;
        if (!contract)
            return NO_PENDING_CONTRACT;
        const player = room.getPlayerBySocket(socket.id);
        if (!player)
            return NO_PENDING_CONTRACT;
        // The author of the latest offer may withdraw it. fromPlayerId is the
        // stable lender, so after a borrower's counter it is not the author.
        if (contractLastProposerId(contract) !== player.id)
            return NO_PENDING_CONTRACT;
        if (payload.contractId && payload.contractId !== contract.id) {
            return { success: false, error: 'That contract offer is no longer current.' };
        }
        return null;
    }
    function finalizeContractCancel(room, payload) {
        const player = room.getPlayerBySocket(socket.id);
        const cancelled = room.game.pendingPlayerContract;
        const counterpartyId = cancelled ? contractResponderId(cancelled) : null;
        room.game.pendingPlayerContract = null;
        room.game.feedMessage(player.nickname + ' canceled the player contract.');
        const result = { success: true };
        runtime.cacheContractCancel(room, socket, payload, result, cancelled?.id);
        // The counterparty holds a stale modal otherwise; push the state update.
        const target = counterpartyId ? room.game.getPlayerById(counterpartyId) : null;
        if (target?.socketId)
            runRoomEffect(runtime, room, () => runtime.io.to(target.socketId).emit('player-contract-update', { contract: null, canceled: true }));
        runtime.emitRoomState(room);
        return result;
    }
    function handleBankLoanOffer(_payload, callback) {
        const room = runtime.getRoomForSocket(socket, callback);
        if (!room)
            return;
        const offer = room.getBankLoanOffer(socket.id);
        reply(callback, { success: offer?.available ?? false, error: offer?.reason, offer });
    }
    function handleEconomySnapshot(_payload, callback) {
        const room = runtime.getRoomForSocket(socket, callback);
        if (!room)
            return;
        const player = room.getPlayerBySocket(socket.id);
        reply(callback, economySnapshotAck(room, player));
    }
    function economySnapshotAck(room, player) {
        if (!player)
            return { success: false, error: 'Player not found.', economy: null };
        return { success: true, error: undefined, economy: room.game.economySnapshot(player.id) };
    }
    function handlePlaceCasinoBet(payload = {}, callback) {
        const room = runtime.getRoomForSocket(socket, callback);
        if (!room)
            return;
        const result = room.placeCasinoBet(socket.id, payload.color, payload.stake, payload.requestId);
        recordHumanAction(room, socket, result);
        runtime.emitRoomState(room);
        reply(callback, roomVerbAck(result, pickAckFields(['result', 'economy'])));
    }
    function handleSponsorship(action, payload, callback) {
        const room = runtime.getRoomForSocket(socket, callback);
        if (!room)
            return;
        if (['accept', 'decline'].includes(action) && presentationRemainingMs(room.game, runtime.now?.() ?? Date.now()) > 0) {
            return reply(callback, { success: false, error: 'Wait until the current movement finishes.' });
        }
        const methods = {
            request: () => room.game.requestPurchaseSponsorship(socket.id, payload),
            contribute: () => room.game.contributeToSponsoredPurchase(socket.id, payload),
            withdraw: () => room.game.withdrawSponsoredPurchase(socket.id, payload),
            accept: () => room.game.acceptSponsoredPurchase(socket.id, payload),
            decline: () => room.game.declineSponsoredPurchase(socket.id, payload)
        };
        const result = methods[action]?.() || { success: false, error: 'Unknown sponsorship action.' };
        recordHumanAction(room, socket, result);
        runtime.emitRoomState(room);
        runRoomEffect(runtime, room, () => runtime.io.in(room.roomCode).emit('sponsorship-update', { sponsorship: room.game.summarySponsoredPurchase() }));
        reply(callback, result);
    }
}
function announceRollOutcomes(emitResultMessage, runtime, socket, room, result) {
    emitRollPurchaseOffer(socket, room, result);
    emitResultMessage(runtime.io, room, result);
    emitRollCardReveal(socket, result);
}
function emitRollPurchaseOffer(socket, room, result) {
    if (!result?.purchaseOffer)
        return;
    const player = room.game.getPlayerBySocket(socket.id);
    socket.emit('purchase-offer', {
        ...result.purchaseOffer,
        canAfford: Boolean(player && player.cash >= result.purchaseOffer.price),
        canSeekSponsorship: playerFinanceEnabled(room.game)
    });
}
function announceRollAuction(runtime, room, result) {
    if (!result?.auctionStarted)
        return;
    runtime.scheduleAuctionFinish(room);
}
function emitRollCardReveal(socket, result) {
    if (!result?.cardReveal)
        return;
    socket.emit('card-reveal', result.cardReveal);
}
