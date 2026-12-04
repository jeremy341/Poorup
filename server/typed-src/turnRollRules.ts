// Turn-roll gate, kept in its original evaluation order so errors and debt checks remain unchanged.
type PlayerId = string | number;
interface TurnPlayer { id?: PlayerId | null }
interface TurnGame {
  started?: boolean;
  currentPlayerId?: PlayerId | null;
  hasPendingDebt(playerId: PlayerId | null | undefined): unknown;
  pendingPurchaseOffer?: {playerId?: PlayerId | null} | null;
  pendingSponsoredPurchase?: {buyerId?: PlayerId | null} | null;
  auction?: {active?: unknown} | null;
}
export function rollTurnRejection(game: TurnGame, player: TurnPlayer | null | undefined): {success: false; error: string} | null {
  const playerId = player?.id;
  const blocker: [unknown, string][] = [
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

interface TurnDiceState {
  lastDice: number[];
  diceRollSequence: number;
  hasRolled: boolean;
  turnAllowsExtraRoll: boolean;
  extraRollPending: boolean;
  consecutiveDoubles: number;
}
export function setTurnDice(game: TurnDiceState, dice: number[]): void {
  game.lastDice = dice;
  game.diceRollSequence += 1;
  game.hasRolled = true;
  const rolledDoubles = dice[0] === dice[1];
  game.turnAllowsExtraRoll = rolledDoubles;
  game.extraRollPending = rolledDoubles;
  game.consecutiveDoubles = rolledDoubles ? game.consecutiveDoubles + 1 : 0;
}

interface TurnEndPlayer extends TurnPlayer { inJail?: boolean; jailFreeCards: number; bankrupt?: boolean; cash?: unknown }
interface TurnEndGame extends TurnGame {
  hasRolled: boolean; extraRollPending: boolean; turnAllowsExtraRoll: boolean; awaitingEndTurn: boolean;
  pendingFlowRejection(player: TurnEndPlayer): {success: false; error: string} | null;
}
export function jailFreeRejection(game: TurnEndGame, player: TurnEndPlayer | null | undefined): {success: false; error: string} | null {
  const notTurn = { success: false as const, error: 'It is not your turn.' };
  const noCard = { success: false as const, error: 'You do not have a Get Out of Prison card.' };
  if (!player) return notTurn;
  if (!game.started) return notTurn;
  if (player.id !== game.currentPlayerId) return notTurn;
  if (!player.inJail) return noCard;
  if (!(player.jailFreeCards > 0)) return noCard;
  if (game.hasRolled) return { success: false, error: 'You have already rolled this turn.' };
  return null;
}
export function endTurnRejection(game: TurnEndGame, player: TurnEndPlayer | null | undefined): {success: false; error: string} | null {
  const notActive = { success: false as const, error: 'Only the active player can end the turn.' };
  if (!player || player.id !== game.currentPlayerId) return notActive;
  if (game.extraRollPending || game.turnAllowsExtraRoll) return { success: false, error: 'You must roll again after doubles before ending your turn.' };
  if (!game.awaitingEndTurn) return { success: false, error: 'Resolve your roll before ending the turn.' };
  const flowRejection = game.pendingFlowRejection(player);
  if (flowRejection) return flowRejection;
  if (!player.bankrupt && !(Number(player.cash) > 0)) return { success: false, error: 'Raise cash or declare bankruptcy before ending the turn.' };
  return null;
}
export function pendingFlowError(game: TurnEndGame, player: TurnEndPlayer | null | undefined): string | null {
  const blockers: [unknown, string][] = [
    [Boolean(game.auction?.active), 'Finish the active auction before ending the turn.'],
    [game.pendingPurchaseOffer?.playerId === player?.id, 'Resolve the property offer before ending the turn.'],
    [game.hasPendingDebt(player?.id), 'Settle your debt before ending the turn.'],
    [Boolean(game.pendingSponsoredPurchase), 'Resolve the open sponsorship before ending the turn.']
  ];
  const blocker = blockers.find(([active]) => active);
  return blocker?.[1] || null;
}
