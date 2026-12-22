// CASINO DESK: a focused, server-settled wager surface. The Activity rail
// keeps only odds and the last result; this modal owns the bet form.
import { esc } from "./clientDom.js";
import { formatMoney } from "./clientMoney.js";
import { state as roomState } from "./clientState.js";
import { closeSurface, openSurface, setSurfaceReturnFocus } from "./clientSurfaces.js";
import { emitWithTimeout } from "./clientRequestController.js";
import { casinoReelHTML, casinoReelModel, startCasinoReel, stopCasinoReel } from "./clientCasinoReel.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";

import type { CasinoColor, CasinoProjection, CasinoResult } from "./clientCasinoTypes.js";
import type { ClientEmit, EmitWithTimeout } from "./economyUiTypes.js";
import type { CasinoDeskModel } from "../client-v2/src/CasinoDesk";

interface EconomyProjection extends Readonly<Record<string, unknown>> {
  readonly market?: Readonly<Record<string, unknown>>;
  readonly casino?: CasinoProjection;
}
interface CasinoAck {
  readonly success?: boolean;
  readonly error?: string;
  readonly economy?: EconomyProjection;
  readonly result?: CasinoResult | null;
}
interface CasinoBet {
  readonly color: CasinoColor;
  readonly stake: number;
  readonly requestId?: string;
}
interface CasinoHooks {
  readonly emitServer: ClientEmit<"place-casino-bet", CasinoBet, CasinoAck>;
  readonly createRequestId: (action: "casino") => string | undefined;
  readonly renderRightRail: () => void;
  readonly say: (text: string) => void;
  readonly renderChat: () => void;
  readonly captureActionStatusNode: (trigger?: HTMLElement | null) => HTMLElement | null;
  readonly announceActionStatus: (message: string, node?: HTMLElement | null) => void;
  readonly playSound?: (name: "step") => void;
  readonly refreshEconomySnapshot?: () => void;
}
interface CasinoDraft {
  readonly stake: string;
  readonly color: CasinoColor;
}
const state = roomState as unknown as { economy: EconomyProjection };
const emitBetWithTimeout = emitWithTimeout as EmitWithTimeout;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);

