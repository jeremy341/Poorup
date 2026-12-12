// What happens to a seat's unfinished business when it leaves or goes AFK: an unpaid debt is settled or bankrupted, and a
// pending purchase is passed or auctioned.

import type { AuctionGame, AuctionTile } from './auctionApi.js';
import type { RoomGame, RoomPlayer } from './rooms.js';

type SeatId = RoomPlayer['id'];
type Creditor = RoomPlayer | null | undefined;
type PendingPayment = { playerId: SeatId; creditorId?: SeatId | null; amountRemaining: number };
type Bankruptcy = (player: RoomPlayer, creditor: Creditor) => { success?: boolean } | null | void;
type PendingPurchasePass = { resolved: true; tile: AuctionTile | null | undefined } | { resolved: false; tile: null };
type PurchasePassResult = { resolved: boolean; auctionStarted: boolean };

// The installed GameState mixins provide these specific departure operations.
type DepartureGame = RoomGame & {
  settings: RoomGame['settings'] & { bankruptMode?: string; auction?: boolean };
  pendingPayment?: PendingPayment | null;
  pendingPurchaseOffer?: { playerId: SeatId; tileIndex: number } | null;
  auction?: AuctionGame['auction'];
  turnOrder?: SeatId[];
  handleDebtBankruptcy?: Bankruptcy;
  handleBankruptcy?: Bankruptcy;
  collectPendingPayment?(player: RoomPlayer): unknown;
  cancelSponsoredPurchase?(): unknown;
  getTile?(index: number): AuctionTile | null | undefined;
  startAuction?(tile: AuctionTile, start: SeatId): unknown;
  feedMessage?(message: string): void;
};

// AFK payment expiry follows the authoritative bankruptcy/settlement seam;
// clearing an unpaid payment would silently forgive the obligation.
function pendingCreditor(game: DepartureGame, pending: PendingPayment): Creditor {
  if (!pending.creditorId) return null;
  return game.getPlayerById?.(pending.creditorId);
}

function debtModeEnabled(game: DepartureGame): game is DepartureGame & { handleDebtBankruptcy: Bankruptcy } {
  if (game.settings?.bankruptMode !== 'debt') return false;
  return typeof game.handleDebtBankruptcy === 'function';
}

function applyPendingBankruptcy(game: DepartureGame, player: RoomPlayer, pending: PendingPayment) {
  const creditor = pendingCreditor(game, pending);
  if (debtModeEnabled(game)) {
    return game.handleDebtBankruptcy(player, creditor)?.success !== false;
  }
  if (typeof game.handleBankruptcy === 'function') {
    return game.handleBankruptcy(player, creditor)?.success !== false;
  }
  return false;
}

export function settleAfkPayment(roomGame: RoomGame | null | undefined, player: RoomPlayer | null | undefined): boolean {
  const game = roomGame as DepartureGame | null | undefined;
  if (!game) return false;
  const pending = game.pendingPayment;
  if (!pending) return false;
  if (!player || pending.playerId !== player.id) return false;
  const covers = Number(player.cash) >= Math.max(0, Number(pending.amountRemaining) || 0);
  // A debtor that can cover pays the debt and is then removed; only a debtor
  // that cannot cover goes through bankruptcy and hands over its estate.
  if (covers) return Boolean(game.collectPendingPayment?.(player));
  return applyPendingBankruptcy(game, player, pending);
}

function preparePendingPurchasePass(game: DepartureGame | null | undefined, player: RoomPlayer | null | undefined): PendingPurchasePass {
  const offer = game?.pendingPurchaseOffer;
  if (!game || !offer || offer.playerId !== player?.id) return { resolved: false, tile: null };
  const tile = game.getTile?.(offer.tileIndex);
  game.cancelSponsoredPurchase?.();
  game.pendingPurchaseOffer = null;
  return { resolved: true, tile };
}

function startAuctionForDepartingPlayer(game: DepartureGame, player: RoomPlayer, tile: AuctionTile | null | undefined) {
  if (!canAuctionPassedPurchase(game, tile)) return false;
  const startingPlayerId = nextAuctionStarter(game, player.id);
  if (!startingPlayerId) return false;
  game.startAuction?.(tile, startingPlayerId);
  const auction = game.auction;
  if (!auction?.active) return false;
  excludeDepartingAuctionSeat(auction, player, startingPlayerId);
  return true;
}

function excludeDepartingAuctionSeat(auction: NonNullable<DepartureGame['auction']>, player: RoomPlayer, startingPlayerId: SeatId) {
  auction.participants = [...new Set((auction.participants || []).filter(id => id !== player.id))];
  if (auction.startingPlayerId === player.id) auction.startingPlayerId = startingPlayerId;
}

export function passPendingPurchaseForSeatRemoval(roomGame: RoomGame, player: RoomPlayer): PurchasePassResult {
  const game = roomGame as DepartureGame;
  const pending = preparePendingPurchasePass(game, player);
  if (!pending.resolved) return { resolved: false, auctionStarted: false };
  const auctionStarted = startAuctionForDepartingPlayer(game, player, pending.tile);
  const propertyName = auctionStarted && pending.tile ? pending.tile.name : null;
  reportPassedPurchase(game, player, propertyName);
  return { resolved: true, auctionStarted };
}

function canAuctionPassedPurchase(game: DepartureGame, tile: AuctionTile | null | undefined): tile is AuctionTile {
  if (!tile) return false;
  if (tile.ownerId !== null) return false;
  return Boolean(game.settings?.auction);
}

function reportPassedPurchase(game: DepartureGame, player: RoomPlayer, propertyName: string | null = null) {
  const copy = propertyName
    ? `${player.nickname} passed on ${propertyName} before leaving.`
    : `${player.nickname} passed on the property before leaving.`;
  game.feedMessage?.(copy);
}

function isEligibleAuctionStarter(candidate: RoomPlayer | undefined, departingPlayerId: SeatId): candidate is RoomPlayer {
  if (!candidate) return false;
  if (candidate.id === departingPlayerId) return false;
  if (candidate.bankrupt) return false;
  return !candidate.disconnected;
}

function nextAuctionStarter(game: DepartureGame, departingPlayerId: SeatId) {
  const playersById = new Map((game.players || []).map(player => [player.id, player]));
  const order = Array.isArray(game.turnOrder) ? game.turnOrder : (game.players || []).map(player => player.id);
  const oldIndex = order.indexOf(departingPlayerId);
  for (let offset = 1; offset <= order.length; offset += 1) {
    const index = oldIndex < 0 ? offset - 1 : (oldIndex + offset) % order.length;
    const candidate = playersById.get(order[index]);
    if (isEligibleAuctionStarter(candidate, departingPlayerId)) return candidate.id;
  }
  return null;
}
