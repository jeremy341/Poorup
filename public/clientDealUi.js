// Generated from client-ts/clientDealUi.ts. Do not edit directly.
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
// DEAL DETAIL SURFACE: one read-only view for pending trades and player
// contracts. Editing is delegated to the existing trade/finance editors;
// it owns only role-aware actions and focus-safe presentation.
import { $, esc } from "./clientDom.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { state as legacyState } from "./clientState.js";
import { playerFinanceEnabled, isRentShare, contractLabel, rentShareDisclosure, collateralCreditSummary } from "./clientFinanceRules.js";
import { emitIntent as emitIntentJS } from "./clientRequestController.js";
import { TILES } from "./clientBoardData.js";
import { closeSurface, openSurface } from "./clientSurfaces.js";
const state = legacyState;
const emitIntent = emitIntentJS;
let host = { emitServer: noop, say: noop, renderChat: noop, renderRightRail: noop, openTradeNegotiation: noop, openFinancingNegotiation: noop, openConfirmModal: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
let activeDealKey = null;
let dealDetailsVersion = 0;
let activeDealTrigger = null;
function noop() { }
export function configureDealUi(hooks) {
    host = { ...host, ...hooks };
}
function localServerId() {
    const self = state.players.find((candidate) => candidate.clientId === state.clientId);
    return self?.serverId || null;
}
function deedNames(indexes = []) {
    return indexes.map(index => TILES[Number(index)]?.name || `DEED ${index}`).join(", ") || "NONE";
}
function dealActionButton(action, label, primary = false, disabledReason = "") {
    const disabled = disabledReason ? ` disabled aria-describedby="deal-unavailable-reason" title="${esc(disabledReason)}"` : "";
    return `<button class="${primary ? "cta-red" : "btn-dark"}" type="button" data-deal-action="${action}"${disabled}>${primary ? `<span class="cta-text cta-text-sm">${label}</span>` : `<span class="t-label f11">${label}</span>`}</button>`;
}
const TRADE_PRESENTATIONS = {
    spectator: { caption: "OFFER DETAILS", actions: [] },
    recipient: {
        caption: "NEEDS YOU",
        actions: [
            { action: "decline", label: "DECLINE" },
            { action: "negotiate", label: "NEGOTIATE", disabledAtLimit: true },
            { action: "accept", label: "ACCEPT", primary: true },
        ],
    },
    proposer: {
        caption: "AWAITING REVIEW",
        actions: [
            { action: "cancel", label: "CANCEL TRADE" },
            { action: "adjust", label: "ADJUST", primary: true },
        ],
    },
    limitedProposer: {
        caption: "AWAITING REVIEW",
        actions: [
            { action: "adjust", label: "ADJUST", disabledAtLimit: true },
            { action: "cancel", label: "CANCEL TRADE", primary: true },
        ],
    },
};
function tradeDetailView(trade) {
    const self = localServerId();
    const participant = Boolean(self && (self === trade.fromPlayerId || self === trade.toPlayerId));
    const mine = trade.toPlayerId === self;
    const sender = trade.fromPlayerName || "PLAYER";
    const receiver = trade.toPlayerName || "PLAYER";
    const limitReason = Number(trade.counterDepth || 0) >= 2 ? "This offer has reached the negotiation limit." : "";
    const role = !participant ? "spectator" : mine ? "recipient" : limitReason ? "limitedProposer" : "proposer";
    const presentation = TRADE_PRESENTATIONS[role];
    return {
        kicker: `TRADE · ${presentation.caption}`,
        title: `${sender} ⇄ ${receiver}`,
        giveCash: `$${Number(trade.giveCash || 0).toLocaleString()}`,
        giveDeeds: deedNames(trade.givePropertyIndexes),
        requestCash: `$${Number(trade.requestCash || 0).toLocaleString()}`,
        requestDeeds: deedNames(trade.requestPropertyIndexes),
        limitReason,
        actions: presentation.actions.map(({ action: key, label, primary, disabledAtLimit }) => action(key, label, primary, disabledAtLimit ? limitReason : "")),
    };
}
function tradeDetailHTML(trade) {
    const view = tradeDetailView(trade);
    const actions = view.actions.map(a => dealActionButton(a.action, a.label, a.primary, a.reason)).join("");
    return `<div class="deal-detail-body"><div class="deal-detail-head"><div class="deal-detail-title-wrap"><img class="deal-detail-mark" src="/assets/negotiation.svg" alt="" aria-hidden="true"/><div><span class="t-micro g400">${view.kicker}</span><h2 class="t-section g100" id="deal-detail-title">${esc(view.title)}</h2></div></div>${closeButtonHTML({ id: "deal-detail-close", label: "Close deal details" })}</div><div class="deal-detail-grid"><div><span class="t-micro ink-3">SENDER GIVES</span><strong class="t-label f12 g100">${view.giveCash}</strong><span class="t-micro ink-3">${esc(view.giveDeeds)}</span></div><div><span class="t-micro ink-3">RECEIVER GIVES</span><strong class="t-label f12 green">${view.requestCash}</strong><span class="t-micro ink-3">${esc(view.requestDeeds)}</span></div></div><p class="t-body ink-2 deal-detail-copy"><span id="deal-unavailable-reason">${esc(view.limitReason)}</span> Assets move only when accepted.</p><div class="deal-detail-actions">${actions}</div></div>`;
}
let tradeDetailRevision = 0;
function renderReactTradeDetail(card, deal) {
    const model = { ...tradeDetailView(deal), revision: ++tradeDetailRevision, onClose: closeDealDetails,
        onAction: (selected, button) => handleDealAction(selected, "trade", deal, button) };
    // The markup rewrite also drops any request status note left on the card.
    card.querySelector(":scope > .action-status")?.remove();
    renderClientSlot("tradeDealDetail", card, model);
}
function commonContractTerms(contract) {
    const terms = [`$${Number(contract.amount || 0).toLocaleString()} ADVANCE`];
    if (["loan", "hybrid"].includes(contract.kind || "loan")) {
        terms.push(`${Number(contract.premiumRate || 0)}% TOTAL INTEREST`);
    }
    if (!isRentShare(contract))
        terms.push(`${Number(contract.durationRounds || 0)} ROUNDS`);
    return terms;
}
function pledgedDeeds(contract) {
    if (Array.isArray(contract.collateralTileIndices))
        return contract.collateralTileIndices;
    return contract.collateralTileIndex == null ? [] : [contract.collateralTileIndex];
}
function equityTerm(contract) {
    if (isRentShare(contract)) {
        if (contract.status === "pending")
            return `${Number(contract.durationRounds || 3)} ROUNDS FROM ACCEPTANCE`;
        return contract.expiresRound == null ? "FIXED TERM" : `EXPIRES AT START OF ROUND ${Number(contract.expiresRound)}`;
    }
    return contract.expiresRound == null ? "LEGACY PERMANENT" : "LEGACY TERM-LIMITED";
}
function contractTerms(contract) {
    if (contract.kind === "equity-transfer")
        return transferTerms(contract);
    const terms = commonContractTerms(contract);
    switch (contract.kind) {
        case "loan": {
            const collateral = pledgedDeeds(contract);
            if (collateral.length)
                terms.push(`COLLATERAL · ${deedNames(collateral)}`);
            break;
        }
        case "equity":
            terms.push(`${Number(contract.equityShare || 0)}% ${isRentShare(contract) ? "RENT SHARE" : "LEGACY EQUITY"}`, equityTerm(contract));
            break;
        case "hybrid":
            terms.push(`${Number(contract.conversionShare || 0)}% CONVERSION`, TILES[Number(contract.propertyIndex)]?.name || "PROPERTY");
            break;
    }
    return terms;
}
function transferTerms(contract) {
    const property = contract.propertyIndex == null ? null : TILES[Number(contract.propertyIndex)]?.name;
    const share = Number(contract.transferSharePct ?? contract.equityShare ?? 0);
    const price = Number(contract.transferPrice ?? contract.amount ?? 0);
    const duration = contract.expiresRound == null
        ? "PERMANENT EQUITY SHARE"
        : `SHARE EXPIRES AT START OF ROUND ${Number(contract.expiresRound)}`;
    return [`${share}% PASSIVE EQUITY SHARE`, `PROPERTY · ${property || "UNKNOWN"}`, `$${price.toLocaleString()} TRANSFER PRICE`, duration];
}
const NEGOTIATION_LIMIT = "This offer has reached the negotiation limit.";
const changesContract = ["accept", "negotiate", "adjust"];
const opensEditor = ["negotiate", "adjust"];
const responderActions = ["accept", "negotiate", "decline"];
const proposerActions = ["adjust", "cancel"];
function action(action, label, primary = false, reason = "") {
    return { action, label, primary, reason };
}
function isParticipant(deal, self) {
    return Boolean(self && [deal.fromPlayerId, deal.toPlayerId].includes(self));
}
function contractDepth(contract) {
    return Math.max(0, Math.floor(Number(contract.counterDepth) || 0));
}
function contractProposer(contract) {
    return contract.lastProposerId || (contractDepth(contract) % 2 === 0 ? contract.fromPlayerId : contract.toPlayerId);
}
function viewerRole(found, self) {
    if (!isParticipant(found.deal, self))
        return null;
    const proposer = found.kind === "trade" ? found.deal.fromPlayerId : contractProposer(found.deal);
    return proposer === self ? "proposer" : "recipient";
}
function isCurrentContract(contract) {
    if (Number(contract.rulesVersion) !== 2 || contract.kind === "hybrid")
        return false;
    return contract.kind !== "equity" || isRentShare(contract);
}
function isLegacyLoan(contract) {
    return contract.kind === "loan" && Number(contract.rulesVersion) !== 2;
}
function canUpdateLegacyLoan(contract, depth) {
    return isLegacyLoan(contract) && depth < 2;
}
function contractAvailability(contract, financeOn) {
    const supported = isCurrentContract(contract);
    if (!financeOn)
        return supported ? "finance-off" : "unsupported";
    const depth = contractDepth(contract);
    if (supported)
        return depth >= 2 ? "limited" : "current";
    return canUpdateLegacyLoan(contract, depth) ? "update-terms" : "unsupported";
}
function unavailableContractNotice(contract, financeOn) {
    if (!financeOn)
        return "Player Finance is off. Decline or cancel this offer.";
    if (isLegacyLoan(contract) && contractDepth(contract) >= 2) {
        return "This earlier-rules offer has reached the negotiation limit. Decline or cancel it.";
    }
    return "This offer uses earlier rules or an unsupported type. Decline or cancel it, then create a new offer.";
}
function spectatorNotice(availability, financeOn) {
    if (!financeOn)
        return "Player Finance is off.";
    if (availability === "limited")
        return NEGOTIATION_LIMIT;
    return availability === "current" ? "" : "This offer uses earlier rules or an unsupported type.";
}
function participantNotice(contract, availability, financeOn) {
    if (availability === "limited")
        return NEGOTIATION_LIMIT;
    if (availability === "current")
        return "";
    if (availability === "update-terms")
        return "This offer uses earlier rules. Update the terms before sending a new offer.";
    return unavailableContractNotice(contract, financeOn);
}
function considerOffer(role, disabledReason = "") {
    if (role === "recipient") {
        return [action("decline", "DECLINE"), action("negotiate", "NEGOTIATE", false, disabledReason), action("accept", "ACCEPT", true)];
    }
    return disabledReason
        ? [action("adjust", "ADJUST", false, disabledReason), action("cancel", "CANCEL OFFER", true)]
        : [action("cancel", "CANCEL OFFER"), action("adjust", "ADJUST", true)];
}
function dismissOffer(role, primary) {
    return role === "recipient" ? action("decline", "DECLINE", primary) : action("cancel", "CANCEL OFFER", primary);
}
function disabledOfferActions(role, notice) {
    return role === "recipient"
        ? [action("accept", "ACCEPT", false, notice), action("negotiate", "NEGOTIATE", false, notice)]
        : [action("adjust", "ADJUST", false, notice)];
}
function offerActions(role, availability, notice) {
    if (!role)
        return [];
    switch (availability) {
        case "current": return considerOffer(role);
        case "limited": return considerOffer(role, notice);
        case "update-terms": return [dismissOffer(role, false),
            role === "recipient" ? action("negotiate", "NEGOTIATE", true) : action("adjust", "ADJUST", true)];
        case "finance-off": return [...disabledOfferActions(role, notice), dismissOffer(role, true)];
        case "unsupported": return [dismissOffer(role, true)];
    }
}
function roleCaption(role) {
    if (role === "recipient")
        return "NEEDS YOU";
    return role === "proposer" ? "AWAITING REVIEW" : "OFFER DETAILS";
}
function contractOfferContext(contract, self = localServerId()) {
    const role = viewerRole({ kind: "contract", deal: contract }, self);
    const financeOn = playerFinanceEnabled(state.settings);
    const availability = contractAvailability(contract, financeOn);
    const notice = role
        ? participantNotice(contract, availability, financeOn)
        : spectatorNotice(availability, financeOn);
    return { role, notice, actions: offerActions(role, availability, notice) };
}
const CONTRACT_RAIL_ACTIONS = [
    ["accept", "ACCEPT"], ["negotiate", "NEGOTIATE"], ["adjust", "ADJUST"],
    ["cancel", "CANCEL"], ["decline", "DECLINE"],
];
export function contractOfferRailActionCopy(contract, viewerServerId) {
    const enabled = new Set(contractOfferContext(contract, viewerServerId).actions
        .filter(action => !action.reason).map(action => action.action));
    const options = CONTRACT_RAIL_ACTIONS.filter(([key]) => enabled.has(key)).slice(0, 2).map(([, label]) => label);
    return options.length ? `VIEW DEAL · ${options.join(" OR ")}` : "VIEW DEAL";
}
export function playerContractOfferModel(contract) {
    const context = contractOfferContext(contract);
    return {
        title: (contract.fromPlayerName || "PLAYER") + " → " + (contract.toPlayerName || "PLAYER"),
        status: (contract.kind === "equity-transfer" ? "EQUITY TRANSFER" : contractLabel(contract).toUpperCase()) + " · " + roleCaption(context.role),
        terms: contractTerms(contract),
        notice: context.notice,
        disclosure: contractOfferDisclosure(contract),
        actions: context.actions,
    };
}
function contractOfferDisclosure(contract) {
    return isRentShare(contract) ? rentShareDisclosure() : collateralCreditSummary(contract);
}
export function contractDetailHTML(contract) {
    const m = playerContractOfferModel(contract);
    const actions = m.actions.map(a => dealActionButton(a.action, a.label, a.primary, a.reason)).join("");
    return `<div class="deal-detail-body"><div class="deal-detail-head"><div class="deal-detail-title-wrap"><img class="deal-detail-mark" src="/assets/negotiation.svg" alt="" aria-hidden="true"/><div><span class="t-micro g400">${esc(m.status)}</span><h2 class="t-section g100" id="deal-detail-title">${esc(m.title)}</h2></div></div>${closeButtonHTML({ id: "deal-detail-close", label: "Close deal details" })}</div><div class="deal-detail-terms">${m.terms.map(term => `<span class="deal-term t-label f11 g100">${esc(term)}</span>`).join("")}</div><p class="t-body ink-2 deal-detail-copy"><span id="deal-unavailable-reason">${esc(m.notice)}</span> ${esc(m.disclosure)} No cash moves until acceptance.</p><div class="deal-detail-actions">${actions}</div></div>`;
}
function pendingTradeFor(id) {
    const pending = state.pendingTrade;
    return pending?.id === id ? pending : state.offers.find(offer => offer.id === id);
}
function pendingContractFor(id) {
    const shown = state.playerContractOffer;
    if (shown?.id === id)
        return shown;
    const pending = state.playerContracts?.pending;
    return pending?.id === id ? pending : null;
}
function findDeal() {
    if (!activeDealKey)
        return null;
    const [kind, id] = activeDealKey.split(":");
    if (kind === "trade") {
        const deal = pendingTradeFor(id);
        return deal ? { kind, deal } : null;
    }
    const deal = pendingContractFor(id);
    return deal ? { kind: "contract", deal } : null;
}
function renderDealDetails() {
    const card = document.querySelector("#deal-detail-card");
    const found = findDeal();
    if (!card || !found?.deal)
        return false;
    if (hasClientRenderer("playerContractOffer")) {
        if (found.kind === "contract") {
            const model = { ...playerContractOfferModel(found.deal), onClose: closeDealDetails,
                onAction: (action, button) => handleDealAction(action, "contract", found.deal, button) };
            renderClientSlot("playerContractOffer", card, model);
            return true;
        }
    }
    if (found.kind === "trade" && hasClientRenderer("tradeDealDetail")) {
        renderReactTradeDetail(card, found.deal);
        return true;
    }
    card.innerHTML = found.kind === "trade" ? tradeDetailHTML(found.deal) : contractDetailHTML(found.deal);
    $("#deal-detail-close")?.addEventListener("click", closeDealDetails);
    card.querySelectorAll("[data-deal-action]").forEach(button => button.addEventListener("click", () => handleDealAction(button.dataset.dealAction, found.kind, found.deal, button)));
    return true;
}
function openDealEditor(found) {
    const trigger = activeDealTrigger;
    closeDealDetails();
    if (found.kind === "trade")
        host.openTradeNegotiation(found.deal, trigger);
    else
        host.openFinancingNegotiation(found.deal.id, trigger);
}
function dealEvent(kind, action) {
    const events = kind === "trade"
        ? { accept: "respond-trade", decline: "respond-trade", cancel: "cancel-trade" }
        : { accept: "respond-player-contract", decline: "respond-player-contract", cancel: "cancel-player-contract" };
    return events[action] || null;
}
function dealPayload(kind, action, deal) {
    if (kind === "trade")
        return action === "cancel"
            ? { tradeId: deal.id }
            : { tradeId: deal.id, accept: action === "accept" };
    return action === "cancel"
        ? { contractId: deal.id }
        : { contractId: deal.id, accept: action === "accept", requestId: `${action}-${deal.id}` };
}
function sendDealAction(kind, action, deal, statusNode) {
    const event = dealEvent(kind, action);
    if (!event)
        return;
    const payload = dealPayload(kind, action, deal);
    const submittedFrom = dealDetailsVersion;
    emitIntent(host.emitServer, `deal:${event}:${deal?.id ?? ""}`, event, payload, {
        onResponse: (response) => {
            if (response?.success === false) {
                host.announceActionStatus(response.error || "The deal could not be updated.", statusNode);
                return;
            }
            // A late reply must not dismiss a newer detail view or reset focus elsewhere.
            if (submittedFrom === dealDetailsVersion && $("#deal-detail-modal")?.classList.contains("is-hidden") === false) {
                closeDealDetails();
            }
            host.renderRightRail();
        },
        onTimeout: () => host.announceActionStatus("The deal update could not be confirmed. Try again.", statusNode),
    });
}
function matchingDeal(kind, id) {
    const found = findDeal();
    return found?.kind === kind && found.deal.id === id ? found : null;
}
function actionAllowed(role, action) {
    if (!role)
        return false;
    return (role === "proposer" ? proposerActions : responderActions).includes(action);
}
function blockedDealAction(found, action) {
    const depth = Number(found.deal.counterDepth || 0);
    const negotiation = opensEditor.includes(action);
    const limited = negotiation && depth >= 2;
    if (found.kind === "trade")
        return limited ? NEGOTIATION_LIMIT : "";
    if (!changesContract.includes(action))
        return "";
    const financeOn = playerFinanceEnabled(state.settings);
    if (!financeOn)
        return unavailableContractNotice(found.deal, financeOn);
    if (limited)
        return NEGOTIATION_LIMIT;
    if (isCurrentContract(found.deal) || (negotiation && canUpdateLegacyLoan(found.deal, depth)))
        return "";
    return unavailableContractNotice(found.deal, financeOn);
}
function actionableDeal(action, kind, selectedDeal) {
    const current = matchingDeal(kind, selectedDeal.id);
    if (!current)
        return null;
    return actionAllowed(viewerRole(current, localServerId()), action) ? current : null;
}
function confirmDismissal(kind, id, action, statusNode) {
    const cancel = action === "cancel";
    host.openConfirmModal({
        title: cancel ? "Cancel this deal?" : "Decline this deal?",
        message: cancel
            ? "The other player will see that this offer was canceled."
            : "Declining closes the current offer and cannot be undone.",
        confirmLabel: cancel ? "CANCEL DEAL" : "DECLINE DEAL",
        onConfirm: () => {
            const latest = matchingDeal(kind, id);
            if (!latest || !actionAllowed(viewerRole(latest, localServerId()), action))
                return;
            sendDealAction(kind, action, latest.deal, statusNode);
        },
    });
}
function dispatchDealAction(action, kind, current, statusNode) {
    if (opensEditor.includes(action))
        return openDealEditor(current);
    if (!dealEvent(kind, action))
        return;
    if (action === "cancel" || action === "decline") {
        return confirmDismissal(kind, current.deal.id, action, statusNode);
    }
    sendDealAction(kind, action, current.deal, statusNode);
}
function handleDealAction(action, kind, selectedDeal, control) {
    if (!action)
        return;
    const current = actionableDeal(action, kind, selectedDeal);
    if (!current)
        return;
    const statusNode = host.captureActionStatusNode(control);
    const blocked = blockedDealAction(current, action);
    if (blocked) {
        host.announceActionStatus(blocked, statusNode);
        return;
    }
    dispatchDealAction(action, kind, current, statusNode);
}
export function openDealDetails(kind, id, trigger = null) {
    dealDetailsVersion++;
    activeDealKey = `${kind}:${id}`;
    activeDealTrigger = trigger;
    if (!renderDealDetails()) {
        activeDealTrigger = null;
        return;
    }
    openSurface("#deal-detail-modal", "#deal-detail-close", { trigger });
}
export function closeDealDetails() {
    activeDealKey = null;
    activeDealTrigger = null;
    closeSurface("#deal-detail-modal");
}
function focusedDealAction(modal) {
    const focused = document.activeElement;
    return focused instanceof HTMLButtonElement
        && modal.contains(focused) && !focused.disabled && focused.dataset.dealAction ? focused : null;
}
function restoreDealActionFocus(modal, previous) {
    if (previous.isConnected || document.activeElement !== document.body)
        return;
    const buttons = modal.querySelectorAll("button[data-deal-action]:enabled");
    [...buttons].find(button => button.dataset.dealAction === previous.dataset.dealAction)?.focus({ preventScroll: true });
}
export function renderDealDetailsIfOpen() {
    const modal = $("#deal-detail-modal");
    if (!modal || modal.classList.contains("is-hidden"))
        return;
    const version = dealDetailsVersion;
    const focused = focusedDealAction(modal);
    if (!renderDealDetails())
        return closeDealDetails();
    // Fresh terms and eligibility still render. Only recover focus lost to replacement.
    if (focused && version === dealDetailsVersion && !modal.classList.contains("is-hidden")) {
        restoreDealActionFocus(modal, focused);
    }
}
export function bindDealUi() {
    $("#deal-detail-scrim")?.addEventListener("click", closeDealDetails);
}
