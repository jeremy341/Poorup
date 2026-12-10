// Preserve the renderer, transport and finance entry points while the shared
// gameplay controller consumes both original and checked room snapshots.
import { state } from "./clientState.js";
import { reconcileTradeOfferDismissal } from "../client-ts/clientTradeOfferDismissal.js";
import { TILE_COUNT, setBoardVariant } from "../public/clientBoardData.js";
import { createDiceRollSequenceTracker } from "../public/clientDiceRollEffect.js";
import { DICE_ROLL_MS, LANDING_DELAY_MS } from "./gamePresentationTiming.js";
import { createGameplayStateSync } from "../client-v2/src/gameplay/stateSync.js";

export { AUCTION_MS } from "../client-v2/src/gameplay/stateSync.js";

type Fields = Readonly<Record<string, unknown>>;
type EconomySnapshot = Fields & {
  readonly casino?: Fields | null;
  readonly market?: (Fields & { readonly personalTrades?: unknown }) | null;
};
type SyncEnvironment = Parameters<typeof createGameplayStateSync>[0];
type GamePacket = Parameters<SyncEnvironment["syncEconomy"]>[0];

function economyNumber(value: unknown): number {
  return Number(value) || 0;
}

function normalizePersonalTrade(entry: unknown) {
  if (!entry || typeof entry !== "object") return [];
  const trade = entry as Fields;
  if (!["buy", "sell"].includes(trade.side as string)) return [];
  return [{
    roundNumber: economyNumber(trade.roundNumber),
    instrumentId: String(trade.instrumentId || "").slice(0, 40),
    side: trade.side,
    quantity: Math.max(0, economyNumber(trade.quantity)),
    quote: Math.max(0, economyNumber(trade.quote)),
    fee: Math.max(0, economyNumber(trade.fee)),
  }];
}

function syncPersonalTrades(market: EconomySnapshot["market"], previous: unknown) {
  const source = Array.isArray(market?.personalTrades) ? market.personalTrades : previous;
  if (!Array.isArray(source)) return [];
  return (source as readonly unknown[]).slice(0, 128).flatMap(normalizePersonalTrade);
}

function syncEconomy(game: GamePacket): void {
  // The accepted snapshot has already crossed the transport boundary; keep
  // the existing forgiving, field-level fallback and coercion for its payload.
  const incoming = (game.economy as EconomySnapshot | null | undefined) || {};
  const market = incoming.market || {};
  const personalTrades = syncPersonalTrades(market, state.economy.market?.personalTrades);
  state.economy = {
    ...state.economy,
    ...incoming,
    casino: { ...state.economy.casino, ...(incoming.casino || {}) },
    market: { ...state.economy.market, ...market, personalTrades },
  };
}

export const {
  applyServerState, afterPieceMovement, markContractOfferAnnounced, isStartedTransition,
  serverPlayerView, syncRoom, syncLog, snoozeAuctionSurface, syncActionLockFromSnapshot,
} = createGameplayStateSync({
  document: typeof document === "undefined" ? undefined : document,
  // The synchronizer owns the lazily installed debt and the projected, indexed
  // tile/mortgage layers. Retain the application's single mutable object.
  state: state as typeof state & Pick<SyncEnvironment["state"], "pendingDebt" | "serverTiles" | "mortgaged">,
  reconcileTradeOfferDismissal,
  diceRollSequenceTracker: createDiceRollSequenceTracker(),
  diceRollMs: DICE_ROLL_MS,
  landingDelayMs: LANDING_DELAY_MS,
  tileCount: () => TILE_COUNT,
  setBoardVariant,
  resetMarketHistory: () => {
    state.economy = { ...state.economy, market: { ...state.economy?.market, personalTrades: [] } };
  },
  syncEconomy,
});