let host: CasinoHooks = { emitServer: noop, createRequestId: () => undefined, renderRightRail: noop, say: noop, renderChat: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
function noop() {}
let casinoDraft: CasinoDraft | null = null;
let casinoResult: CasinoResult | null = null;
let deskRevision = 0;

function casino(): CasinoProjection {
  return state.economy?.casino || {};
}

function markPending(button: HTMLButtonElement | null) {
  if (!button || button.disabled) return false;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  const label = button.querySelector<HTMLElement>(".cta-text, .t-label");
  if (label) {
    label.dataset.previousLabel = String(label.textContent);
    label.textContent = "PROCESSING…";
  }
  return true;
}

function clearPending(button: HTMLButtonElement | null) {
  if (!button) return;
  button.disabled = false;
  button.removeAttribute("aria-busy");
  const label = button.querySelector<HTMLElement>(".cta-text, .t-label");
  if (label?.dataset.previousLabel) {
    label.textContent = label.dataset.previousLabel;
    delete label.dataset.previousLabel;
  }
}

function mergeEconomySnapshot(response?: CasinoAck) {
  if (!response?.economy) return;
  const incoming = response.economy;
  state.economy = {
    ...state.economy,
    ...incoming,
    market: { ...state.economy.market, ...(incoming.market || {}) },
    casino: { ...state.economy.casino, ...(incoming.casino || {}) },
  };
}

export function casinoResultCopy(last?: CasinoResult | null) {
  if (!last) return "";
  const color = String(last.resultColor || "").toUpperCase();
  const pocket = Number(last.pocket || 0);
  const net = Number(last.net || 0);
  return `LAST SPIN · ${color} ${pocket} · ${net >= 0 ? "+" : ""}${formatMoney(net)}`;
}

function selectedCasinoColor(container: HTMLElement): CasinoColor {
  const color = container.querySelector<HTMLInputElement>("input[name=casino-desk-color]:checked")?.value;
  return color === "black" || color === "green" ? color : "red";
}

function captureCasinoDraft(card: HTMLElement): CasinoDraft | null {
  const stake = card.querySelector<HTMLInputElement>("[name=casino-desk-stake]");
  if (!stake) return null;
  return {
    stake: stake.value,
    color: selectedCasinoColor(card),
  };
}

// A settled spin owns the result line and stays quiet: the reel announces it.
function casinoResultView(limits: CasinoProjection): CasinoDeskModel["result"] {
  if (casinoResult) return { text: casinoResultCopy(casinoResult), live: "off", hidden: false };
  return { text: casinoResultCopy(limits.lastResult), live: "polite", hidden: !limits.lastResult };
}

/** One view of the desk for both renderers. Every call is a new desk. */
function casinoDeskModel(limits: CasinoProjection): CasinoDeskModel {
  const maxBet = Number(limits.maxBet || 500);
  const entryFee = Number(limits.entryFee || 0);
  return {
    revision: ++deskRevision,
    maxBet,
    stakeLabel: `STAKE · MAX $${maxBet.toLocaleString()}${entryFee ? ` · EVENT FEE $${entryFee.toLocaleString()}` : ""}`,
    result: casinoResultView(limits),
    reel: casinoResult ? casinoReelModel(casinoResult) : null,
    onClose: closeCasinoDesk,
    onSubmit: submitCasinoBet,
  };
}

function casinoDeskHTML({ maxBet, stakeLabel, result, reel }: CasinoDeskModel) {
  return `<div class="casino-modal-body"><div class="casino-modal-head"><div><h2 class="t-section g100" id="casino-modal-title">Casino Desk</h2><p class="sr-only" id="casino-modal-description">Choose a pocket and stake your in-game cash.</p></div>${closeButtonHTML({ id: "casino-modal-close", label: "Close casino desk" })}</div><form class="casino-form" data-casino-desk-form><fieldset><legend class="t-micro ink-3">SELECT POCKET</legend><div class="casino-choice-row"><label class="casino-choice casino-choice-red"><input type="radio" name="casino-desk-color" value="red" checked><span class="t-label f11">RED</span><span class="casino-choice-odds">18/37 · 1:1</span></label><label class="casino-choice casino-choice-black"><input type="radio" name="casino-desk-color" value="black"><span class="t-label f11">BLACK</span><span class="casino-choice-odds">18/37 · 1:1</span></label><label class="casino-choice casino-choice-green"><input type="radio" name="casino-desk-color" value="green"><span class="t-label f11">GREEN 0</span><span class="casino-choice-odds">1/37 · 35:1</span></label></div></fieldset><label class="casino-stake"><span class="t-micro ink-3">${stakeLabel}</span><input class="field" name="casino-desk-stake" type="number" min="1" max="${maxBet}" step="1" value="10" inputmode="numeric"></label><button class="cta-red" type="submit"><span class="cta-text cta-text-sm">SPIN THE WHEEL</span></button></form>${reel ? casinoReelHTML(reel) : ""}<div class="economy-result" aria-live="${result.live}"${result.hidden ? " hidden" : ""}>${esc(result.text)}</div><p class="t-micro ink-3 economy-note">Stakes come from your in-game cash. Loan-backed cash cannot enter the casino.</p></div>`;
}

function restoreCasinoDraft(card: HTMLElement, maxBet: number) {
  if (!casinoDraft) return;
  const stake = card.querySelector<HTMLInputElement>("[name=casino-desk-stake]");
  if (stake && casinoDraft.stake != null) stake.value = String(Math.min(maxBet, Math.max(1, Math.floor(Number(casinoDraft.stake) || 1))));
  const color = card.querySelector<HTMLInputElement>(`input[name="casino-desk-color"][value="${casinoDraft.color}"]`);
  if (color) color.checked = true;
}

function presentCasinoResult(card: HTMLElement, spinId: string) {
  if (!casinoResult) {
    delete card.dataset.casinoSpinId;
    return;
  }
  card.dataset.casinoSpinId = spinId;
  startCasinoReel(card.querySelector<HTMLElement>("[data-casino-reel]"), casinoResult, {
    playTick: () => host.playSound?.("step"),
  });
}

function casinoReelIsCurrent(card: HTMLElement, spinId: string) {
  return Boolean(spinId && card.dataset.casinoSpinId === spinId && card.querySelector<HTMLElement>("[data-casino-reel]"));
}

function mountCasinoDesk(card: HTMLElement, model: CasinoDeskModel) {
  // The request status note is appended to the card itself. Rewriting the markup
  // drops it; React only replaces its own nodes, so drop it here.
  card.querySelector(":scope > .action-status")?.remove();
  if (renderClientSlot("casinoDesk", card, model)) return;
  card.innerHTML = casinoDeskHTML(model);
}

function bindCasinoDesk(card: HTMLElement) {
  // React binds its own close and submit handlers.
  if (hasClientRenderer("casinoDesk")) return;
  card.querySelector("#casino-modal-close")?.addEventListener("click", closeCasinoDesk);
  card.querySelector("[data-casino-desk-form]")?.addEventListener("submit", onCasinoSubmit);
}

function populateCasinoModal(card: HTMLElement, spinId: string) {
  casinoDraft = captureCasinoDraft(card) || casinoDraft;
  const model = casinoDeskModel(casino());
  mountCasinoDesk(card, model);
  presentCasinoResult(card, spinId);
  restoreCasinoDraft(card, model.maxBet);
  bindCasinoDesk(card);
}

function renderCasinoModal() {
  const card = $("#casino-card");
  if (!card) return;
  const spinId = casinoResult?.spinId || casinoResult?.transactionId || "";
  if (casinoReelIsCurrent(card, spinId)) return;
  populateCasinoModal(card, spinId);
}

function casinoBetPayload(form: HTMLFormElement): CasinoBet {
  return {
    color: selectedCasinoColor(form),
    stake: Math.max(1, Math.floor(Number(form.querySelector<HTMLInputElement>("[name=casino-desk-stake]")?.value) || 0)),
    requestId: host.createRequestId("casino")
  };
}

function casinoResponse(submit: HTMLButtonElement | null, statusNode: HTMLElement | null, response?: CasinoAck) {
  if (response?.success === false) {
    clearPending(submit);
    host.announceActionStatus(response.error || "Casino bet could not be completed.", statusNode);
    return;
  }
  mergeEconomySnapshot(response);
  casinoResult = response?.result || null;
  renderCasinoModal();
  host.renderRightRail();
}

function submitCasinoBet(form: HTMLFormElement | null) {
  const submit = form?.querySelector<HTMLButtonElement>("button[type=submit]") ?? null;
  if (!form || !markPending(submit)) return;
  const statusNode = host.captureActionStatusNode(submit);
  emitBetWithTimeout(host.emitServer, "place-casino-bet", casinoBetPayload(form), {
    onResponse: response => casinoResponse(submit, statusNode, response),
    onTimeout: () => {
      clearPending(submit);
      host.announceActionStatus("Casino response timed out. Your result will refresh when the connection returns.", statusNode);
      host.refreshEconomySnapshot?.();
    }
  });
}

function onCasinoSubmit(event: Event) {
  event.preventDefault();
  submitCasinoBet(event.currentTarget as HTMLFormElement | null);
}

export function configureCasinoUi(hooks: Partial<CasinoHooks>) {
  host = { ...host, ...hooks };
}

export function openCasinoDesk(trigger: EventTarget | null = null) {
  casinoDraft = null;
  casinoResult = null;
  renderCasinoModal();
  if (trigger instanceof HTMLElement) setSurfaceReturnFocus(trigger);
  openSurface("#casino-modal", "#casino-modal-close");
}

export function closeCasinoDesk() {
  stopCasinoReel($("#casino-card")?.querySelector<HTMLElement>("[data-casino-reel]"));
  closeSurface("#casino-modal");
}

export function renderCasinoDeskIfOpen() {
  const modal = $("#casino-modal");
  if (!modal || modal.classList.contains("is-hidden")) return;
  renderCasinoModal();
}

export function bindCasinoUi() {
  $("#casino-scrim")?.addEventListener("click", closeCasinoDesk);
}
