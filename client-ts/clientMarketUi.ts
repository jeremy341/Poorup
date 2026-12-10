// MARKET DESK: shared-sector quotes, per-player positions, and orders.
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

import type { AdvancedMarketModel } from "../client-v2/src/AdvancedMarketSettings";
import type { MarketQuoteModel, MarketTicketModel } from "../client-v2/src/MarketViews";
import type { ClientEmit, EmitWithTimeout } from "./economyUiTypes.js";

type Instrument = keyof typeof MARKET_LABELS;
type NumericValue = number | string | null | undefined;
type MarketSide = MarketTicketModel["side"];
type MarketDraft = Partial<Record<"quantity" | "margin" | "strike" | "premium" | "expiry" | "optionSide" | "role", string>> & { side?: MarketSide };
type MarketTicketView = Omit<MarketTicketModel, "onQuantity" | "onSide" | "onOrder" | "onAdvanced">;
type PendingMarketOrder = { session: number };
type MarketView = "overview" | "trade";
type MarketButton = HTMLButtonElement;
type MarketField = HTMLInputElement | HTMLSelectElement;
type PositionAction = AdvancedMarketModel["actions"][number]["action"] | "reduce-margin";
type MarketEvent = "market-order" | PositionAction;
type MarketRequestId = { requestId?: string };
type MarketAmount = { amount: number };
type MarketOrder = { instrumentId?: string; quantity: number | null };
type MarketOption = { optionId?: string };
type MarketOrderSide = { side?: string };
type MarketOptionsOrder = { side: string; role: string; strike: number; premium: number; expiryRounds: number };
type MarketPayload = MarketRequestId & (MarketAmount | MarketOption | (MarketOrder & (MarketOrderSide | MarketOptionsOrder)));
type MarketRequest = { eventName: MarketEvent; payload: MarketPayload };

interface MarketQuotePoint {
  readonly round?: NumericValue;
  readonly quotes?: Readonly<Record<string, NumericValue>>;
  readonly eventId?: string | null;
}

interface MarketPersonalTrade {
  readonly instrumentId?: string;
  readonly side: string;
  readonly roundNumber?: NumericValue;
  readonly quantity?: NumericValue;
  readonly quote?: NumericValue;
}

interface MarketPosition {
  readonly quantity?: NumericValue;
  readonly averageCost?: NumericValue;
  readonly realizedPnl?: NumericValue;
}

interface MarketState {
  enabled?: boolean;
  complexity?: string;
  round?: NumericValue;
  feeRate?: NumericValue;
  quotes?: Readonly<Record<string, NumericValue>>;
  quoteHistory?: readonly (MarketQuotePoint | null)[];
  personalTrades?: readonly (MarketPersonalTrade | null)[];
  positions?: Readonly<Record<string, MarketPosition>>;
  pricingPolicy?: { readonly serverOwned?: boolean };
  shorts?: { readonly positions?: Readonly<Record<string, MarketPosition>> };
  options?: readonly { readonly id?: string; readonly instrumentId?: string; readonly status?: string }[];
}

interface MarketEconomy {
  market: MarketState;
  casino: Readonly<Record<string, unknown>>;
}

interface MarketResponse {
  success?: boolean;
  error?: string;
  economy?: Partial<MarketEconomy>;
}

interface MarketHost {
  emitServer: ClientEmit<MarketEvent, MarketPayload, MarketResponse>;
  createRequestId(prefix: string): string | undefined;
  renderRightRail(): void;
  say(message: string): void;
  renderChat(): void;
  captureActionStatusNode(button: MarketButton | null): HTMLElement | null;
  announceActionStatus(message: string, node: HTMLElement | null): void;
  refreshEconomySnapshot?(): void;
}

const state: { economy: MarketEconomy; readonly players: readonly { readonly cash?: NumericValue }[] } = legacyState;
const emitWithTimeout: EmitWithTimeout = emitWithTimeoutJS;

let host: MarketHost = { emitServer: noop, createRequestId: () => undefined, renderRightRail: noop, say: noop, renderChat: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
function noop() {}
let deskDraft: MarketDraft | null = null;
let selectedIndex: Instrument = "brazil";
let selectedHistoryRange = "all";
let selectedMarketView: MarketView = "overview";
let chartContainer: HTMLElement | null = null;
let marketModalObserver: MutationObserver | null = null;
let marketSession = 0;
let pendingBasicOrder: PendingMarketOrder | null = null;

function market(): MarketState {
  return state.economy?.market || {};
}

function quantityFromRaw(raw: NumericValue, badInput = false) {
  const quantity = Number(raw);
  return raw !== "" && raw != null && Number.isInteger(quantity) && quantity >= 1 && quantity <= 1000 && !badInput ? quantity : null;
}

function marketQuantity(card: HTMLElement) {
  const field = card.querySelector<HTMLInputElement>("#market-desk-quantity");
  return quantityFromRaw(field?.value, field?.validity?.badInput);
}

function recordedQuote(raw: NumericValue) {
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) return null;
  const quote = Number(raw);
  return Number.isFinite(quote) ? quote : null;
}

type MarketPoint = { round: number; value: number; eventId: string | null };

function chartPoint(point: MarketQuotePoint | null, id: string): MarketPoint[] {
  if (point?.round == null) return [];
  const round = Number(point.round);
  const value = recordedQuote(point.quotes?.[id]);
  return Number.isFinite(round) && value != null ? [{ round, value, eventId: point.eventId || null }] : [];
}

function marketHistoryPoints(marketState: MarketState, id: string) {
  const history = marketState.quoteHistory;
  if (!Array.isArray(history)) return [];
  return history.flatMap(point => chartPoint(point, id));
}

function limitedMarketPoints(points: MarketPoint[], limit: NumericValue) {
  const count = Number(limit);
  if (!Number.isInteger(count) || count <= 0) return points;
  return points.slice(-count);
}

