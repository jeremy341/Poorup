// RAIL EVENTS: click and submit dispatch tables for #right-rail-body (holdings, deals, activity, market,
// bank loans, financing, trades, casino). Handlers run in if-chain order; disabled controls fall through.
// Game-bound functions come from the entry module. Repayment controls pass an optional amount,
// and the server's full-pay default still applies.
import { state as roomState } from "./clientState.js";
import { TILES } from "./clientBoardData.js";
import { emitWithTimeout } from "./clientRequestController.js";

import type { DeedTile } from "./clientDeedTypes.js";
import type { EmitWithTimeout } from "./economyUiTypes.js";
import type { RailState } from "./clientRailTypes.js";

interface RepaymentAck {
  readonly success?: boolean;
  readonly error?: string;
}
type Reply = (response?: RepaymentAck | null) => void;
interface BankRepayment {
  requestId: string;
  amount?: number;
}
interface ContractRepayment extends BankRepayment {
  contractId: string;
}

interface RailActionHooks {
  emitServer(...args:
    | [event: "repay-bank-loan", payload: BankRepayment, ack: Reply]
    | [event: "repay-player-contract", payload: ContractRepayment, ack: Reply]
  ): void;
  renderRightRail(): void;
  createRequestId(prefix: "repay-bank-loan" | "contract-repay"): string;
  buyTile(tile: DeedTile | undefined): void;
  openTradeModal(playerId: string | undefined, trigger: HTMLButtonElement): void;
  openFinancingModal(mode: string, playerIndex: null, trigger: HTMLButtonElement): void;
  openFinancingContract(contractId: string | undefined, trigger: HTMLButtonElement): void;
  openDealDetails(kind: string, id: string, trigger: HTMLButtonElement): void;
  openWalletModal(view: string, trigger: HTMLButtonElement): void;
  openMarketDesk(trigger: HTMLButtonElement): void;
  openCasinoDesk(trigger: HTMLButtonElement): void;
  openBankLoanOffer(trigger: HTMLButtonElement): void;
  refreshEconomySnapshot(): void;
  leaveRoomForHome(): void;
  captureActionStatusNode(trigger: HTMLButtonElement | null): HTMLElement | null;
  announceActionStatus(text: string, status: HTMLElement | null): void;
}

const state = roomState as unknown as Pick<RailState, "tab" | "dealsFilter" | "activityMode">;
const emitRepayment: EmitWithTimeout = emitWithTimeout;

let host: RailActionHooks = {
  emitServer: noop,
  renderRightRail: noop,
  createRequestId: () => "",
  buyTile: noop,
  openTradeModal: noop,
  openFinancingModal: noop,
  openFinancingContract: noop,
  openDealDetails: noop,
  openWalletModal: noop,
  openMarketDesk: noop,
  openCasinoDesk: noop,
  openBankLoanOffer: noop,
  refreshEconomySnapshot: noop,
  leaveRoomForHome: noop,
  captureActionStatusNode: () => null,
  announceActionStatus: noop,
};

function noop() {}

export function configureRailEvents(hooks: Partial<RailActionHooks>) {
  host = { ...host, ...hooks };
}

function ackFailure(response: RepaymentAck, message: string, statusNode: HTMLElement | null) {
  host.announceActionStatus(response.error || message, statusNode);
}

function markPending(node: HTMLButtonElement | null) {
  if (!node || node.disabled) return false;
  node.disabled = true;
  node.setAttribute("aria-busy", "true");
  node.dataset.pending = "true";
  const label = node.querySelector<HTMLElement>(".cta-text, .t-label");
  if (label) {
    label.dataset.previousLabel = String(label.textContent);
    label.textContent = "PROCESSING…";
  }
  return true;
}

function clearPending(node: HTMLButtonElement | null) {
  if (!node) return;
  node.disabled = false;
  node.removeAttribute("aria-busy");
  delete node.dataset.pending;
  const label = node.querySelector<HTMLElement>(".cta-text, .t-label");
  if (label?.dataset.previousLabel) {
    label.textContent = label.dataset.previousLabel;
    delete label.dataset.previousLabel;
  }
}

function contractEmit(event: "repay-player-contract", payload: ContractRepayment, message: string, pendingNode: HTMLButtonElement | null = null, statusNode = host.captureActionStatusNode(pendingNode)) {
  emitRepayment<"repay-player-contract", ContractRepayment, RepaymentAck | null>(host.emitServer, event, payload, {
    onResponse: response => {
      if (response?.success === false) {
        clearPending(pendingNode);
        ackFailure(response, message, statusNode);
        return;
      }
      host.renderRightRail();
    },
    onTimeout: () => {
      clearPending(pendingNode);
      host.announceActionStatus("The deal response timed out. Your Finance rail will refresh when the connection returns.", statusNode);
      host.refreshEconomySnapshot();
    }
  });
}

function onDealView(node: HTMLButtonElement | null) {
  if (!node) return false;
  const [kind, id] = String(node.dataset.dealView || "").split(":");
  if (!kind || !id) return false;
  host.openDealDetails(kind, id, node);
  return true;
}

