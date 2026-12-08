// MARKET DESK: shared-sector quotes, per-player positions, and orders.
// Generated from client-ts/clientMarketUi.ts. Do not edit directly.
// The rail stays a compact glance surface; this owns selection, history,
// preview, and advanced positions.
import { $, esc } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { formatMoney } from "./clientMoney.js";
import { state as legacyState } from "./clientState.js";
import { closeSurface, openSurface, setSurfaceReturnFocus } from "./clientSurfaces.js";
import { emitWithTimeout as emitWithTimeoutJS } from "./clientRequestController.js";
import { mountChart, disposeChart } from "./clientChartMount.js";
import { MARKET_LABELS } from "./clientMarketCatalog.js";
import { closeButtonHTML } from "./clientCloseButton.js";
export { MARKET_LABELS };
const state = legacyState;
const emitWithTimeout = emitWithTimeoutJS;
let host = { emitServer: noop, createRequestId: () => undefined, renderRightRail: noop, say: noop, renderChat: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
function noop() { }
let deskDraft = null;
let selectedIndex = "brazil";
let selectedHistoryRange = "all";
let selectedMarketView = "overview";
let chartContainer = null;
let marketModalObserver = null;
let marketSession = 0;
let pendingBasicOrder = null;
function market() {
    return state.economy?.market || {};
}
function quantityFromRaw(raw, badInput = false) {
    const quantity = Number(raw);
    return raw !== "" && raw != null && Number.isInteger(quantity) && quantity >= 1 && quantity <= 1000 && !badInput ? quantity : null;
}
function marketQuantity(card) {
    const field = card.querySelector("#market-desk-quantity");
    return quantityFromRaw(field?.value, field?.validity?.badInput);
}
function recordedQuote(raw) {
    if (raw == null || (typeof raw === "string" && raw.trim() === ""))
        return null;
    const quote = Number(raw);
    return Number.isFinite(quote) ? quote : null;
}
function chartPoint(point, id) {
    if (point?.round == null)
        return [];
    const round = Number(point.round);
    const value = recordedQuote(point.quotes?.[id]);
    return Number.isFinite(round) && value != null ? [{ round, value, eventId: point.eventId || null }] : [];
}
export function selectedMarketPoints(marketState, id = selectedIndex, limit = null) {
    const history = Array.isArray(marketState.quoteHistory) ? marketState.quoteHistory : [];
    const points = history.flatMap(point => chartPoint(point, id));
    const count = Number(limit);
    return Number.isInteger(count) && count > 0 ? points.slice(-count) : points;
}
function selectedHistoryLimit() {
    const count = Number(selectedHistoryRange);
    return Number.isInteger(count) && count > 0 ? count : null;
}
function nonnegativeWhole(value) {
    return value != null && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
}
function quoteMovement(quote, previousQuote) {
    if (quote == null || previousQuote == null)
        return { change: null, percentChange: null };
    const change = quote - previousQuote;
    const percentChange = previousQuote > 0 ? Math.round((change / previousQuote) * 1000) / 10 : null;
    return { change, percentChange };
}
export function marketQuoteSummary(marketState, id) {
    const points = selectedMarketPoints(marketState, id);
    const quote = nonnegativeWhole(recordedQuote(marketState.quotes?.[id]));
    const latestPoint = points.at(-1);
    const round = nonnegativeWhole(Number(marketState.round)) ?? (latestPoint?.round || 0);
    const previousPoint = points.filter(point => point.round < round).at(-1);
    const previousQuote = previousPoint?.value ?? null;
    return {
        quote,
        round,
        ...quoteMovement(quote, previousQuote),
        previousQuote,
        previousRound: previousPoint?.round ?? null,
        eventId: latestPoint?.round === round ? latestPoint.eventId : null,
    };
}
export function marketPreview(marketState, id, quantity, side) {
    const quote = Math.max(0, Math.floor(Number(marketState.quotes?.[id]) || 0));
    const gross = quote * Number(quantity);
    const fee = Math.max(1, Math.ceil(gross * 0.02));
    return { quote, gross, fee, net: side === "sell" ? gross - fee : gross + fee };
}
export function marketPositionSummary(marketState, id) {
    const position = marketState.positions?.[id] || {};
    const quantity = Math.max(0, Math.floor(Number(position.quantity) || 0));
    const averageCostPerUnit = Math.max(0, Number(position.averageCost) || 0);
    const quote = Math.max(0, Number(marketState.quotes?.[id]) || 0);
    return {
        quantity,
        averageCostPerUnit,
        unrealizedPnl: (quote - averageCostPerUnit) * quantity,
        realizedPnl: Number(position.realizedPnl) || 0,
    };
}
export function personalMarketMarkers(marketState, id) {
    const ledger = Array.isArray(marketState.personalTrades) ? marketState.personalTrades : [];
    return ledger.filter((entry) => entry?.instrumentId === id && ["buy", "sell"].includes(entry.side));
}
function markPending(button) {
    if (!button || button.disabled)
        return false;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    const label = button.querySelector(".cta-text, .t-label");
    if (label) {
        label.dataset.previousLabel = label.textContent;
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
function marketComplexityRank(value) {
    const complexity = String(value || "basic").toLowerCase();
    const ranks = { basic: 0, margin: 1, shorting: 2, derivatives: 3 };
    return ranks[complexity] || 0;
}
// The public and React tickets project the same server-provided capabilities.
function advancedMarketProjection(marketState, id) {
    const rank = marketComplexityRank(marketState.complexity);
    if (!Number.isInteger(rank) || rank < 1)
        return null;
    const policyEnabled = marketState.pricingPolicy?.serverOwned === true;
    const actions = [{ action: "open-margin", label: "MARGIN" }];
    if (rank >= 2)
        actions.push({ action: "open-short", label: "SHORT" });
    if (Number(marketState.shorts?.positions?.[id]?.quantity) > 0)
        actions.push({ action: "cover-short", label: "COVER" });
    if (policyEnabled) {
        const options = (marketState.options || []).filter(entry => entry.instrumentId === id && entry.status === "open");
        options.forEach((option, index) => {
            const optionId = String(option.id || "");
            const suffix = index ? ` ${optionId}` : "";
            actions.push({ action: "exercise-option", label: `EXERCISE${suffix}`, optionId });
            actions.push({ action: "close-position", label: `CLOSE${suffix}`, optionId });
        });
        if (rank >= 3)
            actions.push({ action: "open-option", label: "OPTION" });
    }
    return { index: id, actions, optionFields: rank >= 3 && policyEnabled, optionsUnavailable: rank >= 3 && !policyEnabled };
}
function marketMovementLabel(summary, { showRound = true } = {}) {
    if (summary.change == null || summary.percentChange == null || summary.previousQuote == null || summary.previousRound == null)
        return "NO PRIOR ROUND";
    const direction = summary.change > 0 ? "UP" : summary.change < 0 ? "DOWN" : "UNCHANGED";
    const amount = summary.change > 0 ? `+${formatMoney(summary.change)}` : formatMoney(summary.change);
    const percent = summary.percentChange > 0 ? `+${summary.percentChange.toFixed(1)}%` : `${summary.percentChange.toFixed(1)}%`;
    const movement = `${direction} ${amount} (${percent})`;
    return showRound ? `${movement} VS ROUND ${summary.previousRound}` : movement;
}
function marketChartSummary(points, label) {
    const first = points[0];
    if (!first)
        return `No recorded shared quote history is available yet for ${label}.`;
    const last = points.at(-1) ?? first;
    const low = points.reduce((best, point) => point.value < best.value ? point : best, first);
    const high = points.reduce((best, point) => point.value > best.value ? point : best, first);
    return `${label} shared quote history: ${points.length} data points from round ${first.round} at $${first.value} to round ${last.round} at $${last.value}. Low $${low.value} in round ${low.round}; high $${high.value} in round ${high.round}.`;
}
function marketViewButtonHTML(view, label) {
    const selected = selectedMarketView === view;
    return `<button class="market-view-button${selected ? " is-active" : ""}" type="button" id="market-view-${view}" data-market-view-select="${view}" aria-pressed="${selected}"><span class="t-label f11">${label}</span></button>`;
}
function setMarketView(card, view) {
    selectedMarketView = view === "trade" ? "trade" : "overview";
    card.dataset.marketView = selectedMarketView;
    card.querySelectorAll("[data-market-view-select]").forEach(button => {
        const selected = button.dataset.marketViewSelect === selectedMarketView;
        button.setAttribute("aria-pressed", String(selected));
        button.classList.toggle("is-active", selected);
    });
    // Both work areas remain visible; the compact controls move keyboard focus.
    card.querySelector(selectedMarketView === "trade" ? "#market-desk-quantity" : "[data-market-quote-chart]")?.focus({ preventScroll: true });
}
function captureDeskDraft(card) {
    const quantity = card.querySelector("#market-desk-quantity");
    if (!quantity)
        return null;
    return {
        quantity: quantity.value,
        margin: card.querySelector("#market-desk-margin")?.value,
        strike: card.querySelector("#market-desk-strike")?.value,
        premium: card.querySelector("#market-desk-premium")?.value,
        expiry: card.querySelector("#market-desk-expiry")?.value,
        side: card.querySelector('[data-market-order-side][aria-pressed="true"]')?.dataset.marketOrderSide,
        optionSide: card.querySelector("#market-desk-option-side")?.value,
        role: card.querySelector("#market-desk-role")?.value,
    };
}
function marketToolsHTML() {
    return '<div class="market-desk-tools"><label><span class="t-micro ink-3">REDUCE MARGIN</span><input class="field" id="market-desk-margin" type="number" min="1" value="50" inputmode="numeric"></label><button class="btn-dark" type="button" data-market-advanced="reduce-margin"><span class="t-label f11">REDUCE</span></button></div>';
}
function marketOptionFieldsHTML(isDerivatives) {
    if (!isDerivatives)
        return "";
    return '<div class="market-desk-option-fields"><label><span class="t-micro ink-3">STRIKE</span><input class="field" id="market-desk-strike" type="number" min="10" value="100" inputmode="numeric"></label><label><span class="t-micro ink-3">PREMIUM</span><input class="field" id="market-desk-premium" type="number" min="1" value="10" inputmode="numeric"></label><label><span class="t-micro ink-3">EXPIRY ROUNDS</span><input class="field" id="market-desk-expiry" type="number" min="1" max="20" value="3" inputmode="numeric"></label><label><span class="t-micro ink-3">OPTION SIDE</span><select class="field" id="market-desk-option-side"><option value="call">CALL</option><option value="put">PUT</option></select></label><label><span class="t-micro ink-3">POSITION</span><select class="field" id="market-desk-role"><option value="writer">WRITE · COLLATERALIZED</option><option value="buyer">BUY · PREMIUM</option></select></label></div>';
}
function marketSectorListHTML(marketState) {
    return `<nav class="market-sector-list" aria-label="Market sectors">${Object.entries(MARKET_LABELS).map(([id, label]) => {
        const quote = marketQuoteSummary(marketState, id).quote;
        return `<button class="market-sector-button${id === selectedIndex ? " is-selected" : ""}" type="button" data-market-sector="${esc(id)}" aria-pressed="${id === selectedIndex}"><span>${esc(label)}</span><span class="market-sector-price">${quote == null ? "-" : `$${quote.toLocaleString()}`}</span></button>`;
    }).join("")}</nav>`;
}
function advancedSettingsContent(model) {
    const buttons = model.actions.map(({ action, label, optionId }) => {
        const attr = optionId ? ` data-market-option-id="${esc(optionId)}"` : "";
        return `<button class="btn-dark" type="button" data-market-advanced="${action}" data-market-id="${esc(model.index)}"${attr}><span class="t-label f11">${esc(label)}</span></button>`;
    });
    if (model.optionsUnavailable)
        buttons.push(`<span class="market-derivatives-unavailable" role="status">Options aren't available on this table yet.</span>`);
    return `<summary>ADVANCED · MARGIN / SHORT / DERIVATIVES</summary>${marketToolsHTML()}${marketOptionFieldsHTML(model.optionFields)}<div class="market-desk-actions">${buttons.join("") || '<span class="t-micro ink-3">No advanced actions available for this index.</span>'}</div>`;
}
function marketDeskHTML(marketState, reactSlots = false) {
    const complexity = String(marketState.complexity || "basic").toUpperCase();
    const legacyAdvanced = !reactSlots && advancedMarketProjection(marketState, selectedIndex);
    const position = marketPositionSummary(marketState, selectedIndex);
    const quantity = deskDraft?.quantity ?? "1";
    const preview = marketPreview(marketState, selectedIndex, quantity, deskDraft?.side || "buy");
    const quoteSummary = marketQuoteSummary(marketState, selectedIndex);
    const currentQuote = quoteSummary.quote == null ? "PRICE UNAVAILABLE" : formatMoney(quoteSummary.quote);
    const movement = marketMovementLabel(quoteSummary);
    const historyLimit = selectedHistoryLimit();
    const points = selectedMarketPoints(marketState, selectedIndex, historyLimit);
    const chartRounds = new Set(points.map(point => point.round));
    const markers = personalMarketMarkers(marketState, selectedIndex).filter(entry => chartRounds.has(Number(entry.roundNumber)));
    const historyRangeCaption = historyLimit ? `LAST ${historyLimit} ROUNDS` : "ALL AVAILABLE ROUNDS";
    const advancedTools = legacyAdvanced ? `<details class="market-advanced-settings">${advancedSettingsContent(legacyAdvanced)}</details>` : "";
    const accessibleChartSummary = esc(marketChartSummary(points, MARKET_LABELS[selectedIndex]));
    const ledgerCopy = markers.map(entry => `<li>Round ${Number(entry.roundNumber) || "?"}: ${String(entry.side).toUpperCase()} ${Number(entry.quantity) || 0} at $${Number(entry.quote) || 0}</li>`).join("");
    const signedPnl = marketPositionCopy(position);
    const cashCopy = marketCashCopy();
    const selectedEvent = quoteSummary.eventId ? `GLOBAL EVENT · ${esc(quoteSummary.eventId)}` : "NO ACTIVE EVENT MARKER";
    return `<div class="market-desk-body">
    <div class="market-desk-head"><div><h2 class="t-section g100" id="market-modal-title">Market Desk</h2><p class="t-body ink-2" id="market-modal-description">Shared sector prices and server-settled orders.</p></div>${closeButtonHTML({ id: "market-modal-close", label: "Close market desk" })}</div>
    <div class="market-desk-summary"><div class="market-desk-meta"><span class="t-micro ink-3">MODE</span><strong class="t-label f12 g300">${complexity}</strong><span class="market-round-chip t-micro ink-3">ROUND ${Math.max(0, Number(marketState.round) || 0)}</span><span class="market-fee-chip t-micro ink-3">FEE 2% · MINIMUM $1</span></div></div>
    <div class="market-workspace-toolbar"><label class="market-workspace-index"><span class="t-micro ink-3">SELECT INDEX</span><select class="field" id="market-workspace-index">${Object.entries(MARKET_LABELS).map(([id, label]) => `<option value="${id}"${id === selectedIndex ? " selected" : ""}>${esc(label)}</option>`).join("")}</select></label><div class="market-view-tabs" role="group" aria-label="Market Desk view">${marketViewButtonHTML("overview", "OVERVIEW")}${marketViewButtonHTML("trade", "TRADE")}</div></div>
    <div class="market-desk-layout">
      <section class="market-desk-center" aria-label="Selected index and price history">
        ${reactSlots ? "" : `${marketSectorListHTML(marketState)}
        <section class="market-selected-quote" aria-live="polite" aria-atomic="true"><div><h3 class="t-section g100" id="market-selected-index-name">${MARKET_LABELS[selectedIndex]}</h3><span class="t-micro ink-3">SHARED GAME QUOTE · ROUND ${quoteSummary.round} · ${selectedEvent}</span></div><div class="market-current-price"><span class="t-micro ink-3">CURRENT PRICE</span><strong class="market-current-price-value">${currentQuote}</strong><span class="t-label f11 g300" data-market-movement>${movement}</span></div></section>
        <div class="market-position-strip" aria-label="Your position in ${MARKET_LABELS[selectedIndex]}"><div><span class="t-micro ink-3">HELD</span><strong>${position.quantity} UNITS</strong></div><div><span class="t-micro ink-3">AVERAGE COST PER UNIT</span><strong>$${position.averageCostPerUnit.toLocaleString()}</strong></div><div><span class="t-micro ink-3">UNREALIZED P&amp;L</span><strong>${signedPnl}</strong></div><div><span class="t-micro ink-3">REALIZED P&amp;L</span><strong>$${position.realizedPnl.toLocaleString()}</strong></div></div>
        <section class="market-history" aria-labelledby="market-history-title"><div class="market-history-head"><h3 id="market-history-title" class="t-label f11 g100">${MARKET_LABELS[selectedIndex]} · SHARED PRICE HISTORY</h3><label class="market-history-range"><span class="t-micro ink-3">CHART RANGE</span><select class="field" id="market-desk-history-range"><option value="all"${selectedHistoryRange === "all" ? " selected" : ""}>ALL AVAILABLE</option><option value="8"${selectedHistoryRange === "8" ? " selected" : ""}>LAST 8 ROUNDS</option><option value="16"${selectedHistoryRange === "16" ? " selected" : ""}>LAST 16 ROUNDS</option><option value="32"${selectedHistoryRange === "32" ? " selected" : ""}>LAST 32 ROUNDS</option></select></label></div><div class="market-history-range-note t-micro ink-3">${historyRangeCaption} · ${points.length} DATA POINTS</div><p class="market-chart-summary sr-only" id="market-chart-summary">${accessibleChartSummary}</p><div class="market-quote-chart" data-market-quote-chart role="img" aria-label="${MARKET_LABELS[selectedIndex]} shared quote history" aria-describedby="market-chart-summary"></div>${points.length ? "" : '<p class="market-history-empty" role="status">No quote history is available yet. The current shared quote is shown above.</p>'}</section>`}
      </section>
      <aside class="market-trade-ticket" aria-labelledby="market-trade-ticket-title">
        ${reactSlots ? "" : `<div class="market-ticket-head"><h3 class="t-label f11 g100" id="market-trade-ticket-title">TRADE TICKET</h3><span class="t-micro g300">SERVER SETTLED</span></div>
        <p class="market-ticket-instrument t-micro ink-2">${MARKET_LABELS[selectedIndex]} · ${currentQuote} PER UNIT</p>
        <div class="market-order-fields"><fieldset class="market-order-side"><legend class="t-micro ink-3">ACTION</legend><div role="group" aria-label="Order action"><button class="market-order-side-button${(deskDraft?.side || "buy") === "buy" ? " is-active" : ""}" type="button" data-market-order-side="buy" aria-pressed="${(deskDraft?.side || "buy") === "buy"}">BUY</button><button class="market-order-side-button${deskDraft?.side === "sell" ? " is-active" : ""}" type="button" data-market-order-side="sell" aria-pressed="${deskDraft?.side === "sell"}">SELL</button></div></fieldset><label><span class="t-micro ink-3">UNITS</span><input class="field" id="market-desk-quantity" type="number" min="1" max="1000" value="${esc(String(quantity))}" inputmode="numeric" aria-describedby="market-quantity-error" aria-invalid="false"></label></div><p id="market-quantity-error" class="t-micro ink-3" role="status" aria-live="polite"></p>
        <div class="market-order-breakdown" data-market-preview aria-live="polite"><span data-market-quote>QUOTE $${preview.quote.toLocaleString()} / UNIT</span><span data-market-gross>GROSS $${preview.gross.toLocaleString()}</span><span data-market-fee>FEE $${preview.fee.toLocaleString()}</span><span class="market-breakdown-cash" data-market-cash>${cashCopy}</span><strong data-market-total>${deskDraft?.side === "sell" ? "NET PROCEEDS" : "TOTAL DUE"} $${preview.net.toLocaleString()}</strong></div>
        ${advancedTools}<p class="t-micro ink-3 economy-note">Existing obligations can block an order before any cash moves.</p>
        <button class="cta-red market-order-submit" type="button" id="market-order-submit" data-market-basic-order data-market-id="${selectedIndex}" data-market-side="${deskDraft?.side || "buy"}"${quoteSummary.quote == null ? " disabled" : ""}><span class="t-label f11">${(deskDraft?.side || "buy").toUpperCase()} ${MARKET_LABELS[selectedIndex]}</span></button>`}
      </aside>
    </div>
    <details class="market-personal-ledger-disclosure"><summary class="t-micro g300">YOUR TRADES IN THIS RANGE</summary><div class="t-micro ink-3 market-personal-ledger">${ledgerCopy.length ? `<ul>${ledgerCopy}</ul>` : "No personal trades to mark on this chart yet."}</div></details>
  </div>`;
}
function isReactMarket(card) {
    return card.dataset.marketRenderer === "react";
}
function usesReactMarket() {
    return hasClientRenderer("marketQuote") && hasClientRenderer("marketTicket");
}
function marketPositionCopy(position) {
    if (position.unrealizedPnl > 0)
        return `+${formatMoney(position.unrealizedPnl)}`;
    return position.unrealizedPnl < 0 ? formatMoney(position.unrealizedPnl) : "$0";
}
function marketCashCopy() {
    const value = Number(state.players[0]?.cash);
    return Number.isFinite(value) ? `${formatMoney(Math.max(0, Math.floor(value)))} CASH ON HAND` : "CASH STATUS UNAVAILABLE";
}
function marketQuoteProjection(marketState) {
    const selected = marketQuoteSummary(marketState, selectedIndex);
    const position = marketPositionSummary(marketState, selectedIndex);
    const limit = selectedHistoryLimit();
    const points = selectedMarketPoints(marketState, selectedIndex, limit);
    const label = MARKET_LABELS[selectedIndex];
    return {
        index: selectedIndex,
        label,
        sectors: Object.entries(MARKET_LABELS).map(([id, name]) => {
            const quote = marketQuoteSummary(marketState, id).quote;
            return { id, name, price: quote == null ? "-" : `$${quote.toLocaleString()}` };
        }),
        pending: pendingBasicOrder?.session === marketSession,
        round: selected.round,
        event: selected.eventId ? `GLOBAL EVENT · ${selected.eventId}` : "NO ACTIVE EVENT MARKER",
        currentPrice: selected.quote == null ? "PRICE UNAVAILABLE" : formatMoney(selected.quote),
        movement: marketMovementLabel(selected),
        quantity: position.quantity,
        averageCost: `$${position.averageCostPerUnit.toLocaleString()}`,
        unrealized: marketPositionCopy(position),
        realized: `$${position.realizedPnl.toLocaleString()}`,
        range: selectedHistoryRange,
        rangeLabel: limit ? `LAST ${limit} ROUNDS` : "ALL AVAILABLE ROUNDS",
        pointCount: points.length,
        summary: marketChartSummary(points, label),
        onSector: id => selectMarketSector(id, `market-sector-${id}`),
        onHistoryRange: selectMarketHistoryRange,
    };
}
function marketOrderProjection({ raw, quantity, side }) {
    const marketState = market();
    const currentQuote = marketQuoteSummary(marketState, selectedIndex).quote;
    const label = MARKET_LABELS[selectedIndex];
    const pending = pendingBasicOrder?.session === marketSession;
    const preview = quantity == null || currentQuote == null ? null : marketPreview(marketState, selectedIndex, quantity, side);
    return {
        index: selectedIndex, label, side, quantity: raw,
        currentPrice: currentQuote == null ? "PRICE UNAVAILABLE" : formatMoney(currentQuote),
        quantityError: quantity == null ? "Enter a whole number between 1 and 1,000 units." : "",
        pending,
        restricted: pending || quantity == null || currentQuote == null,
        advanced: advancedMarketProjection(marketState, selectedIndex),
        quote: currentQuote == null ? "QUOTE UNAVAILABLE" : `QUOTE ${formatMoney(currentQuote)} / UNIT`,
        gross: `GROSS ${preview ? formatMoney(preview.gross) : "-"}`,
        fee: `FEE ${preview ? formatMoney(preview.fee) : "-"}`,
        cash: marketCashCopy(),
        total: `${side === "sell" ? "NET PROCEEDS" : "TOTAL DUE"} ${preview ? formatMoney(preview.net) : "-"}`,
        submit: pending ? "PROCESSING…" : `${side.toUpperCase()} ${label}`,
    };
}
function renderReactMarketTicket(card, view) {
    const model = {
        ...view,
        onQuantity: () => updateMarketPreview(card),
        onSide: side => selectMarketOrderSide(card, side),
        onOrder: button => onMarketBasicOrder(button, card),
        onAdvanced: button => onMarketAdvanced(button, card),
    };
    renderClientSlot("marketTicket", card.querySelector(".market-trade-ticket"), model);
}
function mountReactMarket(card, marketState) {
    renderClientSlot("marketQuote", card.querySelector(".market-desk-center"), marketQuoteProjection(marketState));
    const raw = deskDraft?.quantity ?? "1";
    renderReactMarketTicket(card, marketOrderProjection({ raw, quantity: quantityFromRaw(raw), side: deskDraft?.side || "buy" }));
}
function releaseReactMarket(card) {
    if (!isReactMarket(card))
        return;
    renderClientSlot("marketQuote", card.querySelector(".market-desk-center"), null);
    renderClientSlot("marketTicket", card.querySelector(".market-trade-ticket"), null);
}
function restoreDeskDraft(card) {
    if (!deskDraft)
        return;
    const values = {
        "#market-desk-quantity": deskDraft.quantity,
        "#market-desk-margin": deskDraft.margin,
        "#market-desk-strike": deskDraft.strike,
        "#market-desk-premium": deskDraft.premium,
        "#market-desk-expiry": deskDraft.expiry,
        "#market-desk-option-side": deskDraft.optionSide,
        "#market-desk-role": deskDraft.role,
    };
    Object.entries(values).forEach(([selector, value]) => {
        const field = card.querySelector(selector);
        if (value != null && field)
            field.value = value;
    });
}
function selectMarketSector(id, focusId) {
    if (!id || !Object.hasOwn(MARKET_LABELS, id))
        return;
    selectedIndex = id;
    renderMarketDesk({ focusId });
}
function selectMarketOrderSide(card, side) {
    deskDraft = { ...(captureDeskDraft(card) || {}), side };
    updateMarketPreview(card);
}
function selectMarketHistoryRange(range) {
    selectedHistoryRange = range;
    renderMarketDesk({ focusId: "market-desk-history-range" });
}
function bindLegacyMarketOrders(card) {
    card.querySelectorAll("[data-market-sector]").forEach((button, index, buttons) => {
        button.addEventListener("click", () => selectMarketSector(button.dataset.marketSector, `market-sector-${button.dataset.marketSector}`));
        button.id = `market-sector-${button.dataset.marketSector}`;
        button.addEventListener("keydown", event => {
            if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
                return;
            event.preventDefault();
            const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
            buttons[next]?.click();
        });
    });
    card.querySelectorAll("[data-market-order-side]").forEach(button => button.addEventListener("click", () => selectMarketOrderSide(card, button.dataset.marketOrderSide)));
    card.querySelector("#market-desk-history-range")?.addEventListener("change", event => selectMarketHistoryRange(event.currentTarget.value));
    card.querySelector("#market-desk-quantity")?.addEventListener("input", () => updateMarketPreview(card));
    card.querySelector("#market-desk-quantity")?.addEventListener("change", () => updateMarketPreview(card));
    card.querySelector("[data-market-basic-order]")?.addEventListener("click", event => onMarketBasicOrder(event.currentTarget, card));
}
function bindMarketDesk(card) {
    card.querySelector("#market-modal-close")?.addEventListener("click", closeMarketDesk);
    card.querySelector("#market-workspace-index")?.addEventListener("change", event => selectMarketSector(event.currentTarget.value, "market-workspace-index"));
    card.querySelectorAll("[data-market-view-select]").forEach(button => button.addEventListener("click", () => setMarketView(card, button.dataset.marketViewSelect)));
    if (!isReactMarket(card)) {
        bindLegacyMarketOrders(card);
        card.querySelectorAll("[data-market-advanced]").forEach(button => button.addEventListener("click", () => onMarketAdvanced(button, card)));
    }
}
function updateMarketPreview(card) {
    const capturedDraft = captureDeskDraft(card) || {};
    const side = deskDraft?.side || capturedDraft.side || "buy";
    deskDraft = { ...capturedDraft, side };
    const quantity = marketQuantity(card);
    const view = marketOrderProjection({ raw: capturedDraft.quantity ?? "1", quantity, side });
    card.querySelectorAll("#market-workspace-index, [data-market-sector]").forEach(control => { control.disabled = view.pending; });
    if (isReactMarket(card)) {
        renderReactMarketTicket(card, view);
        return;
    }
    card.querySelectorAll("#market-desk-quantity, [data-market-order-side]").forEach(control => { control.disabled = view.pending; });
    const input = card.querySelector("#market-desk-quantity");
    input?.setAttribute("aria-invalid", String(quantity == null));
    const error = card.querySelector("#market-quantity-error");
    if (error)
        error.textContent = view.quantityError;
    const quote = card.querySelector("[data-market-quote]");
    const gross = card.querySelector("[data-market-gross]");
    const fee = card.querySelector("[data-market-fee]");
    const total = card.querySelector("[data-market-total]");
    if (quote)
        quote.textContent = view.quote;
    if (gross)
        gross.textContent = view.gross;
    if (fee)
        fee.textContent = view.fee;
    if (total)
        total.textContent = view.total;
    card.querySelectorAll("[data-market-order-side]").forEach(button => {
        const selected = button.dataset.marketOrderSide === side;
        button.setAttribute("aria-pressed", String(selected));
        button.classList.toggle("is-active", selected);
    });
    const button = card.querySelector("[data-market-basic-order]");
    if (button) {
        button.disabled = view.restricted;
        if (view.pending)
            button.setAttribute("aria-busy", "true");
        else
            button.removeAttribute("aria-busy");
        button.dataset.marketSide = side;
        const label = button.querySelector(".t-label");
        if (label)
            label.textContent = view.submit;
    }
}
export function marketChartMarkers(points, marketState, id = selectedIndex) {
    const indexByRound = new Map(points.map((point, index) => [point.round, index]));
    const events = points.flatMap((point, index) => (point.eventId ? [{ index, kind: "event", label: `EVENT · ${point.eventId}` }] : []));
    const orders = personalMarketMarkers(marketState, id).flatMap(entry => {
        const index = indexByRound.get(Number(entry.roundNumber));
        if (index === undefined)
            return [];
        const side = String(entry.side).toLowerCase() === "sell" ? "sell" : "buy";
        return [{ index, kind: side, label: `YOUR ${side.toUpperCase()}` }];
    });
    return [...events, ...orders];
}
function renderMarketQuoteChart(card, marketState) {
    const container = card.querySelector("[data-market-quote-chart]");
    const points = selectedMarketPoints(marketState, selectedIndex, selectedHistoryLimit());
    if (!container || !points.length)
        return;
    const title = `${MARKET_LABELS[selectedIndex]} shared quote history`;
    if (!chartContainer)
        chartContainer = container;
    try {
        mountChart(container, {
            kind: "area", unit: "dollars", title, baseline: "auto",
            labels: points.map(point => `R${point.round}`),
            series: [{ id: "quote", name: "Quote", values: points.map(point => point.value) }],
            markers: marketChartMarkers(points, marketState),
        }, { label: title });
    }
    catch {
        container.textContent = `Chart unavailable. ${marketChartSummary(points, MARKET_LABELS[selectedIndex])}`;
    }
}
function onMarketBasicOrder(button, card) {
    const quantity = marketQuantity(card);
    if (quantity == null) {
        updateMarketPreview(card);
        card.querySelector("#market-desk-quantity")?.focus();
        return;
    }
    if (isReactMarket(card)) {
        if (button.disabled || pendingBasicOrder?.session === marketSession)
            return;
    }
    else if (!markPending(button))
        return;
    const session = marketSession;
    const pending = { session };
    pendingBasicOrder = pending;
    updateMarketPreview(card);
    const requestId = host.createRequestId("market");
    const payload = { instrumentId: selectedIndex, side: button.dataset.marketSide, quantity, requestId };
    emitWithTimeout(host.emitServer, "market-order", payload, {
        onResponse: (response) => marketActionResponse(session, button, response, pending),
        onTimeout: () => marketActionTimeout(session, button, pending),
    });
}
function renderMarketDesk({ focusId = null } = {}) {
    const card = document.querySelector("#market-card");
    if (!card)
        return;
    if (chartContainer)
        disposeChart(chartContainer);
    chartContainer = null;
    const activeElement = card.contains(document.activeElement) ? document.activeElement : null;
    const activeId = focusId || activeElement?.id || "";
    const bodyScrollTop = card.querySelector(".market-desk-body")?.scrollTop || 0;
    deskDraft = captureDeskDraft(card) || deskDraft;
    const marketState = market();
    releaseReactMarket(card);
    const react = usesReactMarket();
    card.dataset.marketRenderer = react ? "react" : "legacy";
    card.innerHTML = marketDeskHTML(marketState, react);
    card.dataset.marketView = selectedMarketView;
    if (react)
        mountReactMarket(card, marketState);
    restoreDeskDraft(card);
    bindMarketDesk(card);
    updateMarketPreview(card);
    renderMarketQuoteChart(card, marketState);
    requestAnimationFrame(() => {
        const body = card.querySelector(".market-desk-body");
        if (body)
            body.scrollTop = bodyScrollTop;
        if (activeId)
            card.querySelector(`#${activeId}`)?.focus({ preventScroll: true });
    });
}
function numericField(card, selector, { fallback, minimum, maximum = Number.POSITIVE_INFINITY }) {
    const value = Math.floor(Number(card.querySelector(selector)?.value) || fallback);
    return Math.max(minimum, Math.min(maximum, value));
}
function selectField(card, selector, fallback) {
    return card.querySelector(selector)?.value || fallback;
}
function marketActionContext(button, card) {
    return {
        id: button.dataset.marketId,
        optionId: button.dataset.marketOptionId,
        quantity: marketQuantity(card),
        margin: numericField(card, "#market-desk-margin", { fallback: 1, minimum: 1 }),
        side: selectField(card, "#market-desk-option-side", "call"),
        role: selectField(card, "#market-desk-role", "buyer"),
        strike: numericField(card, "#market-desk-strike", { fallback: 100, minimum: 1 }),
        premium: numericField(card, "#market-desk-premium", { fallback: 10, minimum: 1 }),
        expiryRounds: numericField(card, "#market-desk-expiry", { fallback: 3, minimum: 1, maximum: 20 }),
    };
}
function simpleMarketRequest(eventName, prefix, context) {
    return { eventName, payload: { instrumentId: context.id, quantity: context.quantity, requestId: host.createRequestId(prefix) } };
}
const MARKET_ACTION_REQUESTS = {
    "open-margin": context => simpleMarketRequest("open-margin", "market-open-margin", context),
    "open-short": context => simpleMarketRequest("open-short", "market-open-short", context),
    "cover-short": context => simpleMarketRequest("cover-short", "market-cover-short", context),
    "reduce-margin": context => ({ eventName: "reduce-margin", payload: { amount: context.margin, requestId: host.createRequestId("market-reduce-margin") } }),
    "open-option": context => ({ eventName: "open-option", payload: { instrumentId: context.id, quantity: context.quantity, side: context.side, role: context.role, strike: context.strike, premium: context.premium, expiryRounds: context.expiryRounds, requestId: host.createRequestId("market-open-option") } }),
    "exercise-option": context => ({ eventName: "exercise-option", payload: { optionId: context.optionId, requestId: host.createRequestId("market-exercise") } }),
    "close-position": context => ({ eventName: "close-position", payload: { optionId: context.optionId, requestId: host.createRequestId("market-close") } }),
};
function requestForMarketAction(action, button, card) {
    if ((action === "open-option" || action === "exercise-option" || action === "close-position") && market().pricingPolicy?.serverOwned !== true)
        return null;
    const context = marketActionContext(button, card);
    return MARKET_ACTION_REQUESTS[action]?.(context) || null;
}
function activeMarketCard(session) {
    const card = document.querySelector("#market-card");
    const modal = $("#market-modal");
    return session === marketSession && card && modal && !modal.classList.contains("is-hidden") ? card : null;
}
function finishMarketPending(card, button, pending) {
    if (pending && pendingBasicOrder === pending)
        pendingBasicOrder = null;
    if (button.isConnected && !(pending && card && isReactMarket(card)))
        clearPending(button);
    if (card)
        updateMarketPreview(card);
}
function currentMarketStatus(card, button) {
    const currentButton = button.isConnected ? button : card.querySelector("[data-market-basic-order]");
    return host.captureActionStatusNode(currentButton);
}
function marketActionResponse(session, button, response, pending = null) {
    const card = activeMarketCard(session);
    if (!card) {
        if (response?.success !== false)
            host.refreshEconomySnapshot?.();
        return;
    }
    finishMarketPending(card, button, pending);
    if (response?.success === false) {
        host.announceActionStatus(response.error || "Market position could not be updated.", currentMarketStatus(card, button));
        return;
    }
    mergeEconomySnapshot(response);
    renderMarketDesk();
    host.renderRightRail();
}
function marketActionTimeout(session, button, pending = null) {
    const card = activeMarketCard(session);
    if (card) {
        finishMarketPending(card, button, pending);
        host.announceActionStatus("Market response timed out. Your ledger will refresh when the connection returns.", currentMarketStatus(card, button));
    }
    host.refreshEconomySnapshot?.();
}
function onMarketAdvanced(button, card) {
    if (["open-margin", "open-short", "cover-short", "open-option"].includes(button.dataset.marketAdvanced) && marketQuantity(card) == null) {
        updateMarketPreview(card);
        card.querySelector("#market-desk-quantity")?.focus();
        return;
    }
    if (!markPending(button))
        return;
    const session = marketSession;
    const request = requestForMarketAction(button.dataset.marketAdvanced, button, card);
    if (!request) {
        clearPending(button);
        return;
    }
    emitWithTimeout(host.emitServer, request.eventName, request.payload, {
        onResponse: (response) => marketActionResponse(session, button, response),
        onTimeout: () => marketActionTimeout(session, button),
    });
}
export function configureMarketUi(hooks) {
    host = { ...host, ...hooks };
}
export function openMarketDesk(trigger = null) {
    marketSession += 1;
    pendingBasicOrder = null;
    deskDraft = null;
    selectedMarketView = "overview";
    renderMarketDesk();
    if (trigger instanceof HTMLElement)
        setSurfaceReturnFocus(trigger);
    openSurface("#market-modal", "#market-modal-close");
}
export function closeMarketDesk() {
    marketSession += 1;
    pendingBasicOrder = null;
    disposeMarketChart();
    closeSurface("#market-modal");
}
function disposeMarketChart() {
    if (chartContainer)
        disposeChart(chartContainer);
    chartContainer = null;
}
export function renderMarketDeskIfOpen() {
    const modal = $("#market-modal");
    if (!modal || modal.classList.contains("is-hidden"))
        return;
    renderMarketDesk();
}
export function bindMarketUi() {
    $("#market-scrim")?.addEventListener("click", closeMarketDesk);
    const modal = $("#market-modal");
    if (modal && !marketModalObserver && typeof MutationObserver === "function") {
        marketModalObserver = new MutationObserver(() => {
            if (modal.classList.contains("is-hidden"))
                disposeMarketChart();
        });
        marketModalObserver.observe(modal, { attributes: true, attributeFilter: ["class"] });
    }
}