export function selectedMarketPoints(marketState: MarketState, id: string = selectedIndex, limit: NumericValue = null) {
  return limitedMarketPoints(marketHistoryPoints(marketState, id), limit);
}

function selectedHistoryLimit() {
  const count = Number(selectedHistoryRange);
  return Number.isInteger(count) && count > 0 ? count : null;
}

function nonnegativeWhole(value: number | null) {
  return value != null && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
}

function quoteMovement(quote: number | null, previousQuote: number | null) {
  if (quote == null || previousQuote == null) return { change: null, percentChange: null };
  const change = quote - previousQuote;
  const percentChange = previousQuote > 0 ? Math.round((change / previousQuote) * 1000) / 10 : null;
  return { change, percentChange };
}

function roundForMarketSummary(marketState: MarketState, latestPoint: MarketPoint | undefined) {
  const currentRound = nonnegativeWhole(Number(marketState.round));
  return currentRound ?? (latestPoint?.round || 0);
}

function previousMarketPoint(points: MarketPoint[], round: number) {
  return points.filter(point => point.round < round).at(-1);
}

function marketEventForRound(latestPoint: MarketPoint | undefined, round: number) {
  return latestPoint?.round === round ? latestPoint.eventId : null;
}

export function marketQuoteSummary(marketState: MarketState, id: string) {
  const points = selectedMarketPoints(marketState, id);
  const quote = nonnegativeWhole(recordedQuote(marketState.quotes?.[id]));
  const latestPoint = points.at(-1);
  const round = roundForMarketSummary(marketState, latestPoint);
  const previousPoint = previousMarketPoint(points, round);
  const previousQuote = previousPoint?.value ?? null;
  return {
    quote,
    round,
    ...quoteMovement(quote, previousQuote),
    previousQuote,
    previousRound: previousPoint?.round ?? null,
    eventId: marketEventForRound(latestPoint, round),
  };
}

export function marketPreview(marketState: MarketState, id: string, quantity: string | number, side: MarketSide) {
  const quote = Math.max(0, Math.floor(Number(marketState.quotes?.[id]) || 0));
  const gross = quote * Number(quantity);
  const fee = Math.max(1, Math.ceil(gross * 0.02));
  return { quote, gross, fee, net: side === "sell" ? gross - fee : gross + fee };
}

