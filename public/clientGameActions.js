// Generated from client-entry/clientGameActions.ts. Run npm run build:typed-clients.
// Legacy module URL retained for both renderer modes. DOM, sound, and the
// shared socket/intent services plug into the strict TypeScript controller.
import { $ } from "./clientDom.js";
import { state } from "./clientState.js";
import { TILES } from "./clientBoardData.js";
import { presentPurchaseChoice } from "./clientGameModalsUi.js";
import { closePopup } from "./clientPopupUi.js";
import { emitIntent } from "./clientRequestController.js";
import { playSound } from "./clientSfx.js";
import { createGameActions } from "./typed-client/gameplay/turnController.js";
let actions;
export function configureGameActions(host) {
    actions = createGameActions(state, {
        ...host,
        playRollSound: () => playSound("rattle"),
        reopenAuction() {
            if ($("#auction-modal").classList.contains("is-hidden"))
                host.serverSyncHost.openAuctionSurface();
        },
        showPurchase(tileIndex) {
            const tile = TILES[tileIndex];
            // The server only offers purchasable tiles. Keep the original display
            // object rather than normalizing the wider board-catalog price shape.
            if (tile)
                presentPurchaseChoice(tile);
        },
        dismissPurchase: () => $("#choice-modal")?.classList.add("is-hidden"),
        closePopup,
        // Preserve the single in-flight guard and capture the same originating control.
        emitPurchase: (tileIndex, callbacks) => emitIntent(host.emitServer, `purchase-property:${tileIndex}`, "purchase-property", { tileIndex }, callbacks),
    });
}
export const createTurnRequest = (kind) => actions.createTurnRequest(kind);
export const runTurn = async (idx) => actions.runTurn(idx);
export const endTurn = (idx) => actions.endTurn(idx);
export const primaryTurnAction = () => actions.primaryTurnAction();
export const startGame = () => actions.startGame();
export const startRound = (onResult) => actions.startRound(onResult);
export const buyTile = (tile, submittedStatusNode = null, onSuccess = null) => actions.buyTile(tile, submittedStatusNode, onSuccess);