function onContractRepay(node: HTMLButtonElement | null) {
  const contractId = node?.dataset.playerContractRepay;
  if (!node || !contractId || !markPending(node)) return false;
  const input = node.closest(".contract-repay-controls")?.querySelector<HTMLInputElement>("[data-contract-repay-amount]");
  const amount = Math.floor(Number(input?.value) || 0);
  const payload: ContractRepayment = { contractId, requestId: host.createRequestId("contract-repay") };
  if (amount > 0) payload.amount = amount;
  contractEmit("repay-player-contract", payload, "The player loan could not be repaid.", node, host.captureActionStatusNode(node));
  return true;
}

function onBankAction(node: HTMLButtonElement | null) {
  if (!node || !markPending(node)) return false;
  const statusNode = host.captureActionStatusNode(node);
  const eventName = "repay-bank-loan";
  const payload: BankRepayment = { requestId: host.createRequestId(eventName) };
  const input = node.closest(".finance-repay-controls")?.querySelector<HTMLInputElement>("[data-bank-repay-amount]");
  const amount = Math.floor(Number(input?.value) || 0);
  if (amount > 0) payload.amount = amount;
  emitRepayment<"repay-bank-loan", BankRepayment, RepaymentAck | null>(host.emitServer, eventName, payload, {
    onResponse: response => {
      if (response?.success === false) {
        clearPending(node);
        ackFailure(response, "The bank transaction could not be completed.", statusNode);
        return;
      }
      host.refreshEconomySnapshot();
    },
    onTimeout: () => {
      clearPending(node);
      host.announceActionStatus("Bank response timed out. Your wallet will refresh when the connection returns.", statusNode);
      host.refreshEconomySnapshot();
    }
  });
  return true;
}

function onBankOfferOpen(node: HTMLButtonElement | null) {
  if (!node) return false;
  host.openBankLoanOffer(node);
  return true;
}

function financeOpenMode(node: HTMLButtonElement) {
  if (node.dataset.financeOpen) return node.dataset.financeOpen;
  return "loan";
}

function onFinanceOpen(node: HTMLButtonElement | null) {
  if (!node) return false;
  host.openFinancingModal(financeOpenMode(node), null, node);
  return true;
}

function onWalletOpen(node: HTMLButtonElement | null) {
  if (!node) return false;
  host.openWalletModal(node.dataset.walletOpen || "account", node);
  return true;
}

function onMarketDeskOpen(node: HTMLButtonElement | null) {
  if (!node) return false;
  host.openMarketDesk(node);
  return true;
}

function onCasinoDeskOpen(node: HTMLButtonElement | null) {
  if (!node) return false;
  host.openCasinoDesk(node);
  return true;
}

function onDealsFilter(node: HTMLButtonElement | null) {
  if (!node) return false;
  state.dealsFilter = node.dataset.dealsFilter || "needs-you";
  state.tab = "deals";
  host.renderRightRail();
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`#deals-filter-${state.dealsFilter}`)?.focus({ preventScroll: true }));
  return true;
}

function onActivityMode(node: HTMLButtonElement | null) {
  if (!node) return false;
  state.activityMode = node.dataset.activityMode || "indexes";
  state.tab = "activity";
  host.renderRightRail();
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`#activity-mode-${state.activityMode}`)?.focus({ preventScroll: true }));
  host.refreshEconomySnapshot();
  return true;
}

function onBuyTile(node: HTMLButtonElement | null) {
  if (!node || node.disabled) return false;
  host.buyTile(TILES[Number(node.dataset.buy)]);
  return true;
}

function onTradeOpen(node: HTMLButtonElement | null) {
  if (!node || node.disabled) return false;
  host.openTradeModal(node.dataset.trade, node);
  return true;
}

function onFinanceView(node: HTMLButtonElement | null) {
  if (!node) return false;
  host.openFinancingContract(node.dataset.financeView, node);
  return true;
}

function onSpectatorLeave(node: HTMLButtonElement | null) {
  if (!node) return false;
  host.leaveRoomForHome();
  return true;
}

const RAIL_CLICKS: readonly (readonly [selector: string, handler: (node: HTMLButtonElement | null) => boolean])[] = [
  ["[data-spectator-leave]", onSpectatorLeave],
  ["[data-wallet-open]", onWalletOpen],
  ["[data-market-desk]", onMarketDeskOpen],
  ["[data-casino-desk]", onCasinoDeskOpen],
  ["[data-deals-filter]", onDealsFilter],
  ["[data-activity-mode]", onActivityMode],
  ["[data-deal-view]", onDealView],
  ["[data-player-contract-repay]", onContractRepay],
  ["[data-bank-offer-open]", onBankOfferOpen],
  ["[data-bank-action]", onBankAction],
  ["[data-finance-open]", onFinanceOpen],
  ["[data-buy]", onBuyTile],
  ["[data-trade]", onTradeOpen],
  ["[data-finance-view]", onFinanceView],
];

export function onRailClick(event: MouseEvent) {
  if (!(event.target instanceof Element)) return;
  for (const [selector, handler] of RAIL_CLICKS) {
    const node = event.target.closest<HTMLButtonElement>(selector);
    if (handler(node)) return;
  }
}

export function onRailSubmit() {
  // Activity forms live in their focused modals. Keep this seam for the
  // existing rail binding so future Holdings forms can opt in explicitly.
}
