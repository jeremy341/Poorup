import crypto from 'node:crypto';
import { normalizeRequestId } from '../requestId.js';

type CatalogId = 'prison-key' | 'parlor-bond' | 'silver-keepsake';
type CatalogEntry = Readonly<{
  id: CatalogId;
  name: string;
  description: string;
  bankSellValue: number;
  redeemValue: number;
  actionLabel: string | null;
  maturityRounds: number;
}>;
type ItemCatalog = Readonly<Record<CatalogId, CatalogEntry>>;
type Item = { itemId: string; catalogId: CatalogId; source: string | null; bankSellValue: number; redeemValue: number; maturesRound: number | null };
type Action = 'use' | 'sell';
type Failure = { success: false; error?: string };
type ActionSuccess = { success: true; action: Action; itemId: string; cashReceived: number; saleFee: number; duplicate?: true };
type ActionResult = Failure | ActionSuccess;
type ItemOutcome = Failure | { success: true; cashReceived: number; saleFee?: number };
type ItemTransaction = { action: Action; itemId: string; result: ActionSuccess };
type ParsedItemRequest = { itemId: string; requestId: string; error?: undefined } |
  { error: 'Invalid item request.' | 'Item and request IDs are required.' };

export interface InventoryPlayer {
  items?: readonly unknown[] | null;
}
export interface InventoryGame<TPlayer extends InventoryPlayer> {
  roundNumber?: unknown;
  ensurePrisonItems?(player: TPlayer): void;
}
type ItemPlayer = {
  id: string | number;
  nickname: string;
  cash: number;
  bankrupt?: boolean;
  disconnected?: boolean;
  spectating?: boolean;
  items?: Item[] | null;
  jailFreeCards?: number;
  jailFreeOrigins?: (string | null)[] | null;
};
type ItemGame = InventoryGame<ItemPlayer> & {
  started?: boolean;
  settings?: { itemRewards?: unknown };
  itemTransactions?: Map<string, ItemTransaction>;
  pendingPayment?: { playerId: ItemPlayer['id'] } | null;
  getPlayerBySocket(socketId: string): ItemPlayer | null | undefined;
  cardRewardAmount(input: { amount: number }): number;
  useJailFree(socketId: string, itemId: string): Failure | { success: true };
  jailFreeRejection(player: ItemPlayer): Failure | null | undefined;
  ensurePrisonItems(player: ItemPlayer): void;
  consumePrisonItem(player: ItemPlayer, itemId: string): boolean;
  performItemAction(socketId: string, payload: unknown, action: Action): ActionResult;
  feedMessage(message: string): unknown;
  trySettlePendingPayment(): unknown;
  bankAccountsEnabled(): boolean;
  bankAccountOf(player: ItemPlayer): { tier: number };
};
type BankSale = (game: ItemGame, player: ItemPlayer, value: number) => { net: number; fee: number; feePct: number };

