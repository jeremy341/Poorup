// CASINO DESK: a focused, server-settled wager surface. The Activity rail
// Generated from client-ts/clientCasinoUi.ts. Do not edit directly.
// keeps only odds and the last result; this modal owns the bet form.
import { esc } from "./clientDom.js";
import { formatMoney } from "./clientMoney.js";
import { state as roomState } from "./clientState.js";
import { closeSurface, openSurface, setSurfaceReturnFocus } from "./clientSurfaces.js";
import { emitWithTimeout } from "./clientRequestController.js";
import { casinoReelHTML, casinoReelModel, startCasinoReel, stopCasinoReel } from "./clientCasinoReel.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
const state = roomState;
const emitBetWithTimeout = emitWithTimeout;
const $ = (selector) => document.querySelector(selector);
let host = { emitServer: noop, createRequestId: () => undefined, renderRightRail: noop, say: noop, renderChat: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
function noop() { }
let casinoDraft = null;
let casinoResult = null;
let deskRevision = 0;
function casino() {
    return state.economy?.casino || {};
}
function markPending(button) {
    if (!button || button.disabled)
        return false;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    const label = button.querySelector(".cta-text, .t-label");
    if (label) {
        label.dataset.previousLabel = String(label.textContent);
        label.textContent = "PROCESSING…";
    }
    return true;
}
function clearPending(button) {
    if (!button)
        return;
    button.disabled = false;
    button.removeAttribute("aria-busy");
    const label = button.querySelector(".cta-text, .t-label");
    if (label?.dataset.previousLabel) {
        label.textContent = label.dataset.previousLabel;
        delete label.dataset.previousLabel;
    }
}
function mergeEconomySnapshot(response) {
    if (!response?.economy)
        return;
    const incoming = response.economy;
    state.economy = {
        ...state.economy,
        ...incoming,
        market: { ...state.economy.market, ...(incoming.market || {}) },
        casino: { ...state.economy.casino, ...(incoming.casino || {}) },
    };
}
export function casinoResultCopy(last) {
    if (!last)
        return "";
    const color = String(last.resultColor || "").toUpperCase();
    const pocket = Number(last.pocket || 0);
    const net = Number(last.net || 0);
    return `LAST SPIN · ${color} ${pocket} · ${net >= 0 ? "+" : ""}${formatMoney(net)}`;
}
function selectedCasinoColor(container) {
    const color = container.querySelector("input[name=casino-desk-color]:checked")?.value;
    return color === "black" || color === "green" ? color : "red";
}
function captureCasinoDraft(card) {
    const stake = card.querySelector("[name=casino-desk-stake]");
    if (!stake)
        return null;
    return {
        stake: stake.value,
        color: selectedCasinoColor(card),
    };
}
// A settled spin owns the result line and stays quiet: the reel announces it.
function casinoResultView(limits) {
    if (casinoResult)
        return { text: casinoResultCopy(casinoResult), live: "off", hidden: false };
    return { text: casinoResultCopy(limits.lastResult), live: "polite", hidden: !limits.lastResult };
}
/** One view of the desk for both renderers. Every call is a new desk. */
function casinoDeskModel(limits) {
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
function casinoDeskHTML({ maxBet, stakeLabel, result, reel }) {
    return `<div class="casino-modal-body"><div class="casino-modal-head"><div><h2 class="t-section g100" id="casino-modal-title">Casino Desk</h2><p class="sr-only" id="casino-modal-description">Choose a pocket and stake your in-game cash.</p></div>${closeButtonHTML({ id: "casino-modal-close", label: "Close casino desk" })}</div><form class="casino-form" data-casino-desk-form><fieldset><legend class="t-micro ink-3">SELECT POCKET</legend><div class="casino-choice-row"><label class="casino-choice casino-choice-red"><input type="radio" name="casino-desk-color" value="red" checked><span class="t-label f11">RED</span><span class="casino-choice-odds">18/37 · 1:1</span></label><label class="casino-choice casino-choice-black"><input type="radio" name="casino-desk-color" value="black"><span class="t-label f11">BLACK</span><span class="casino-choice-odds">18/37 · 1:1</span></label><label class="casino-choice casino-choice-green"><input type="radio" name="casino-desk-color" value="green"><span class="t-label f11">GREEN 0</span><span class="casino-choice-odds">1/37 · 35:1</span></label></div></fieldset><label class="casino-stake"><span class="t-micro ink-3">${stakeLabel}</span><input class="field" name="casino-desk-stake" type="number" min="1" max="${maxBet}" step="1" value="10" inputmode="numeric"></label><button class="cta-red" type="submit"><span class="cta-text cta-text-sm">SPIN THE WHEEL</span></button></form>${reel ? casinoReelHTML(reel) : ""}<div class="economy-result" aria-live="${result.live}"${result.hidden ? " hidden" : ""}>${esc(result.text)}</div><p class="t-micro ink-3 economy-note">Stakes come from your in-game cash. Loan-backed cash cannot enter the casino.</p></div>`;
}
function restoreCasinoDraft(card, maxBet) {
    if (!casinoDraft)
        return;
    const stake = card.querySelector("[name=casino-desk-stake]");
    if (stake && casinoDraft.stake != null)
        stake.value = String(Math.min(maxBet, Math.max(1, Math.floor(Number(casinoDraft.stake) || 1))));
    const color = card.querySelector(`input[name="casino-desk-color"][value="${casinoDraft.color}"]`);
    if (color)
        color.checked = true;
}
function presentCasinoResult(card, spinId) {
    if (!casinoResult) {
        delete card.dataset.casinoSpinId;
        return;
    }
    card.dataset.casinoSpinId = spinId;
    startCasinoReel(card.querySelector("[data-casino-reel]"), casinoResult, {
        playTick: () => host.playSound?.("step"),
    });
}
function casinoReelIsCurrent(card, spinId) {
    return Boolean(spinId && card.dataset.casinoSpinId === spinId && card.querySelector("[data-casino-reel]"));
}
function mountCasinoDesk(card, model) {
    // The request status note is appended to the card itself. Rewriting the markup
    // drops it; React only replaces its own nodes, so drop it here.
    card.querySelector(":scope > .action-status")?.remove();
    if (renderClientSlot("casinoDesk", card, model))
        return;
    card.innerHTML = casinoDeskHTML(model);
}
function bindCasinoDesk(card) {
    // React binds its own close and submit handlers.
    if (hasClientRenderer("casinoDesk"))
        return;
    card.querySelector("#casino-modal-close")?.addEventListener("click", closeCasinoDesk);
    card.querySelector("[data-casino-desk-form]")?.addEventListener("submit", onCasinoSubmit);
}
function populateCasinoModal(card, spinId) {
    casinoDraft = captureCasinoDraft(card) || casinoDraft;
    const model = casinoDeskModel(casino());
    mountCasinoDesk(card, model);
    presentCasinoResult(card, spinId);
    restoreCasinoDraft(card, model.maxBet);
    bindCasinoDesk(card);
}
function renderCasinoModal() {
    const card = $("#casino-card");
    if (!card)
        return;
    const spinId = casinoResult?.spinId || casinoResult?.transactionId || "";
    if (casinoReelIsCurrent(card, spinId))
        return;
    populateCasinoModal(card, spinId);
}
function casinoBetPayload(form) {
    return {
        color: selectedCasinoColor(form),
        stake: Math.max(1, Math.floor(Number(form.querySelector("[name=casino-desk-stake]")?.value) || 0)),
        requestId: host.createRequestId("casino")
    };
}
function casinoResponse(submit, statusNode, response) {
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
function submitCasinoBet(form) {
    const submit = form?.querySelector("button[type=submit]") ?? null;
    if (!form || !markPending(submit))
        return;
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
function onCasinoSubmit(event) {
    event.preventDefault();
    submitCasinoBet(event.currentTarget);
}
export function configureCasinoUi(hooks) {
    host = { ...host, ...hooks };
}
export function openCasinoDesk(trigger = null) {
    casinoDraft = null;
    casinoResult = null;
    renderCasinoModal();
    if (trigger instanceof HTMLElement)
        setSurfaceReturnFocus(trigger);
    openSurface("#casino-modal", "#casino-modal-close");
}
export function closeCasinoDesk() {
    stopCasinoReel($("#casino-card")?.querySelector("[data-casino-reel]"));
    closeSurface("#casino-modal");
}
export function renderCasinoDeskIfOpen() {
    const modal = $("#casino-modal");
    if (!modal || modal.classList.contains("is-hidden"))
        return;
    renderCasinoModal();
}
export function bindCasinoUi() {
    $("#casino-scrim")?.addEventListener("click", closeCasinoDesk);
}