export function marketPositionSummary(marketState: MarketState, id: string) {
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

export function personalMarketMarkers(marketState: MarketState, id: string) {
  const ledger: readonly (MarketPersonalTrade | null)[] = Array.isArray(marketState.personalTrades) ? marketState.personalTrades : [];
  return ledger.filter((entry): entry is MarketPersonalTrade => entry?.instrumentId === id && ["buy", "sell"].includes(entry.side));
}

function markPending(button: MarketButton | null) {
  if (!button || button.disabled) return false;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  const label = button.querySelector<HTMLElement>(".cta-text, .t-label");
  if (label) {
    label.dataset.previousLabel = label.textContent as string;
    label.textContent = "PROCESSING…";
  }
  return true;
}

function clearPending(button: MarketButton | null) {
  if (!button) return;
  button.disabled = false;
  button.removeAttribute("aria-busy");
  const label = button.querySelector<HTMLElement>(".cta-text, .t-label");
  if (label?.dataset.previousLabel) {
    label.textContent = label.dataset.previousLabel;
    delete label.dataset.previousLabel;
  }
}

function mergeEconomySnapshot(response?: MarketResponse) {
  if (!response?.economy) return;
  const incoming = response.economy;
  state.economy = {
    ...state.economy,
    ...incoming,
    market: { ...state.economy.market, ...(incoming.market || {}) },
    casino: { ...state.economy.casino, ...(incoming.casino || {}) },
  };
}

function marketComplexityRank(value: unknown) {
  const complexity = String(value || "basic").toLowerCase();
  const ranks: Partial<Record<string, number>> = { basic: 0, margin: 1, shorting: 2, derivatives: 3 };
  return ranks[complexity] || 0;
}

function openMarketOptions(marketState: MarketState, id: string) {
  return (marketState.options || []).filter(entry => entry.instrumentId === id && entry.status === "open");
}

function optionPositionActions(marketState: MarketState, id: string): AdvancedMarketModel["actions"][number][] {
  return openMarketOptions(marketState, id).flatMap((option, index) => {
    const optionId = String(option.id || "");
    const suffix = index ? ` ${optionId}` : "";
    return [
      { action: "exercise-option", label: `EXERCISE${suffix}`, optionId },
      { action: "close-position", label: `CLOSE${suffix}`, optionId },
    ];
  });
}

function advancedMarketActions(marketState: MarketState, id: string, rank: number, policyEnabled: boolean) {
  const actions: AdvancedMarketModel["actions"][number][] = [{ action: "open-margin", label: "MARGIN" }];
  if (rank >= 2) actions.push({ action: "open-short", label: "SHORT" });
  if (Number(marketState.shorts?.positions?.[id]?.quantity) > 0) actions.push({ action: "cover-short", label: "COVER" });
  if (policyEnabled) actions.push(...optionPositionActions(marketState, id));
  if (rank >= 3 && policyEnabled) actions.push({ action: "open-option", label: "OPTION" });
  return actions;
}

// The public and React tickets project the same server-provided capabilities.
function advancedMarketProjection(marketState: MarketState, id: string): AdvancedMarketModel | null {
  const rank = marketComplexityRank(marketState.complexity);
  if (!Number.isInteger(rank) || rank < 1) return null;
  const policyEnabled = marketState.pricingPolicy?.serverOwned === true;
  return {
    index: id,
    actions: advancedMarketActions(marketState, id, rank, policyEnabled),
    optionFields: rank >= 3 && policyEnabled,
    optionsUnavailable: rank >= 3 && !policyEnabled,
  };
}

function hasPriorMarketMovement(summary: ReturnType<typeof marketQuoteSummary>) {
  return [summary.change, summary.percentChange, summary.previousQuote, summary.previousRound].every(value => value != null);
}

function marketMovementDirection(change: number) {
  if (change > 0) return "UP";
  if (change < 0) return "DOWN";
  return "UNCHANGED";
}

function signedMarketAmount(change: number) {
  const amount = formatMoney(change);
  return change > 0 ? `+${amount}` : amount;
}

function signedMarketPercent(percentChange: number) {
  const percent = `${percentChange.toFixed(1)}%`;
  return percentChange > 0 ? `+${percent}` : percent;
}

function marketMovementLabel(summary: ReturnType<typeof marketQuoteSummary>, { showRound = true } = {}) {
  if (!hasPriorMarketMovement(summary)) return "NO PRIOR ROUND";
  const direction = marketMovementDirection(summary.change as number);
  const amount = signedMarketAmount(summary.change as number);
  const percent = signedMarketPercent(summary.percentChange as number);
  const movement = `${direction} ${amount} (${percent})`;
  return showRound ? `${movement} VS ROUND ${summary.previousRound}` : movement;
}

function marketChartSummary(points: ReturnType<typeof selectedMarketPoints>, label: string) {
  const first = points[0];
  if (!first) return `No recorded shared quote history is available yet for ${label}.`;
  const last = points.at(-1) ?? first;
  const low = points.reduce((best, point) => point.value < best.value ? point : best, first);
  const high = points.reduce((best, point) => point.value > best.value ? point : best, first);
  return `${label} shared quote history: ${points.length} data points from round ${first.round} at $${first.value} to round ${last.round} at $${last.value}. Low $${low.value} in round ${low.round}; high $${high.value} in round ${high.round}.`;
}

function marketViewButtonHTML(view: MarketView, label: string) {
  const selected = selectedMarketView === view;
  return `<button class="market-view-button${selected ? " is-active" : ""}" type="button" id="market-view-${view}" data-market-view-select="${view}" aria-pressed="${selected}"><span class="t-label f11">${label}</span></button>`;
}

function setMarketView(card: HTMLElement, view: string | undefined) {
  selectedMarketView = view === "trade" ? "trade" : "overview";
  card.dataset.marketView = selectedMarketView;
  card.querySelectorAll<MarketButton>("[data-market-view-select]").forEach(button => {
    const selected = button.dataset.marketViewSelect === selectedMarketView;
    button.setAttribute("aria-pressed", String(selected));
    button.classList.toggle("is-active", selected);
  });
  // Both work areas remain visible; the compact controls move keyboard focus.
  card.querySelector<HTMLElement>(selectedMarketView === "trade" ? "#market-desk-quantity" : "[data-market-quote-chart]")?.focus({ preventScroll: true });
}

function captureDeskDraft(card: HTMLElement): MarketDraft | null {
  const quantity = card.querySelector<HTMLInputElement>("#market-desk-quantity");
  if (!quantity) return null;
  return {
    quantity: quantity.value,
    margin: card.querySelector<HTMLInputElement>("#market-desk-margin")?.value,
    strike: card.querySelector<HTMLInputElement>("#market-desk-strike")?.value,
    premium: card.querySelector<HTMLInputElement>("#market-desk-premium")?.value,
    expiry: card.querySelector<HTMLInputElement>("#market-desk-expiry")?.value,
    side: card.querySelector<MarketButton>('[data-market-order-side][aria-pressed="true"]')?.dataset.marketOrderSide as MarketSide | undefined,
    optionSide: card.querySelector<HTMLSelectElement>("#market-desk-option-side")?.value,
    role: card.querySelector<HTMLSelectElement>("#market-desk-role")?.value,
  };
}

function marketToolsHTML() {
  return '<div class="market-desk-tools"><label><span class="t-micro ink-3">REDUCE MARGIN</span><input class="field" id="market-desk-margin" type="number" min="1" value="50" inputmode="numeric"></label><button class="btn-dark" type="button" data-market-advanced="reduce-margin"><span class="t-label f11">REDUCE</span></button></div>';
}

function marketOptionFieldsHTML(isDerivatives: boolean) {
  if (!isDerivatives) return "";
  return '<div class="market-desk-option-fields"><label><span class="t-micro ink-3">STRIKE</span><input class="field" id="market-desk-strike" type="number" min="10" value="100" inputmode="numeric"></label><label><span class="t-micro ink-3">PREMIUM</span><input class="field" id="market-desk-premium" type="number" min="1" value="10" inputmode="numeric"></label><label><span class="t-micro ink-3">EXPIRY ROUNDS</span><input class="field" id="market-desk-expiry" type="number" min="1" max="20" value="3" inputmode="numeric"></label><label><span class="t-micro ink-3">OPTION SIDE</span><select class="field" id="market-desk-option-side"><option value="call">CALL</option><option value="put">PUT</option></select></label><label><span class="t-micro ink-3">POSITION</span><select class="field" id="market-desk-role"><option value="writer">WRITE · COLLATERALIZED</option><option value="buyer">BUY · PREMIUM</option></select></label></div>';
}

function marketSectorListHTML(marketState: MarketState) {
  return `<nav class="market-sector-list" aria-label="Market sectors">${Object.entries(MARKET_LABELS).map(([id, label]) => {
    const quote = marketQuoteSummary(marketState, id).quote;
    return `<button class="market-sector-button${id === selectedIndex ? " is-selected" : ""}" type="button" data-market-sector="${esc(id)}" aria-pressed="${id === selectedIndex}"><span>${esc(label)}</span><span class="market-sector-price">${quote == null ? "-" : `$${quote.toLocaleString()}`}</span></button>`;
  }).join("")}</nav>`;
}

function advancedSettingsContent(model: AdvancedMarketModel) {
  const buttons = model.actions.map(({ action, label, optionId }) => {
    const attr = optionId ? ` data-market-option-id="${esc(optionId)}"` : "";
    return `<button class="btn-dark" type="button" data-market-advanced="${action}" data-market-id="${esc(model.index)}"${attr}><span class="t-label f11">${esc(label)}</span></button>`;
  });
  if (model.optionsUnavailable) buttons.push(`<span class="market-derivatives-unavailable" role="status">Options aren't available on this table yet.</span>`);
  return `<summary>ADVANCED · MARGIN / SHORT / DERIVATIVES</summary>${marketToolsHTML()}${marketOptionFieldsHTML(model.optionFields)}<div class="market-desk-actions">${buttons.join("") || '<span class="t-micro ink-3">No advanced actions available for this index.</span>'}</div>`;
}

function marketDeskHistoryData(marketState: MarketState) {
  const historyLimit = selectedHistoryLimit();
  const points = selectedMarketPoints(marketState, selectedIndex, historyLimit);
  const chartRounds = new Set(points.map(point => point.round));
  const markers = personalMarketMarkers(marketState, selectedIndex).filter(entry => chartRounds.has(Number(entry.roundNumber)));
  const historyRangeCaption = historyLimit ? `LAST ${historyLimit} ROUNDS` : "ALL AVAILABLE ROUNDS";
  const accessibleChartSummary = esc(marketChartSummary(points, MARKET_LABELS[selectedIndex]));
  const ledgerCopy = markers.map(entry => `<li>Round ${Number(entry.roundNumber) || "?"}: ${String(entry.side).toUpperCase()} ${Number(entry.quantity) || 0} at $${Number(entry.quote) || 0}</li>`).join("");
  return { points, historyRangeCaption, accessibleChartSummary, ledgerCopy };
}

function marketDeskQuoteData(marketState: MarketState, reactSlots: boolean) {
  const position = marketPositionSummary(marketState, selectedIndex);
  const quantity = deskDraft?.quantity ?? "1";
  const preview = marketPreview(marketState, selectedIndex, quantity, deskDraft?.side || "buy");
  const quoteSummary = marketQuoteSummary(marketState, selectedIndex);
  const currentQuote = quoteSummary.quote == null ? "PRICE UNAVAILABLE" : formatMoney(quoteSummary.quote);
  const movement = marketMovementLabel(quoteSummary);
  const legacyAdvanced = !reactSlots && advancedMarketProjection(marketState, selectedIndex);
  const advancedTools = legacyAdvanced ? `<details class="market-advanced-settings">${advancedSettingsContent(legacyAdvanced)}</details>` : "";
  const signedPnl = marketPositionCopy(position);
  const cashCopy = marketCashCopy();
  const selectedEvent = quoteSummary.eventId ? `GLOBAL EVENT · ${esc(quoteSummary.eventId)}` : "NO ACTIVE EVENT MARKER";
  return {
    complexity: String(marketState.complexity || "basic").toUpperCase(),
    round: Math.max(0, Number(marketState.round) || 0),
    position,
    quantity,
    preview,
    quoteSummary,
    currentQuote,
    movement,
    advancedTools,
    signedPnl,
    cashCopy,
    selectedEvent,
  };
}

function marketDeskToolbarHTML() {
  const options = Object.entries(MARKET_LABELS).map(([id, label]) => `<option value="${id}"${id === selectedIndex ? " selected" : ""}>${esc(label)}</option>`).join("");
  return `<div class="market-workspace-toolbar"><label class="market-workspace-index"><span class="t-micro ink-3">SELECT INDEX</span><select class="field" id="market-workspace-index">${options}</select></label><div class="market-view-tabs" role="group" aria-label="Market Desk view">${marketViewButtonHTML("overview", "OVERVIEW")}${marketViewButtonHTML("trade", "TRADE")}</div></div>`;
}

function marketDeskCenterHTML(marketState: MarketState, quoteData: ReturnType<typeof marketDeskQuoteData>, historyData: ReturnType<typeof marketDeskHistoryData>, reactSlots: boolean) {
  if (reactSlots) return "";
  const { position, quoteSummary, selectedEvent, currentQuote, movement } = quoteData;
  const { points, historyRangeCaption, accessibleChartSummary } = historyData;
  const emptyHistory = points.length ? "" : '<p class="market-history-empty" role="status">No quote history is available yet. The current shared quote is shown above.</p>';
  return `${marketSectorListHTML(marketState)}
        <section class="market-selected-quote" aria-live="polite" aria-atomic="true"><div><h3 class="t-section g100" id="market-selected-index-name">${MARKET_LABELS[selectedIndex]}</h3><span class="t-micro ink-3">SHARED GAME QUOTE · ROUND ${quoteSummary.round} · ${selectedEvent}</span></div><div class="market-current-price"><span class="t-micro ink-3">CURRENT PRICE</span><strong class="market-current-price-value">${currentQuote}</strong><span class="t-label f11 g300" data-market-movement>${movement}</span></div></section>
        <div class="market-position-strip" aria-label="Your position in ${MARKET_LABELS[selectedIndex]}"><div><span class="t-micro ink-3">HELD</span><strong>${position.quantity} UNITS</strong></div><div><span class="t-micro ink-3">AVERAGE COST PER UNIT</span><strong>$${position.averageCostPerUnit.toLocaleString()}</strong></div><div><span class="t-micro ink-3">UNREALIZED P&amp;L</span><strong>${quoteData.signedPnl}</strong></div><div><span class="t-micro ink-3">REALIZED P&amp;L</span><strong>$${position.realizedPnl.toLocaleString()}</strong></div></div>
        <section class="market-history" aria-labelledby="market-history-title"><div class="market-history-head"><h3 id="market-history-title" class="t-label f11 g100">${MARKET_LABELS[selectedIndex]} · SHARED PRICE HISTORY</h3><label class="market-history-range"><span class="t-micro ink-3">CHART RANGE</span><select class="field" id="market-desk-history-range"><option value="all"${selectedHistoryRange === "all" ? " selected" : ""}>ALL AVAILABLE</option><option value="8"${selectedHistoryRange === "8" ? " selected" : ""}>LAST 8 ROUNDS</option><option value="16"${selectedHistoryRange === "16" ? " selected" : ""}>LAST 16 ROUNDS</option><option value="32"${selectedHistoryRange === "32" ? " selected" : ""}>LAST 32 ROUNDS</option></select></label></div><div class="market-history-range-note t-micro ink-3">${historyRangeCaption} · ${points.length} DATA POINTS</div><p class="market-chart-summary sr-only" id="market-chart-summary">${accessibleChartSummary}</p><div class="market-quote-chart" data-market-quote-chart role="img" aria-label="${MARKET_LABELS[selectedIndex]} shared quote history" aria-describedby="market-chart-summary"></div>${emptyHistory}</section>`;
}

function marketDeskTicketHTML(quoteData: ReturnType<typeof marketDeskQuoteData>, reactSlots: boolean) {
  if (reactSlots) return "";
  const { quantity, preview, currentQuote, cashCopy, advancedTools, quoteSummary } = quoteData;
  const side = deskDraft?.side || "buy";
  const buySelected = side === "buy";
  const totalLabel = side === "sell" ? "NET PROCEEDS" : "TOTAL DUE";
  const unavailableQuote = quoteSummary.quote == null ? " disabled" : "";
  return `<div class="market-ticket-head"><h3 class="t-label f11 g100" id="market-trade-ticket-title">TRADE TICKET</h3><span class="t-micro g300">SERVER SETTLED</span></div>
        <p class="market-ticket-instrument t-micro ink-2">${MARKET_LABELS[selectedIndex]} · ${currentQuote} PER UNIT</p>
        <div class="market-order-fields"><fieldset class="market-order-side"><legend class="t-micro ink-3">ACTION</legend><div role="group" aria-label="Order action"><button class="market-order-side-button${buySelected ? " is-active" : ""}" type="button" data-market-order-side="buy" aria-pressed="${buySelected}">BUY</button><button class="market-order-side-button${side === "sell" ? " is-active" : ""}" type="button" data-market-order-side="sell" aria-pressed="${side === "sell"}">SELL</button></div></fieldset><label><span class="t-micro ink-3">UNITS</span><input class="field" id="market-desk-quantity" type="number" min="1" max="1000" value="${esc(String(quantity))}" inputmode="numeric" aria-describedby="market-quantity-error" aria-invalid="false"></label></div><p id="market-quantity-error" class="t-micro ink-3" role="status" aria-live="polite"></p>
        <div class="market-order-breakdown" data-market-preview aria-live="polite"><span data-market-quote>QUOTE $${preview.quote.toLocaleString()} / UNIT</span><span data-market-gross>GROSS $${preview.gross.toLocaleString()}</span><span data-market-fee>FEE $${preview.fee.toLocaleString()}</span><span class="market-breakdown-cash" data-market-cash>${cashCopy}</span><strong data-market-total>${totalLabel} $${preview.net.toLocaleString()}</strong></div>
        ${advancedTools}<p class="t-micro ink-3 economy-note">Existing obligations can block an order before any cash moves.</p>
        <button class="cta-red market-order-submit" type="button" id="market-order-submit" data-market-basic-order data-market-id="${selectedIndex}" data-market-side="${side}"${unavailableQuote}><span class="t-label f11">${side.toUpperCase()} ${MARKET_LABELS[selectedIndex]}</span></button>`;
}

function marketDeskLedgerHTML(ledgerCopy: string) {
  const ledger = ledgerCopy ? `<ul>${ledgerCopy}</ul>` : "No personal trades to mark on this chart yet.";
  return `<details class="market-personal-ledger-disclosure"><summary class="t-micro g300">YOUR TRADES IN THIS RANGE</summary><div class="t-micro ink-3 market-personal-ledger">${ledger}</div></details>`;
}

function marketDeskHTML(marketState: MarketState, reactSlots = false) {
  const quoteData = marketDeskQuoteData(marketState, reactSlots);
  const historyData = marketDeskHistoryData(marketState);
  return `<div class="market-desk-body">
    <div class="market-desk-head"><div><h2 class="t-section g100" id="market-modal-title">Market Desk</h2><p class="t-body ink-2" id="market-modal-description">Shared sector prices and server-settled orders.</p></div>${closeButtonHTML({ id: "market-modal-close", label: "Close market desk" })}</div>
    <div class="market-desk-summary"><div class="market-desk-meta"><span class="t-micro ink-3">MODE</span><strong class="t-label f12 g300">${quoteData.complexity}</strong><span class="market-round-chip t-micro ink-3">ROUND ${quoteData.round}</span><span class="market-fee-chip t-micro ink-3">FEE 2% · MINIMUM $1</span></div></div>
    ${marketDeskToolbarHTML()}
    <div class="market-desk-layout">
      <section class="market-desk-center" aria-label="Selected index and price history">${marketDeskCenterHTML(marketState, quoteData, historyData, reactSlots)}</section>
      <aside class="market-trade-ticket" aria-labelledby="market-trade-ticket-title">${marketDeskTicketHTML(quoteData, reactSlots)}</aside>
    </div>
    ${marketDeskLedgerHTML(historyData.ledgerCopy)}
  </div>`;
}

function isReactMarket(card: HTMLElement) {
  return card.dataset.marketRenderer === "react";
}

function usesReactMarket() {
  return hasClientRenderer("marketQuote") && hasClientRenderer("marketTicket");
}

function marketPositionCopy(position: ReturnType<typeof marketPositionSummary>) {
  if (position.unrealizedPnl > 0) return `+${formatMoney(position.unrealizedPnl)}`;
  return position.unrealizedPnl < 0 ? formatMoney(position.unrealizedPnl) : "$0";
}

function marketCashCopy() {
  const value = Number(state.players[0]?.cash);
  return Number.isFinite(value) ? `${formatMoney(Math.max(0, Math.floor(value)))} CASH ON HAND` : "CASH STATUS UNAVAILABLE";
}

function marketQuoteProjection(marketState: MarketState): MarketQuoteModel {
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

function marketOrderProjection({ raw, quantity, side }: { raw: string; quantity: number | null; side: MarketSide }): MarketTicketView {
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

function renderReactMarketTicket(card: HTMLElement, view: MarketTicketView) {
  const model: MarketTicketModel = {
    ...view,
    onQuantity: () => updateMarketPreview(card),
    onSide: side => selectMarketOrderSide(card, side),
    onOrder: button => onMarketBasicOrder(button, card),
    onAdvanced: button => onMarketAdvanced(button, card),
  };
  renderClientSlot("marketTicket", card.querySelector(".market-trade-ticket"), model);
}

function mountReactMarket(card: HTMLElement, marketState: MarketState) {
  renderClientSlot("marketQuote", card.querySelector(".market-desk-center"), marketQuoteProjection(marketState));
  const raw = deskDraft?.quantity ?? "1";
  renderReactMarketTicket(card, marketOrderProjection({ raw, quantity: quantityFromRaw(raw), side: deskDraft?.side || "buy" }));
}

function releaseReactMarket(card: HTMLElement) {
  if (!isReactMarket(card)) return;
  renderClientSlot("marketQuote", card.querySelector(".market-desk-center"), null);
  renderClientSlot("marketTicket", card.querySelector(".market-trade-ticket"), null);
}

function restoreDeskDraft(card: HTMLElement) {
  if (!deskDraft) return;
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
    const field = card.querySelector<MarketField>(selector);
    if (value != null && field) field.value = value;
  });
}

function selectMarketSector(id: string | undefined, focusId: string) {
  if (!id || !Object.hasOwn(MARKET_LABELS, id)) return;
  selectedIndex = id as Instrument;
  renderMarketDesk({ focusId });
}

function selectMarketOrderSide(card: HTMLElement, side: MarketSide | undefined) {
  deskDraft = { ...(captureDeskDraft(card) || {}), side };
  updateMarketPreview(card);
}

function selectMarketHistoryRange(range: string) {
  selectedHistoryRange = range;
  renderMarketDesk({ focusId: "market-desk-history-range" });
}

function bindLegacyMarketOrders(card: HTMLElement) {
  card.querySelectorAll<MarketButton>("[data-market-sector]").forEach((button, index, buttons) => {
    button.addEventListener("click", () => selectMarketSector(button.dataset.marketSector, `market-sector-${button.dataset.marketSector}`));
    button.id = `market-sector-${button.dataset.marketSector}`;
    button.addEventListener("keydown", event => {
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.click();
    });
  });
  card.querySelectorAll<MarketButton>("[data-market-order-side]").forEach(button => button.addEventListener("click", () => selectMarketOrderSide(card, button.dataset.marketOrderSide as MarketSide | undefined)));
  card.querySelector("#market-desk-history-range")?.addEventListener("change", event => selectMarketHistoryRange((event.currentTarget as HTMLSelectElement).value));
  card.querySelector<HTMLInputElement>("#market-desk-quantity")?.addEventListener("input", () => updateMarketPreview(card));
  card.querySelector<HTMLInputElement>("#market-desk-quantity")?.addEventListener("change", () => updateMarketPreview(card));
  card.querySelector<MarketButton>("[data-market-basic-order]")?.addEventListener("click", event => onMarketBasicOrder(event.currentTarget as MarketButton, card));
}

function bindMarketDesk(card: HTMLElement) {
  card.querySelector("#market-modal-close")?.addEventListener("click", closeMarketDesk);
  card.querySelector("#market-workspace-index")?.addEventListener("change", event => selectMarketSector((event.currentTarget as HTMLSelectElement).value, "market-workspace-index"));
  card.querySelectorAll<MarketButton>("[data-market-view-select]").forEach(button => button.addEventListener("click", () => setMarketView(card, button.dataset.marketViewSelect)));
  if (!isReactMarket(card)) {
    bindLegacyMarketOrders(card);
    card.querySelectorAll<MarketButton>("[data-market-advanced]").forEach(button => button.addEventListener("click", () => onMarketAdvanced(button, card)));
  }
}

function prepareMarketOrderView(card: HTMLElement) {
  const capturedDraft: MarketDraft = captureDeskDraft(card) || {};
  const side = deskDraft?.side || capturedDraft.side || "buy";
  deskDraft = { ...capturedDraft, side };
  const quantity = marketQuantity(card);
  return marketOrderProjection({ raw: capturedDraft.quantity ?? "1", quantity, side });
}

function setMarketSectorControlsPending(card: HTMLElement, pending: boolean) {
  card.querySelectorAll<HTMLSelectElement | MarketButton>("#market-workspace-index, [data-market-sector]").forEach(control => { control.disabled = pending; });
}

function setMarketTicketText(card: HTMLElement, selector: string, value: string) {
  const element = card.querySelector(selector);
  if (element) element.textContent = value;
}

function updateLegacyMarketTicket(card: HTMLElement, view: MarketTicketView) {
  const { pending, quantityError, quote, gross, fee, total, side, restricted, submit } = view;
  card.querySelectorAll<HTMLInputElement | MarketButton>("#market-desk-quantity, [data-market-order-side]").forEach(control => { control.disabled = pending; });
  const input = card.querySelector<HTMLInputElement>("#market-desk-quantity");
  input?.setAttribute("aria-invalid", String(view.quantity == null));
  const error = card.querySelector("#market-quantity-error");
  if (error) error.textContent = quantityError;
  setMarketTicketText(card, "[data-market-quote]", quote);
  setMarketTicketText(card, "[data-market-gross]", gross);
  setMarketTicketText(card, "[data-market-fee]", fee);
  setMarketTicketText(card, "[data-market-total]", total);
  card.querySelectorAll<MarketButton>("[data-market-order-side]").forEach(button => {
    const selected = button.dataset.marketOrderSide === view.side;
    button.setAttribute("aria-pressed", String(selected));
    button.classList.toggle("is-active", selected);
  });
  const button = card.querySelector<MarketButton>("[data-market-basic-order]");
  if (button) {
    button.disabled = restricted;
    if (pending) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
    button.dataset.marketSide = view.side;
    const label = button.querySelector(".t-label");
    if (label) label.textContent = submit;
  }
}

function updateMarketPreview(card: HTMLElement) {
  const view = prepareMarketOrderView(card);
  setMarketSectorControlsPending(card, view.pending);
  if (isReactMarket(card)) {
    renderReactMarketTicket(card, view);
    return;
  }
  updateLegacyMarketTicket(card, view);
}

export function marketChartMarkers(points: ReturnType<typeof selectedMarketPoints>, marketState: MarketState, id: string = selectedIndex) {
  const indexByRound = new Map(points.map((point, index) => [point.round, index]));
  const events = points.flatMap((point, index) => (point.eventId ? [{ index, kind: "event", label: `EVENT · ${point.eventId}` }] : []));
  const orders = personalMarketMarkers(marketState, id).flatMap(entry => {
    const index = indexByRound.get(Number(entry.roundNumber));
    if (index === undefined) return [];
    const side = String(entry.side).toLowerCase() === "sell" ? "sell" : "buy";
    return [{ index, kind: side, label: `YOUR ${side.toUpperCase()}` }];
  });
  return [...events, ...orders];
}

function renderMarketQuoteChart(card: HTMLElement, marketState: MarketState) {
  const container = card.querySelector<HTMLElement>("[data-market-quote-chart]");
  const points = selectedMarketPoints(marketState, selectedIndex, selectedHistoryLimit());
  if (!container || !points.length) return;
  const title = `${MARKET_LABELS[selectedIndex]} shared quote history`;
  if (!chartContainer) chartContainer = container;
  try {
    mountChart(container, {
      kind: "area", unit: "dollars", title, baseline: "auto",
      labels: points.map(point => `R${point.round}`),
      series: [{ id: "quote", name: "Quote", values: points.map(point => point.value) }],
      markers: marketChartMarkers(points, marketState),
    }, { label: title });
  } catch {
    container.textContent = `Chart unavailable. ${marketChartSummary(points, MARKET_LABELS[selectedIndex])}`;
  }
}

function onMarketBasicOrder(button: MarketButton, card: HTMLElement) {
  const quantity = marketQuantity(card);
  if (quantity == null) { updateMarketPreview(card); card.querySelector<HTMLInputElement>("#market-desk-quantity")?.focus(); return; }
  if (isReactMarket(card)) {
    if (button.disabled || pendingBasicOrder?.session === marketSession) return;
  } else if (!markPending(button)) return;
  const session = marketSession;
  const pending = { session };
  pendingBasicOrder = pending;
  updateMarketPreview(card);
  const requestId = host.createRequestId("market");
  const payload = { instrumentId: selectedIndex, side: button.dataset.marketSide, quantity, requestId };
  emitWithTimeout(host.emitServer, "market-order", payload, {
    onResponse: (response?: MarketResponse) => marketActionResponse(session, button, response, pending),
    onTimeout: () => marketActionTimeout(session, button, pending),
  });
}

type MarketDeskRenderContext = {
  activeId: string;
  bodyScrollTop: number;
  marketState: MarketState;
  react: boolean;
};

function captureMarketDeskRenderContext(card: HTMLElement, focusId: string | null): MarketDeskRenderContext {
  const activeElement = card.contains(document.activeElement) ? document.activeElement : null;
  const activeId = focusId || activeElement?.id || "";
  const bodyScrollTop = card.querySelector(".market-desk-body")?.scrollTop || 0;
  deskDraft = captureDeskDraft(card) || deskDraft;
  const marketState = market();
  releaseReactMarket(card);
  const react = usesReactMarket();
  return { activeId, bodyScrollTop, marketState, react };
}

function renderMarketDeskContent(card: HTMLElement, context: MarketDeskRenderContext) {
  card.dataset.marketRenderer = context.react ? "react" : "legacy";
  card.innerHTML = marketDeskHTML(context.marketState, context.react);
  card.dataset.marketView = selectedMarketView;
  if (context.react) mountReactMarket(card, context.marketState);
  restoreDeskDraft(card);
  bindMarketDesk(card);
  updateMarketPreview(card);
  renderMarketQuoteChart(card, context.marketState);
}

function restoreMarketDeskViewport(card: HTMLElement, context: MarketDeskRenderContext) {
  requestAnimationFrame(() => {
    const body = card.querySelector(".market-desk-body");
    if (body) body.scrollTop = context.bodyScrollTop;
    if (context.activeId) card.querySelector<HTMLElement>(`#${context.activeId}`)?.focus({ preventScroll: true });
  });
}

function renderMarketDesk({ focusId = null }: { focusId?: string | null } = {}) {
  const card = document.querySelector<HTMLElement>("#market-card");
  if (!card) return;
  disposeMarketChart();
  const context = captureMarketDeskRenderContext(card, focusId);
  renderMarketDeskContent(card, context);
  restoreMarketDeskViewport(card, context);
}

function numericField(card: HTMLElement, selector: string, { fallback, minimum, maximum = Number.POSITIVE_INFINITY }: { fallback: number; minimum: number; maximum?: number }) {
  const value = Math.floor(Number(card.querySelector<MarketField>(selector)?.value) || fallback);
  return Math.max(minimum, Math.min(maximum, value));
}

function selectField(card: HTMLElement, selector: string, fallback: string) {
  return card.querySelector<MarketField>(selector)?.value || fallback;
}

function marketActionContext(button: MarketButton, card: HTMLElement) {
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

function simpleMarketRequest(eventName: PositionAction, prefix: string, context: ReturnType<typeof marketActionContext>): MarketRequest {
  return { eventName, payload: { instrumentId: context.id, quantity: context.quantity, requestId: host.createRequestId(prefix) } };
}

const MARKET_ACTION_REQUESTS: Record<PositionAction, (context: ReturnType<typeof marketActionContext>) => MarketRequest> = {
  "open-margin": context => simpleMarketRequest("open-margin", "market-open-margin", context),
  "open-short": context => simpleMarketRequest("open-short", "market-open-short", context),
  "cover-short": context => simpleMarketRequest("cover-short", "market-cover-short", context),
  "reduce-margin": context => ({ eventName: "reduce-margin", payload: { amount: context.margin, requestId: host.createRequestId("market-reduce-margin") } }),
  "open-option": context => ({ eventName: "open-option", payload: { instrumentId: context.id, quantity: context.quantity, side: context.side, role: context.role, strike: context.strike, premium: context.premium, expiryRounds: context.expiryRounds, requestId: host.createRequestId("market-open-option") } }),
  "exercise-option": context => ({ eventName: "exercise-option", payload: { optionId: context.optionId, requestId: host.createRequestId("market-exercise") } }),
  "close-position": context => ({ eventName: "close-position", payload: { optionId: context.optionId, requestId: host.createRequestId("market-close") } }),
};

const SERVER_PRICING_POLICY_ACTIONS = new Set(["open-option", "exercise-option", "close-position"]);

function requestForMarketAction(action: string | undefined, button: MarketButton, card: HTMLElement) {
  if (SERVER_PRICING_POLICY_ACTIONS.has(action || "")) {
    if (market().pricingPolicy?.serverOwned !== true) return null;
  }
  const context = marketActionContext(button, card);
  return MARKET_ACTION_REQUESTS[action as PositionAction]?.(context) || null;
}

function activeMarketCard(session: number) {
  const card = document.querySelector<HTMLElement>("#market-card");
  const modal = $("#market-modal");
  return session === marketSession && card && modal && !modal.classList.contains("is-hidden") ? card : null;
}

function currentMarketStatus(card: HTMLElement, button: MarketButton) {
  const currentButton = button.isConnected ? button : card.querySelector<MarketButton>("[data-market-basic-order]");
  return host.captureActionStatusNode(currentButton);
}

function preservePendingReactButton(button: MarketButton, pending: PendingMarketOrder | null, card: HTMLElement | null) {
  if (!button.isConnected) return;
  if (!pending) {
    clearPending(button);
    return;
  }
  if (!card) {
    clearPending(button);
    return;
  }
  if (isReactMarket(card)) return;
  clearPending(button);
}

function finishMarketPending(card: HTMLElement | null, button: MarketButton, pending: PendingMarketOrder | null) {
  if (pending) {
    if (pendingBasicOrder === pending) pendingBasicOrder = null;
  }
  preservePendingReactButton(button, pending, card);
  if (card) updateMarketPreview(card);
}

function marketActionResponse(session: number, button: MarketButton, response?: MarketResponse, pending: PendingMarketOrder | null = null) {
  const card = activeMarketCard(session);
  if (!card) {
    if (response?.success !== false) host.refreshEconomySnapshot?.();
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

function marketActionTimeout(session: number, button: MarketButton, pending: PendingMarketOrder | null = null) {
  const card = activeMarketCard(session);
  if (card) {
    finishMarketPending(card, button, pending);
    host.announceActionStatus("Market response timed out. Your ledger will refresh when the connection returns.", currentMarketStatus(card, button));
  }
  host.refreshEconomySnapshot?.();
}

function onMarketAdvanced(button: MarketButton, card: HTMLElement) {
  if (["open-margin", "open-short", "cover-short", "open-option"] .includes(button.dataset.marketAdvanced as string) && marketQuantity(card) == null) {
    updateMarketPreview(card);
    card.querySelector<HTMLInputElement>("#market-desk-quantity")?.focus();
    return;
  }
  if (!markPending(button)) return;
  const session = marketSession;
  const request = requestForMarketAction(button.dataset.marketAdvanced, button, card);
  if (!request) {
    clearPending(button);
    return;
  }
  emitWithTimeout(host.emitServer, request.eventName, request.payload, {
    onResponse: (response?: MarketResponse) => marketActionResponse(session, button, response),
    onTimeout: () => marketActionTimeout(session, button),
  });
}

export function configureMarketUi(hooks: Partial<MarketHost>) {
  host = { ...host, ...hooks };
}

export function openMarketDesk(trigger: HTMLElement | null = null) {
  marketSession += 1;
  pendingBasicOrder = null;
  deskDraft = null;
  selectedMarketView = "overview";
  renderMarketDesk();
  if (trigger instanceof HTMLElement) setSurfaceReturnFocus(trigger);
  openSurface("#market-modal", "#market-modal-close");
}

export function closeMarketDesk() {
  marketSession += 1;
  pendingBasicOrder = null;
  disposeMarketChart();
  closeSurface("#market-modal");
}

function disposeMarketChart() {
  if (chartContainer) disposeChart(chartContainer);
  chartContainer = null;
}

export function renderMarketDeskIfOpen() {
  const modal = $("#market-modal");
  if (!modal || modal.classList.contains("is-hidden")) return;
  renderMarketDesk();
}

export function bindMarketUi() {
  $("#market-scrim")?.addEventListener("click", closeMarketDesk);
  const modal = $("#market-modal");
  if (modal && !marketModalObserver && typeof MutationObserver === "function") {
    marketModalObserver = new MutationObserver(() => {
      if (modal.classList.contains("is-hidden")) disposeMarketChart();
    });
    marketModalObserver.observe(modal, { attributes: true, attributeFilter: ["class"] });
  }
}
