// The checked snapshot consumer extends the same live board, dice, auction,
// debt and game-over surfaces. Feature controllers keep ownership of actions.
import type { GameplayHost } from "./stateSync.js";

interface SnapshotHostPorts extends Pick<GameplayHost,
  "setConnectionStatus" | "showView" | "renderAll" | "startPieceWalk" | "openBankruptcyModal" | "showGameOver"> {
  readonly document: Pick<Document, "querySelector">;
  readonly players: () => readonly { readonly id: string }[];
  readonly nextFrame: (run: () => void) => void;
  openSurface(selector: "#auction-modal", focus: "#auction-close"): void;
  closeSurface(selector: "#auction-modal"): void;
  hideSurfaceResolved(selector: "#bankruptcy-modal"): void;
  renderAuction(): void;
  startAuctionTimer(): void;
  stopAuctionTimer(): void;
  refreshDebtDecision(): void;
  closeOfferIfWithdrawn: NonNullable<GameplayHost["syncOfferSurface"]>;
  cancelPieceWalk(id: string): void;
  placePieces(): void;
  rebuildBoard(): void;
  playSound(name: "thud"): void;
  showDiceRollTotal(total: number): void;
  announceSocialNotification(notice: { readonly title: string; readonly body: string }): void;
}

export function createTableSnapshotHost(ports: SnapshotHostPorts): GameplayHost {
  const { document, setConnectionStatus, showView, renderAll, startPieceWalk, openBankruptcyModal, showGameOver } = ports;
  return {
    setConnectionStatus, showView, renderAll, startPieceWalk, openBankruptcyModal, showGameOver,
    gameViewVisible: () => {
      const view = document.querySelector("#view-game");
      return Boolean(view && !view.classList.contains("is-hidden"));
    },
    openAuctionSurface: () => {
      ports.renderAuction();
      ports.openSurface("#auction-modal", "#auction-close");
      ports.startAuctionTimer();
    },
    closeAuctionSurface: () => {
      ports.stopAuctionTimer();
      ports.closeSurface("#auction-modal");
    },
    retireButton: () => document.querySelector<HTMLButtonElement>("#game-retire-btn"),
    bankruptcyHidden: () => Boolean(document.querySelector("#bankruptcy-modal")?.classList.contains("is-hidden")),
    hideBankruptcyModal: () => {
      // The same card also hosts voluntary retirement, which debt-free snapshots must not dismiss.
      const card = document.querySelector("#bankruptcy-card");
      if (card?.getAttribute("data-bankruptcy-mode") === "payment") ports.hideSurfaceResolved("#bankruptcy-modal");
    },
    refreshDebtDecision: ports.refreshDebtDecision,
    syncOfferSurface: ports.closeOfferIfWithdrawn,
    placePiecesSoon: () => ports.nextFrame(() => ports.placePieces()),
    rebuildBoard: ports.rebuildBoard,
    announceDiceRoll: total => {
      ports.playSound("thud");
      ports.showDiceRollTotal(total);
    },
    // Polite toast, no modal or focus move. Finance keeps the actual offer.
    noticeContractOffer: (_offer, proposerName) => ports.announceSocialNotification({
      title: "CONTRACT OFFER",
      body: `${proposerName} sent you a contract offer. Open Finance, then Needs You, to respond.`,
    }),
    cancelPieceMovement: () => ports.players().forEach(player => ports.cancelPieceWalk(player.id)),
  };
}