export function createItemApi(ITEM_CATALOG: ItemCatalog, bankSaleQuote: BankSale) {
  const failure = (error: string): Failure => ({ success: false, error });
  const dollars = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
  function inventory(player: ItemPlayer): Item[];
  function inventory(player: InventoryPlayer | null | undefined): readonly unknown[];
  function inventory(player: InventoryPlayer | null | undefined): readonly unknown[] {
    return Array.isArray(player?.items) ? player.items : [];
  }

  function newItem(game: ItemGame, catalogId: CatalogId, source: string | null): Item {
    const meta = ITEM_CATALOG[catalogId];
    const economic = catalogId !== 'prison-key' || Boolean(game.settings?.itemRewards);
    const reward = (amount: number) => economic ? game.cardRewardAmount({ amount }) : 0;
    return {
      itemId: crypto.randomUUID(), catalogId, source,
      bankSellValue: reward(meta.bankSellValue), redeemValue: reward(meta.redeemValue),
      maturesRound: meta.maturityRounds ? Number(game.roundNumber || 0) + meta.maturityRounds : null
    };
  }

  const isItemPayloadObject = (payload: unknown): payload is Record<string, unknown> => Boolean(payload) && typeof payload === 'object' && !Array.isArray(payload);
  const isValidItemId = (itemId: unknown): itemId is string => typeof itemId === 'string' && itemId.length > 0 && itemId.length <= 100;

  function parseItemRequest(payload: unknown): ParsedItemRequest {
    if (!isItemPayloadObject(payload)) return { error: 'Invalid item request.' };
    const requestId = normalizeRequestId(payload.requestId);
    if (!isValidItemId(payload.itemId) || !requestId) return { error: 'Item and request IDs are required.' };
    return { itemId: payload.itemId, requestId };
  }

  function replayItemTransaction(prior: ItemTransaction, action: Action, itemId: string): ActionResult {
    if (prior.action === action && prior.itemId === itemId) return { ...prior.result, duplicate: true };
    return failure('This request ID was already used for another item action.');
  }

  function resolveItemAction(game: ItemGame, socketId: string, player: ItemPlayer, item: Item, action: Action): ItemOutcome {
    if (item.catalogId === 'prison-key' && action === 'use') {
      const result = game.useJailFree(socketId, item.itemId);
      return result.success ? { success: true, cashReceived: 0 } : result;
    }
    // Only a sale to the bank pays the tier fee; redeeming a matured bond is not a sale.
    const quote = action === 'sell' ? bankSaleQuote(game, player, item.bankSellValue) : null;
    const cashReceived = quote ? quote.net : dollars(item.redeemValue);
    if (item.catalogId === 'prison-key') game.consumePrisonItem(player, item.itemId);
    else player.items = player.items!.filter(entry => entry.itemId !== item.itemId);
    return { success: true, cashReceived, saleFee: quote ? quote.fee : 0 };
  }

  function creditItemCash(game: ItemGame, player: ItemPlayer, item: Item, action: Action, { cashReceived, saleFee = 0 }: { cashReceived: number; saleFee?: number }) {
    player.cash += cashReceived;
    const fee = saleFee > 0 ? ` after a $${saleFee} bank fee` : '';
    game.feedMessage(`${player.nickname} ${action === 'sell' ? 'sold' : 'redeemed'} ${ITEM_CATALOG[item.catalogId].name} for $${cashReceived}${fee}.`);
    if (game.pendingPayment?.playerId === player.id) game.trySettlePendingPayment();
  }

  function canGrantItem(game: ItemGame, player: ItemPlayer | null | undefined, catalogId: string): catalogId is CatalogId {
    if (!Object.hasOwn(ITEM_CATALOG, catalogId) || !player || player.bankrupt) return false;
    return catalogId === 'prison-key' || Boolean(game.settings?.itemRewards);
  }

  function recordJailFreeGrant(player: ItemPlayer, source: string | null) {
    player.jailFreeCards = dollars(player.jailFreeCards) + 1;
    if (!['surprise', 'treasure'].includes(source as string)) return;
    player.jailFreeOrigins = [...(player.jailFreeOrigins || []), source].slice(-player.jailFreeCards);
  }

  function itemValue(game: { roundNumber?: unknown }, value: unknown) {
    // Valuation also reads inventories from older snapshots, whose item rows
    // have not been checked by the live player mixin.
    const item = value as { catalogId?: unknown; maturesRound?: unknown; redeemValue?: unknown; bankSellValue?: unknown } | null | undefined;
    if (!item || !Object.hasOwn(ITEM_CATALOG, item.catalogId as PropertyKey)) return 0;
    if (item.catalogId === 'parlor-bond' && Number(game?.roundNumber || 0) >= (item.maturesRound as number)) return dollars(item.redeemValue);
    return dollars(item.bankSellValue);
  }

  function inventoryValue<TPlayer extends InventoryPlayer>(game: InventoryGame<TPlayer>, player: TPlayer): number {
    game.ensurePrisonItems?.(player);
    return inventory(player).reduce<number>((total, item) => total + itemValue(game, item), 0);
  }

  const hasPlayerLeftPlay = (player: ItemPlayer) => player.bankrupt || player.disconnected || player.spectating;
  const isPlayerUnavailable = (player: ItemPlayer | null | undefined) => !player || hasPlayerLeftPlay(player);
  const isParlorBondMatured = (game: ItemGame, item: Item) => Number(game.roundNumber || 0) >= item.maturesRound!;

  function actionReason(game: ItemGame, player: ItemPlayer | null | undefined) {
    if (!game.started) return 'Game has not started.';
    if (isPlayerUnavailable(player)) return 'Player is unavailable.';
    return null;
  }

  function jailFreeUseReason(game: ItemGame, player: ItemPlayer) {
    if (hasPlayerLeftPlay(player)) return 'Player is unavailable.';
    return game.jailFreeRejection(player)?.error || null;
  }

  function useReason(game: ItemGame, player: ItemPlayer, item: Item) {
    if (item.catalogId === 'prison-key') return jailFreeUseReason(game, player);
    const blocked = actionReason(game, player);
    if (blocked) return blocked;
    if (item.catalogId !== 'parlor-bond') return 'This item can be sold to the bank.';
    return isParlorBondMatured(game, item) ? null : `Matures in round ${item.maturesRound}.`;
  }

  function sellReason(game: ItemGame, player: ItemPlayer, item: Item) {
    return actionReason(game, player) || (dollars(item.bankSellValue) > 0 ? null : 'This prison card cannot be sold under classic rules.');
  }

  function itemSummaryFor(game: ItemGame, player: ItemPlayer | null | undefined, viewerId: unknown) {
    if (!player || viewerId !== player.id) return [];
    game.ensurePrisonItems?.(player);
    return inventory(player).filter(item => Object.hasOwn(ITEM_CATALOG, item.catalogId)).map(item => {
      const meta = ITEM_CATALOG[item.catalogId];
      const reason = useReason(game, player, item);
      const saleReason = sellReason(game, player, item);
      const quote = bankSaleQuote(game, player, item.bankSellValue);
      const feeNote = quote.fee > 0 ? ` after a $${quote.fee} bank fee` : '';
      return {
        itemId: item.itemId, id: item.itemId, catalogId: item.catalogId,
        name: meta.name, description: item.catalogId === 'parlor-bond'
          ? `Redeem for $${dollars(item.redeemValue)} from round ${item.maturesRound}, or sell to the bank for $${quote.net}${feeNote}.`
          : item.catalogId === 'silver-keepsake' ? `A collectible worth $${quote.net} when sold to the bank${feeNote}.` : meta.description,
        quantity: 1,
        sellValue: dollars(item.bankSellValue), bankSellValue: dollars(item.bankSellValue),
        redeemValue: dollars(item.redeemValue), maturesRound: item.maturesRound ?? null,
        saleFeePct: quote.feePct, saleFee: quote.fee, netSaleValue: quote.net,
        canUse: reason === null, canSell: saleReason === null, canTrade: false, canExchange: false,
        actionLabel: meta.actionLabel, useReason: reason, sellReason: saleReason
      };
    });
  }

  const itemApi = {
    grantItem(this: ItemGame, player: ItemPlayer | null | undefined, catalogId: string, source: string | null = null) {
      if (!canGrantItem(this, player, catalogId)) return null;
      const owner = player!; // canGrantItem checked the seat as well as the catalog.
      if (catalogId === 'prison-key') this.ensurePrisonItems(owner);
      const item = newItem(this, catalogId, source);
      owner.items ||= [];
      owner.items.push(item);
      if (catalogId === 'prison-key') recordJailFreeGrant(owner, source);
      return item;
    },

    // Upgrade old saves/fixtures with counters into stable instances. A legacy
    // counter decrement retires the oldest keys, never mints replacement IDs.
    ensurePrisonItems(this: ItemGame, player: ItemPlayer) {
      player.items ||= [];
      const count = dollars(player.jailFreeCards);
      const keys = inventory(player).filter(item => item.catalogId === 'prison-key');
      const excess = Math.max(0, keys.length - count);
      const retired = new Set(keys.slice(0, excess).map(item => item.itemId));
      if (excess) player.items = player.items.filter(item => !retired.has(item.itemId));
      for (let n = keys.length; n < count; n += 1) {
        player.items.push(newItem(this, 'prison-key', 'legacy'));
      }
    },

    consumePrisonItem(this: ItemGame, player: ItemPlayer, itemId: string | null = null) {
      this.ensurePrisonItems(player);
      const keys = inventory(player).filter(item => item.catalogId === 'prison-key');
      const at = itemId ? keys.findIndex(item => item.itemId === itemId) : 0;
      const item = keys[at];
      if (!item) return false;
      const count = dollars(player.jailFreeCards);
      const recorded = Array.isArray(player.jailFreeOrigins) ? player.jailFreeOrigins.slice(-count) : [];
      const origins = [...Array<null>(Math.max(0, count - recorded.length)).fill(null), ...recorded];
      origins.splice(at, 1);
      player.jailFreeOrigins = origins;
      player.jailFreeCards = Math.max(0, count - 1);
      player.items = player.items!.filter(entry => entry.itemId !== item.itemId);
      return true;
    },

    summaryItems(this: ItemGame, player: ItemPlayer | null | undefined, viewerId: unknown) { return itemSummaryFor(this, player, viewerId); },
    useItem(this: ItemGame, socketId: string, payload: unknown) { return this.performItemAction(socketId, payload, 'use'); },
    sellItem(this: ItemGame, socketId: string, payload: unknown) { return this.performItemAction(socketId, payload, 'sell'); },

    performItemAction(this: ItemGame, socketId: string, payload: unknown, action: Action): ActionResult {
      const player = this.getPlayerBySocket(socketId);
      if (!player) return failure('Player not found.');
      const request = parseItemRequest(payload);
      if (request.error) return failure(request.error);
      const { itemId, requestId } = request;
      this.itemTransactions ||= new Map();
      const replayKey = JSON.stringify([player.id, requestId]);
      const prior = this.itemTransactions.get(replayKey);
      if (prior) return replayItemTransaction(prior, action, itemId);
      this.ensurePrisonItems(player);
      const item = inventory(player).find(entry => entry.itemId === itemId);
      if (!item) return failure('You do not own this item.');
      const reason = action === 'use' ? useReason(this, player, item) : sellReason(this, player, item);
      if (reason) return failure(reason);
      const outcome = resolveItemAction(this, socketId, player, item, action);
      if (!outcome.success) return outcome;
      const { cashReceived, saleFee = 0 } = outcome;
      const result: ActionSuccess = { success: true, action, itemId, cashReceived, saleFee };
      // Remember and consume before crediting: collecting debt can reenter exit code.
      this.itemTransactions.set(replayKey, { action, itemId, result });
      if (cashReceived > 0) creditItemCash(this, player, item, action, { cashReceived, saleFee });
      return result;
    },

    liquidateItems(this: ItemGame, player: ItemPlayer) {
      this.ensurePrisonItems(player);
      const proceeds = inventoryValue(this, player);
      player.items = [];
      player.jailFreeCards = 0;
      player.jailFreeOrigins = [];
      player.cash += proceeds;
      if (proceeds) this.feedMessage(`${player.nickname}'s items were settled for $${proceeds}.`);
      return proceeds;
    }
  };

  return { inventoryValue, itemApi };
}
