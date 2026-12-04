// Legacy module URL retained for both renderer modes. DOM, sound, and the
// shared socket/intent services plug into the strict TypeScript controller.
import { $ } from "./clientDom.js";
import { state } from "./clientState.js";
import { TILES } from "../public/clientBoardData.js";
import { presentPurchaseChoice } from "../client-ts/clientGameModalsUi.js";
import { closePopup } from "../client-ts/clientPopupUi.js";
import { emitIntent } from "../client-ts/clientRequestController.js";
import { playSound } from "../client-ts/clientSfx.js";
import { createGameActions } from "../client-v2/src/gameplay/turnController.js";

import type { emitServer as browserEmitServer } from "./clientSocketAdapter.js";
import type { GameActionsHost } from "../client-v2/src/gameplay/turnController.js";
import type { TurnKind } from "../client-v2/src/gameplay/turnState.js";

type ActionStatus = HTMLElement | null;
type BrowserActions = ReturnType<typeof createGameActions<ActionStatus>>;
type LocalHooks = "emitServer" | "emitPurchase" | "playRollSound" | "reopenAuction" | "showPurchase" | "dismissPurchase" | "closePopup";

interface BrowserActionHost extends Omit<GameActionsHost<ActionStatus>, LocalHooks> {
  emitServer: typeof browserEmitServer;
  serverSyncHost: { openAuctionSurface(): void };
}

let actions: BrowserActions;

export function configureGameActions(host: BrowserActionHost) {
  actions = createGameActions(state, {
    ...host,
    playRollSound: () => playSound("rattle"),
    reopenAuction() {
      if ($("#auction-modal")!.classList.contains("is-hidden")) host.serverSyncHost.openAuctionSurface();
    },
    showPurchase(tileIndex) {
      const tile = TILES[tileIndex];
      // The server only offers purchasable tiles. Keep the original display
      // object rather than normalizing the wider board-catalog price shape.
      if (tile) presentPurchaseChoice(tile as Parameters<typeof presentPurchaseChoice>[0]);
    },
    dismissPurchase: () => $("#choice-modal")?.classList.add("is-hidden"),
    closePopup,
    // Preserve the single in-flight guard and capture the same originating control.
    emitPurchase: (tileIndex, callbacks) => emitIntent(host.emitServer, `purchase-property:${tileIndex}`,
      "purchase-property", { tileIndex }, callbacks),
  });
}

export const createTurnRequest = (kind: TurnKind) => actions.createTurnRequest(kind);
export const runTurn = async (idx: number) => actions.runTurn(idx);
export const endTurn = (idx: number) => actions.endTurn(idx);
export const primaryTurnAction = () => actions.primaryTurnAction();
export const startGame = () => actions.startGame();
export const startRound = (onResult?: Parameters<BrowserActions["startRound"]>[0]) => actions.startRound(onResult);
export const buyTile = (
  tile: Parameters<BrowserActions["buyTile"]>[0],
  submittedStatusNode: ActionStatus = null,
  onSuccess: (() => void) | null = null,
) =>
  actions.buyTile(tile, submittedStatusNode, onSuccess);
