export function rollTurnRejection(game, player) {
    const playerId = player?.id;
    const blocker = [
        [!playerId, 'Player not found.'],
        [!game.started, 'Game has not started.'],
        [playerId !== game.currentPlayerId, 'It is not your turn.'],
        [game.hasPendingDebt(playerId), 'Settle your debt before rolling.'],
        [game.pendingPurchaseOffer?.playerId === playerId, 'Resolve the property offer before rolling.'],
        [game.pendingSponsoredPurchase?.buyerId === playerId, 'Resolve the sponsorship before rolling.'],
        [Boolean(game.auction?.active), 'Finish the active auction before rolling.'],
    ];
    const found = blocker.find(([blocked]) => blocked);
    return found ? { success: false, error: found[1] } : null;
}
export function setTurnDice(game, dice) {
    game.lastDice = dice;
    game.diceRollSequence += 1;
    game.hasRolled = true;
    const rolledDoubles = dice[0] === dice[1];
    game.turnAllowsExtraRoll = rolledDoubles;
    game.extraRollPending = rolledDoubles;
    game.consecutiveDoubles = rolledDoubles ? game.consecutiveDoubles + 1 : 0;
}
export function jailFreeRejection(game, player) {
    const notTurn = { success: false, error: 'It is not your turn.' };
    const noCard = { success: false, error: 'You do not have a Get Out of Prison card.' };
    if (!player)
        return notTurn;
    if (!game.started)
        return notTurn;
    if (player.id !== game.currentPlayerId)
        return notTurn;
    if (!player.inJail)
        return noCard;
    if (!(player.jailFreeCards > 0))
        return noCard;
    if (game.hasRolled)
        return { success: false, error: 'You have already rolled this turn.' };
    return null;
}
export function endTurnRejection(game, player) {
    const notActive = { success: false, error: 'Only the active player can end the turn.' };
    if (!player || player.id !== game.currentPlayerId)
        return notActive;
    if (game.extraRollPending || game.turnAllowsExtraRoll)
        return { success: false, error: 'You must roll again after doubles before ending your turn.' };
    if (!game.awaitingEndTurn)
        return { success: false, error: 'Resolve your roll before ending the turn.' };
    const flowRejection = game.pendingFlowRejection(player);
    if (flowRejection)
        return flowRejection;
    if (!player.bankrupt && !(Number(player.cash) > 0))
        return { success: false, error: 'Raise cash or declare bankruptcy before ending the turn.' };
    return null;
}
export function pendingFlowError(game, player) {
    const blockers = [
        [Boolean(game.auction?.active), 'Finish the active auction before ending the turn.'],
        [game.pendingPurchaseOffer?.playerId === player?.id, 'Resolve the property offer before ending the turn.'],
        [game.hasPendingDebt(player?.id), 'Settle your debt before ending the turn.'],
        [Boolean(game.pendingSponsoredPurchase), 'Resolve the open sponsorship before ending the turn.']
    ];
    const blocker = blockers.find(([active]) => active);
    return blocker?.[1] || null;
}
