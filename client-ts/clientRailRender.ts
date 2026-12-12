// RIGHT RAIL: holdings/deals/activity panel plus the live player-contract
// rail. Complex computations stay in small helpers so every tab renders from
// the same server snapshot.
import { esc, setHtml, setText } from "./clientDom.js";
import { avatarFaceView, avatarHTML, hydrateSprites } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { TILES } from "./clientBoardData.js";
import { state as roomState } from "./clientState.js";
import { playerFinanceEnabled, isRentShare, contractLabel, collateralCreditSummary } from "./clientFinanceRules.js";
import { propertyRowHTML, propertyRowView } from "./clientDeedsRender.js";
import { contractOfferRailActionCopy } from "./clientDealUi.js";
import { MARKET_LABELS } from "./clientMarketCatalog.js";
import { formatMoney } from "./clientMoney.js";

import type { HoldingsModel } from "../client-v2/src/economyContracts";
import type { CasinoResult } from "./clientCasinoTypes.js";
import type { DeedTile } from "./clientDeedTypes.js";
import type { FinanceContract, FinanceNumber } from "./clientFinanceTypes.js";
import type {
  ActivityMode, DealsFilter, MarketInstrument, RailBankLoan, RailContractContext, RailCreditOffer, RailDeal,
  RailItem, RailMarket, RailPlayer, RailPositions, RailQuotes, RailSeatId, RailServerTile, RailState,
  RailTab, RailTrade,
} from "./clientRailTypes.js";

type Loan = RailBankLoan | null | undefined;
type Offer = RailCreditOffer | null | undefined;
type Metric = readonly [label: string, value: string | number];
type Trade = RailTrade | null;
interface EquityEntry {
  readonly tile: RailServerTile;
  readonly share?: FinanceNumber;
  readonly contractId?: string;
  readonly rentShareVersion?: FinanceNumber;
}

// This adapter reads the existing room state at render time, not a second store.
const state = roomState as unknown as RailState;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const renderHoldingsSlot: (slot: "holdings", mount: HTMLElement, model: HoldingsModel | null) => boolean = renderClientSlot;

function displayCash(player?: RailPlayer) {
  return Number(player?.visualCash ?? player?.cash ?? 0).toLocaleString();
}

export function tradePlayerRowHTML(p: RailPlayer, seed: number) {
  const deedCount = TILES.filter((t) => state.owners[t.i] === p.id).length;
  const canTrade = state.phase === "playing";
  return `<div class="trade-player-row">
    <div class="trade-player-avatar">${avatarHTML(p, 4, seed)}</div>
    <div class="trade-player-info">
      <span class="t-label f13" style="color:${p.textColor}">${esc(p.name)}</span>
      <span class="t-micro ink-3 trade-player-detail">$${displayCash(p)} · ${deedCount} DEED${deedCount === 1 ? "" : "S"}</span>
    </div>
    <button class="btn-dark" data-trade="${p.id}" ${canTrade ? "" : "disabled"}><span class="t-label f11">TRADE</span></button>
  </div>`;
}

function financeStatusTone(loan: Loan) {
  if (loan?.status === "defaulted") return "red";
  return "g300";
}

function financeStatusText(loan: Loan) {
  if (!loan) return "NO DEBT";
  return String(loan.status).toUpperCase();
}

function financeMetricCellHTML([label, value]: Metric) {
  return `<div><span class="t-micro ink-3">${label}</span><strong class="t-label f12 g100">${esc(String(value))}</strong></div>`;
}

function financeMetricsBlock(loanMetrics: readonly Metric[]) {
  if (!loanMetrics.length) return "";
  return `<div class="finance-bank-metrics">${loanMetrics.map(financeMetricCellHTML).join("")}</div>`;
}

function financeActionsBlock(loanAction: string) {
  if (!loanAction) return "";
  return `<div class="finance-bank-actions">${loanAction}</div>`;
}

function repayActionHTML(loan: RailBankLoan, disabled: boolean) {
  const remaining = Math.max(1, Math.floor(Number(loan.remaining) || 1));
  const flag = disabled ? "disabled" : "";
  return `<div class="finance-repay-controls"><label class="t-micro ink-3" for="bank-repay-amount">AMOUNT TO REPAY</label><input class="field finance-repay-input" id="bank-repay-amount" data-bank-repay-amount type="number" min="1" max="${remaining}" step="1" value="${remaining}" inputmode="numeric" ${flag} aria-label="Amount to repay on bank loan"><button class="cta-red finance-bank-action" type="button" data-bank-action="repay" ${flag}><span class="cta-text cta-text-sm">REPAY</span></button></div>`;
}

function takeActionHTML(offer: RailCreditOffer, disabled: boolean) {
  const amount = Number(offer.principal || 0).toLocaleString();
  const flag = disabled ? "disabled" : "";
  return `<button class="cta-red finance-bank-action" type="button" data-bank-offer-open aria-haspopup="dialog" aria-controls="bank-loan-modal" ${flag}><span class="cta-text cta-text-sm">REVIEW $${amount} CREDIT</span></button>`;
}

function bankLoanActionHTML(loan: Loan, offer: Offer, disabled: boolean) {
  if (loan && ["active", "due"].includes(loan.status)) return repayActionHTML(loan, disabled);
  if (state.settings.bankLoans === true && offer?.available) return takeActionHTML(offer, disabled);
  if (!loan && offer?.reason) return `<p class="t-body ink-2 finance-bank-unavailable" data-bank-offer-reason>${esc(offer.reason)}</p>`;
  return "";
}

function activeLoanMetrics(loan: RailBankLoan): readonly Metric[] {
  const remaining = `$${Number(loan.remaining || 0).toLocaleString()}`;
  const dueRound = loan.dueRound || "-";
  const collateral = loan.collateralName || "NONE";
  return [["STATUS", String(loan.status).toUpperCase()], ["REMAINING", remaining], ["DUE ROUND", dueRound], ["COLLATERAL", collateral]];
}

function offerMetrics(offer: RailCreditOffer): readonly Metric[] {
  const advance = `$${Number(offer.principal || 0).toLocaleString()}`;
  const totalDue = `$${Number(offer.totalDue || 0).toLocaleString()}`;
  const collateral = offer.collateralName || "NONE";
  const interestRate = Number(offer.principal) > 0 ? `${(Number(offer.premium || 0) / Number(offer.principal) * 100).toFixed(0)}%` : "-";
  return [["ADVANCE", advance], ["INTEREST", `$${Number(offer.premium || 0).toLocaleString()} · ${interestRate}`], ["TOTAL DUE", totalDue], ["DUE ROUND", offer.dueRound ?? "-"], ["CURE ROUND", offer.cureRound ?? "-"], ["SEVERITY", String(offer.severity || "-").toUpperCase()], ["COLLATERAL", collateral]];
}

function bankLoanMetrics(loan: Loan, offer: Offer) {
  if (loan) return activeLoanMetrics(loan);
  if (offer?.available) return offerMetrics(offer);
  return [];
}

function paidLoanCopy(loan: RailBankLoan) {
  const paidRound = loan.paidRound || "-";
  return `PAID IN ROUND ${paidRound} · You may qualify for emergency credit again when cash is low.`;
}

function bankOfferCopy(offer: Offer) {
  if (offer?.available) return "Emergency liquidity is available. Read every term before accepting.";
  const reason = offer?.reason;
  if (reason) return reason;
  return "Bank credit is unavailable right now.";
}

function bankLoanCopy(loan: Loan, offer: Offer) {
  if (!loan) return offer?.available ? bankOfferCopy(offer) : "Emergency credit is unavailable right now.";
  if (loan.status === "defaulted") return "DEFAULTED · The bank has closed this credit line for the rest of the round.";
  if (loan.status === "paid") return paidLoanCopy(loan);
  return `Repay before round ${loan.dueRound}. The cure window ends after round ${loan.cureRound}.`;
}

function financeBankHeadHTML(loan: Loan) {
  return '<div><div class="t-micro g400">BANK CREDIT · LIVE</div><h3 class="t-section g100" id="bank-credit-heading">Emergency liquidity</h3></div><span class="t-micro ' + financeStatusTone(loan) + '">' + financeStatusText(loan) + '</span>';
}

function railFinanceBodyHTML() {
  const me = state.players[0];
  const loan = me?.bankLoan;
  const offer = me?.bankLoanOffer;
  if (state.settings.bankLoans === false && !loan && !offer) return "";
  const loanCopy = [bankLoanCopy(loan, offer), collateralCreditSummary(loan || offer)].filter(Boolean).join(" ");
  const bankActionDisabled = state.phase !== "playing" || state.turnIndex !== 0;
  const loanAction = bankLoanActionHTML(loan, offer, bankActionDisabled);
  const loanMetrics = bankLoanMetrics(loan, offer);
  return '<details class="finance-bank panel noise"' + (state.financeBankOpen ? ' open' : '') + '><summary class="finance-bank-head">' + financeBankHeadHTML(loan) + '</summary>' + financeMetricsBlock(loanMetrics) + '<p class="t-body ink-2 finance-bank-copy">' + esc(loanCopy) + '</p>' + financeActionsBlock(loanAction) + '<p class="t-micro ink-3 finance-bank-note">Predatory terms are fixed at acceptance. The bank never negotiates.</p></details>';
}

function casinoResultCopy(last?: CasinoResult | null) {
  if (!last) return "NO SPIN YET · THE HOUSE EDGE IS VISIBLE";
  const color = String(last.resultColor || "").toUpperCase();
  const pocket = Number(last.pocket || 0);
  const net = Number(last.net || 0);
  const sign = Number(last.net) >= 0 ? "+" : "";
  return "LAST SPIN · " + color + " " + pocket + " · " + sign + formatMoney(net);
}

const CASINO_OFF_HTML = '<section class="economy-empty panel noise"><img src="/assets/casino-wheel.svg" alt="" width="40" height="40"><span class="t-micro g400">OPTIONAL TABLE ADD-ON</span><strong class="t-label f13 g100">CASINO ACCESS IS OFF</strong><p class="t-body ink-2">The host can enable virtual-money European roulette before the round begins.</p></section>';

function railCasinoBodyHTML() {
  const casino = state.economy?.casino || {};
  if (!casino.enabled) return CASINO_OFF_HTML;
  const last = casino.lastResult;
  const resultCopy = casinoResultCopy(last);
  return `<section class="economy-surface casino-surface" aria-labelledby="casino-heading"><div class="economy-surface-head"><img src="/assets/casino-wheel.svg" alt="" width="32" height="32"><div><span class="t-micro g400">EUROPEAN WHEEL · SERVER SETTLED</span><h3 class="t-section g100" id="casino-heading">Place a bet</h3></div></div><div class="casino-odds" aria-label="Roulette odds"><span><strong>RED</strong><small>18 / 37 · 1:1</small></span><span><strong>BLACK</strong><small>18 / 37 · 1:1</small></span><span><strong class="green">GREEN 0</strong><small>1 / 37 · 35:1</small></span></div><button class="btn-dark casino-desk-open" type="button" data-casino-desk aria-haspopup="dialog" aria-controls="casino-modal"><span class="t-label f11">OPEN CASINO DESK</span></button><div class="economy-result" aria-live="polite">${resultCopy}</div><p class="t-micro ink-3 economy-note">Stakes come from your in-game cash. Loan-backed cash cannot enter the casino. Bets open in the Casino Desk.</p></section>`;
}

const MARKET_OFF_HTML = '<section class="economy-empty panel noise"><img src="/assets/market-chart.svg" alt="" width="40" height="40"><span class="t-micro g400">OPTIONAL TABLE ADD-ON</span><strong class="t-label f13 g100">MARKET ACCESS IS OFF</strong><p class="t-body ink-2">The host can enable fictional sector indexes before the round begins.</p></section>';

function pnlSign(pnl: number) {
  if (pnl >= 0) return "+";
  return "";
}

function marketRowHTML(id: MarketInstrument, label: string, quotes: RailQuotes, positions: RailPositions) {
  const quote = Number(quotes[id] || 100);
  const position = positions[id] || {};
  const pnl = Number(position.realizedPnl || 0);
  return '<div class="market-row"><div><strong class="t-label f11 g100">' + label + '</strong><span class="t-micro ink-3">' + Number(position.quantity || 0) + ' UNITS · ' + pnlSign(pnl) + formatMoney(pnl) + ' REALIZED</span></div><strong class="t-label f13 g300">' + formatMoney(quote) + '</strong></div>';
}

function marketRowsHTML(market: RailMarket) {
  const quotes = market.quotes || {};
  const positions = market.positions || state.players[0]?.marketPositions || {};
  return (Object.keys(MARKET_LABELS) as MarketInstrument[]).map(id => marketRowHTML(id, MARKET_LABELS[id], quotes, positions)).join("");
}

function marketRound(market: RailMarket) {
  return Number(market.round || 0);
}

function marketRiskSummaryHTML(market: RailMarket) {
  const margin = market.margin || {};
  const shortQuantity = Object.values(market.shorts?.positions || {})
    .reduce((sum, position) => sum + Math.max(0, Math.floor(Number(position?.quantity) || 0)), 0);
  const openOptions = (market.options || []).filter(option => option.status === "open").length;
  return `<div class="market-risk-strip" aria-label="Market obligations"><div><span class="t-micro ink-3">MARGIN</span><strong class="t-label f11 g100">${formatMoney(margin.balance)}</strong><span class="t-micro ink-3">MAINT ${formatMoney(margin.maintenance)}</span></div><div><span class="t-micro ink-3">RESERVED</span><strong class="t-label f11 g300">${formatMoney(market.shorts?.reservedCash)}</strong><span class="t-micro ink-3">CASH HELD</span></div><div><span class="t-micro ink-3">SHORTS</span><strong class="t-label f11 g100">${shortQuantity}</strong><span class="t-micro ink-3">UNITS OPEN</span></div><div><span class="t-micro ink-3">OPTIONS</span><strong class="t-label f11 g100">${openOptions}</strong><span class="t-micro ink-3">POSITIONS OPEN</span></div></div>`;
}

function railMarketBodyHTML() {
  const market = state.economy?.market || {};
  if (!market.enabled) return MARKET_OFF_HTML;
  const rows = marketRowsHTML(market);
  const complexity = String(market.complexity || "basic").toUpperCase();
  const expansion = complexity === "BASIC"
    ? "No leverage, shorting, or derivatives."
    : `COMPLEXITY ${complexity} · obligations are fully disclosed and collateralized.`;
  return `<section class="economy-surface market-surface" aria-labelledby="market-heading"><div class="economy-surface-head"><img src="/assets/market-chart.svg" alt="" width="32" height="32"><div><span class="t-micro g400">FICTIONAL EXCHANGE · ROUND ${marketRound(market)}</span><h3 class="t-section g100" id="market-heading">Sector indexes</h3></div><span class="t-micro g300">${complexity}</span></div>${marketRiskSummaryHTML(market)}<button class="btn-dark market-desk-open" type="button" data-market-desk aria-haspopup="dialog" aria-controls="market-modal"><span class="t-label f11">OPEN MARKET DESK · 11 INDEXES</span></button><div class="market-list thin-scroll" aria-label="Shared sector index quotes">${rows}</div><p class="t-micro ink-3 economy-note">Sector names are display labels, not deed ownership. Round drift and global events move all shared quotes; your orders affect only your holdings and P&amp;L. ${expansion} Select an index, review its chart, and place orders in the Market Desk.</p></section>`;
}

const LEGACY_RAIL_TABS: Readonly<Partial<Record<string, RailTab>>> = {
  deeds: "holdings",
  trade: "deals",
  finance: "deals",
  log: "holdings",
  casino: "activity",
  market: "activity",
};

function normalizeRailTab(value?: string): RailTab {
  const next = value && (LEGACY_RAIL_TABS[value] || value);
  return next === "deals" || next === "activity" ? next : "holdings";
}

function normalizeDealsFilter(value?: string): DealsFilter {
  return value === "active" || value === "outgoing" ? value : "needs-you";
}

function normalizeActivityMode(value?: string): ActivityMode {
  return value === "predictions" || value === "casino" ? value : "indexes";
}

function itemEntriesForPlayer(player?: RailPlayer): readonly RailItem[] {
  const source = player?.items;
  if (Array.isArray(source)) return source.filter((item: RailItem | null): item is RailItem => !!item && typeof item === "object");
  if (!source || typeof source !== "object") return [];
  return Object.entries(source).map(([itemId, item]) => ({ itemId, ...(item || {}) }));
}

function itemCountForPlayer(player?: RailPlayer) {
  return itemEntriesForPlayer(player).reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.quantity) || 0)), 0);
}

function walletLineHTML(player?: RailPlayer) {
  const items = itemCountForPlayer(player);
  const itemsButton = items > 0
    ? `<button class="btn-dark rail-mini-btn" type="button" data-wallet-open="items" aria-haspopup="dialog" aria-controls="wallet-modal"><span class="t-label f11">ITEMS ${items}</span></button>`
    : "";
  return `<div class="rail-wallet"><div class="rail-wallet-cash"><span class="t-micro ink-3">CASH</span><strong class="t-label f13 g100 numeric">$${displayCash(player)}</strong></div><div class="rail-wallet-actions">${itemsButton}<button class="btn-dark rail-mini-btn" type="button" data-wallet-open="account" aria-haspopup="dialog" aria-controls="wallet-modal"><span class="t-label f11">WALLET</span></button></div></div>`;
}

function possibleTrades() {
  if (!state.settings.trading || state.phase !== "playing") return [];
  return state.players.filter(player => player.id !== "p1" && !player.bankrupt);
}

function tradeChipsHTML() {
  const others = possibleTrades();
  if (!others.length) return "";
  const chips = others.map(player => `<button class="trade-chip" type="button" data-trade="${esc(player.id)}" aria-label="Trade with ${esc(player.name)}"><span class="trade-chip-av">${avatarHTML(player, 2, state.players.indexOf(player))}</span><span class="t-label f11" style="color:${player.textColor}">${esc(player.name)}</span></button>`).join("");
  return `<section class="rail-section rail-trade" aria-labelledby="rail-trade-heading"><div class="rail-section-head"><span class="t-micro g400" id="rail-trade-heading">TRADE WITH</span></div><div class="trade-chip-row">${chips}</div></section>`;
}

function sortedDeeds(owned: readonly DeedTile[]) {
  return [...owned].sort((a, b) => Number(b.price || 0) - Number(a.price || 0) || a.i - b.i);
}

function propertyListHTML(owned: readonly DeedTile[]) {
  const head = `<div class="rail-section-head"><span class="t-micro g400" id="holdings-deeds-heading">MY PROPERTIES</span><span class="t-micro ink-3">${owned.length}</span></div>`;
  if (!owned.length) return `<section class="rail-section holdings-deeds" aria-labelledby="holdings-deeds-heading">${head}<p class="t-body right-rail-empty">NO PROPERTIES YET. LAND ON A VACANT LOT AND BUY IT.</p></section>`;
  const rows = sortedDeeds(owned).map(tile => propertyRowHTML(tile, { showRent: false })).join("");
  return `<section class="rail-section holdings-deeds" aria-labelledby="holdings-deeds-heading">${head}<div class="prop-list">${rows}</div></section>`;
}

function railHoldingsBodyHTML(owned: readonly DeedTile[]) {
  const player = state.players[0];
  return walletLineHTML(player) + tradeChipsHTML() + propertyListHTML(owned);
}

function holdingsProjection(owned: readonly DeedTile[]): HoldingsModel {
  const player = state.players[0];
  return {
    cash: `$${displayCash(player)}`,
    itemQuantity: itemCountForPlayer(player),
    tradePartners: possibleTrades().map(partner => ({
      id: partner.id, name: partner.name, textColor: partner.textColor,
      avatar: avatarFaceView(partner, 2, state.players.indexOf(partner)),
    })),
    deeds: sortedDeeds(owned).map(tile => propertyRowView(tile, { showRent: false })),
  };
}

function holdingsHost(rail: HTMLElement | null) {
  return rail?.querySelector<HTMLElement>("#react-holdings");
}

function renderReactHoldings(rail: HTMLElement | null, owned: readonly DeedTile[]) {
  if (!rail || !hasClientRenderer("holdings")) return false;
  let mount = holdingsHost(rail);
  if (!mount) {
    mount = document.createElement("div");
    mount.id = "react-holdings";
    mount.style.display = "contents";
    rail.replaceChildren(mount);
  }
  return renderHoldingsSlot("holdings", mount, holdingsProjection(owned));
}

function releaseReactHoldings(rail: HTMLElement | null) {
  const mount = hasClientRenderer("holdings") && holdingsHost(rail);
  if (!mount) return;
  // Deals, Activity, and spectator continue to own their original DOM.
  // Unmount before those renderers replace the right-rail contents.
  renderHoldingsSlot("holdings", mount, null);
  mount.remove();
}

function dealsFilterHTML() {
  const current = normalizeDealsFilter(state.dealsFilter);
  return `<div class="deals-filter-bar" role="tablist" aria-label="Deal views"><button class="deals-filter${current === "needs-you" ? " is-active" : ""}" id="deals-filter-needs-you" type="button" role="tab" aria-selected="${current === "needs-you"}" aria-controls="deals-panel" data-deals-filter="needs-you"><span class="t-label f11">NEEDS YOU</span></button><button class="deals-filter${current === "active" ? " is-active" : ""}" id="deals-filter-active" type="button" role="tab" aria-selected="${current === "active"}" aria-controls="deals-panel" data-deals-filter="active"><span class="t-label f11">ACTIVE</span></button><button class="deals-filter${current === "outgoing" ? " is-active" : ""}" id="deals-filter-outgoing" type="button" role="tab" aria-selected="${current === "outgoing"}" aria-controls="deals-panel" data-deals-filter="outgoing"><span class="t-label f11">OUTGOING</span></button></div>`;
}

function dealsPlayerDirectoryHTML(filter: DealsFilter) {
  if (filter !== "needs-you") return "";
  if (!state.settings.trading) return `<section class="rail-section deals-directory"><span class="t-micro ink-3">PLAYER DEALS</span><p class="t-body ink-3 right-rail-empty">TRADING IS OFF FOR THIS ROUND.</p></section>`;
  const others = state.players.filter((player) => player.id !== "p1");
  if (!others.length) return `<section class="rail-section deals-directory"><span class="t-micro ink-3">PLAYER DEALS</span><p class="t-body ink-3 right-rail-empty">NO OTHER PLAYERS AT THE TABLE.</p></section>`;
  const rows = others.map((player) => tradePlayerRowHTML(player, state.players.indexOf(player))).join("");
  return `<section class="rail-section deals-directory" aria-labelledby="deals-directory-heading"><div class="rail-section-head"><span class="t-micro g400" id="deals-directory-heading">PLAYER DEALS</span><span class="t-micro ink-3">${others.length} AVAILABLE</span></div><div class="deals-player-list">${rows}</div></section>`;
}

function railDealsBodyHTML() {
  const filter = normalizeDealsFilter(state.dealsFilter);
  state.dealsFilter = filter;
  const contractHTML = playerContractRailHTML(filter);
  const bankHTML = filter === "outgoing" ? "" : railFinanceBodyHTML();
  return `<div class="deals-surface" id="deals-panel" role="tabpanel" aria-labelledby="deals-filter-${filter}">${dealsFilterHTML()}${dealsPlayerDirectoryHTML(filter)}${contractHTML}${bankHTML}<p class="t-micro ink-3 deals-note">Close any detail view to keep the deal pending. Only an explicit action changes the ledger.</p></div>`;
}

function activityModeTabsHTML() {
  const current = normalizeActivityMode(state.activityMode);
  const tabs = [["indexes", "INDEXES"], ["predictions", "PREDICTIONS"], ["casino", "CASINO"]];
  return `<div class="activity-mode-tabs" role="tablist" aria-label="Activity views">${tabs.map(([id, label]) => `<button class="activity-mode-tab${current === id ? " is-active" : ""}" id="activity-mode-${id}" type="button" role="tab" aria-selected="${current === id}" aria-controls="activity-mode-panel-${id}" data-activity-mode="${id}"><span class="t-label f11">${label}</span></button>`).join("")}</div>`;
}

function railPredictionsBodyHTML() {
  const predictions = Array.isArray(state.economy?.predictions) ? state.economy.predictions : [];
  if (!predictions.length) return `<section class="economy-empty panel noise"><img src="/assets/market-chart.svg" alt="" width="40" height="40"><span class="t-micro g400">OPTIONAL TABLE ADD-ON</span><strong class="t-label f13 g100">PREDICTIONS ARE QUIET</strong><p class="t-body ink-2">No fictional prediction tickets are open for this round. Locked outcomes are settled by the server.</p></section>`;
  const rows = predictions.slice(0, 20).map((prediction) => `<div class="prediction-summary-row"><div><strong class="t-label f11 g100">${esc(prediction.title || prediction.market || "PREDICTION")}</strong><span class="t-micro ink-3">${esc(String(prediction.status || "OPEN").toUpperCase())} · LOCK R${Number(prediction.lockRound || 0)}</span></div><span class="t-label f12 g300">$${Number(prediction.stake || 0).toLocaleString()}</span></div>`).join("");
  return `<section class="economy-surface prediction-surface"><div class="economy-surface-head"><img src="/assets/market-chart.svg" alt="" width="32" height="32"><div><span class="t-micro g400">FICTIONAL TICKETS · SERVER SETTLED</span><h3 class="t-section g100">Predictions</h3></div></div><div class="prediction-list thin-scroll">${rows}</div><p class="t-micro ink-3 economy-note">Virtual board cash only. Odds, fees, lock round, and maximum profit are shown before confirmation.</p></section>`;
}

function railActivityBodyHTML() {
  const mode = normalizeActivityMode(state.activityMode);
  state.activityMode = mode;
  let content = railMarketBodyHTML();
  if (mode === "predictions") content = railPredictionsBodyHTML();
  if (mode === "casino") content = railCasinoBodyHTML();
  const status = state.economySnapshotStatus === "stale"
    ? `<p class="t-micro red activity-data-status" role="status" aria-live="polite">ACTIVITY DATA STALE · RECONNECTING…</p>`
    : state.economySnapshotStatus === "fresh"
      ? `<p class="t-micro ink-3 activity-data-status" role="status" aria-live="polite">ACTIVITY DATA VERIFIED</p>`
      : "";
  return `<div class="activity-surface">${activityModeTabsHTML()}${status}<div class="activity-mode-content" id="activity-mode-panel-${mode}" role="tabpanel" aria-labelledby="activity-mode-${mode}">${content}</div></div>`;
}

function spectatorRailHTML(player?: RailPlayer) {
  const name = esc(player?.name || "PLAYER");
  return `<section class="spectator-rail panel noise" aria-labelledby="spectator-rail-heading"><div class="spectator-rail-kicker t-micro g400">ROUND OBSERVER</div><h3 class="t-section g100" id="spectator-rail-heading">SPECTATOR MODE</h3><p class="t-body ink-2">${name}, you are out of the turn order. The board, public ledger, chat, log, and event headlines remain visible.</p><p class="t-micro ink-3">No rolls, purchases, trades, loans, auctions, or market actions are available.</p><button class="btn-dark" type="button" data-spectator-leave><span class="t-label f11">LEAVE TABLE</span></button></section>`;
}

function renderRailBody(tab: RailTab, owned: readonly DeedTile[]) {
  const body = $("#right-rail-body");
  if (tab !== "holdings") releaseReactHoldings(body);
  if (tab === "deals") {
    setHtml(body, railDealsBodyHTML());
    hydrateSprites();
    return;
  }
  if (tab === "activity") {
    setHtml(body, railActivityBodyHTML());
    return;
  }
  if (!renderReactHoldings(body, owned)) {
    setHtml(body, railHoldingsBodyHTML(owned));
    hydrateSprites();
  }
}

function railTitleText(tab: RailTab) {
  if (tab === "deals") return "Deals";
  if (tab === "activity") return "Activity";
  return "Holdings";
}

function casinoCountText() {
  if (state.economy?.casino?.enabled) return "VIRTUAL MONEY";
  return "OFF";
}

function marketCountText() {
  if (state.economy?.market?.enabled) return "ROUND INDEX";
  return "OFF";
}

function dealsCountText() {
  const localId = state.players[0]?.serverId;
  const trade = state.pendingTrade;
  const pendingTrade = trade && trade.toPlayerId === localId;
  const activeContracts = Array.isArray(state.playerContracts?.active) ? state.playerContracts.active : [];
  const due = activeContracts.filter(contract => contract.status === "due" && contract.toPlayerId === localId).length;
  const needs = (state.playerContractOffer ? 1 : 0) + (pendingTrade ? 1 : 0) + due;
  return needs + " NEED YOU · " + activeContracts.length + " ACTIVE";
}

function activityCountText() {
  const mode = normalizeActivityMode(state.activityMode);
  if (mode === "casino") return casinoCountText();
  if (mode === "predictions") return `${Array.isArray(state.economy?.predictions) ? state.economy.predictions.length : 0} TICKETS`;
  return marketCountText();
}

function railCountText(tab: RailTab, owned: readonly DeedTile[]) {
  if (tab === "deals") return dealsCountText();
  if (tab === "activity") return activityCountText();
  return `${owned.length} DEEDS · ${itemCountForPlayer(state.players[0])} ITEMS`;
}

function renderRailHeader(tab: RailTab, owned: readonly DeedTile[]) {
  const title = $("#right-rail-title");
  if (title) setText(title, railTitleText(tab));
  setText($("#right-rail-count"), railCountText(tab, owned));
  document.querySelectorAll<HTMLElement>(".tab").forEach((tb) => {
    const selected = tb.dataset.tab === tab;
    tb.classList.toggle("is-active", selected);
    tb.setAttribute("aria-selected", String(selected));
  });
  $("#right-rail-body")?.setAttribute("aria-labelledby", `tab-${tab}`);
}

export function renderRightRail() {
  const owned = TILES.filter((t) => state.owners[t.i] === "p1");
  const tab = normalizeRailTab(state.tab);
  state.tab = tab;
  renderRailHeader(tab, owned);
  if (state.players[0]?.spectating || (state.players[0]?.bankrupt && !state.players[0]?.bot)) {
    const body = $("#right-rail-body");
    releaseReactHoldings(body);
    if (body) setHtml(body, spectatorRailHTML(state.players[0]));
    return;
  }
  renderRailBody(tab, owned);
}

function outgoingContract(pending: RailDeal, localServerId: RailSeatId) {
  if (!pending) return null;
  const contractDepth = Math.max(0, Math.floor(Number(pending.counterDepth) || 0));
  const lastProposerId = contractDepth % 2 === 0 ? pending.fromPlayerId : pending.toPlayerId;
  if (lastProposerId === localServerId) return pending;
  return null;
}

function contractContext(): RailContractContext {
  const pending = state.playerContracts?.pending;
  const localServerId = state.players[0]?.serverId;
  return {
    offer: state.playerContractOffer,
    outgoing: outgoingContract(pending, localServerId),
    active: state.playerContracts?.active || [],
    localServerId,
  };
}

function contractOfferHybridHTML(offer: FinanceContract) {
  if (offer.kind !== "hybrid") return "";
  const tile = TILES[Number(offer.propertyIndex)];
  const deed = tile ? " · " + tile.name : "";
  return " · CONVERTS " + Number(offer.conversionShare || 0) + "%" + deed;
}

function contractCounterpartyName(offer: FinanceContract, localServerId: RailSeatId) {
  if (localServerId == null) return "PLAYER";
  // A counteroffer does not swap the economic lender and borrower IDs.
  const viewerIsLender = offer.fromPlayerId === localServerId;
  if (!viewerIsLender && offer.toPlayerId !== localServerId) return "PLAYER";
  const otherId = viewerIsLender ? offer.toPlayerId : offer.fromPlayerId;
  const projectedName = viewerIsLender ? offer.toPlayerName : offer.fromPlayerName;
  if (projectedName) return projectedName;
  if (otherId == null) return "PLAYER";
  return state.players.find(player => player.serverId === otherId)?.name || "PLAYER";
}

function contractOfferBlockHTML(offer: RailDeal, localServerId: RailSeatId) {
  if (!offer) return "";
  const interest = ["loan", "hybrid"].includes(offer.kind || "loan") ? ' · ' + Number(offer.premiumRate || 0) + '% TOTAL INTEREST' : "";
  return '<button class="player-contract-offer deal-collapsed" type="button" data-deal-view="contract:' + esc(offer.id) + '"><strong class="t-label f12 g100">' + esc(contractLabel(offer).toUpperCase()) + ' FROM ' + esc(contractCounterpartyName(offer, localServerId)) + '</strong><span class="t-micro ink-3">$' + Number(offer.amount || 0).toLocaleString() + ' ADVANCE' + interest + ' · ' + Number(offer.durationRounds || 0) + ' ROUNDS' + esc(contractOfferHybridHTML(offer)) + '</span><span class="t-micro g400">' + esc(contractOfferRailActionCopy(offer, localServerId ?? null)) + '</span></button>';
}

function contractOutgoingBlockHTML(outgoing: RailDeal, localServerId: RailSeatId) {
  if (!outgoing) return "";
  return '<button class="player-contract-offer is-outgoing deal-collapsed" type="button" data-deal-view="contract:' + esc(outgoing.id) + '"><strong class="t-label f12 g100">CONTRACT SENT TO ' + esc(contractCounterpartyName(outgoing, localServerId)) + '</strong><span class="t-micro ink-3">' + esc(contractLabel(outgoing).toUpperCase()) + ' · AWAITING REVIEW</span><span class="t-micro g400">' + esc(contractOfferRailActionCopy(outgoing, localServerId ?? null)) + '</span></button>';
}

function tradeRailPresentation(trade: NonNullable<Trade>, outgoing: boolean) {
  const other = outgoing ? trade.toPlayerName : trade.fromPlayerName;
  const cash = Number(outgoing ? trade.giveCash : trade.requestCash) || 0;
  const deeds = (outgoing ? trade.givePropertyIndexes : trade.requestPropertyIndexes) || [];
  const headline = `$${cash.toLocaleString()} CASH · ${deeds.length} DEED${deeds.length === 1 ? "" : "S"}`;
  return { other: other || "PLAYER", headline };
}

const TRADE_OFFER_COPY = {
  outgoing: { cssClass: "is-outgoing", direction: "TO ", status: "AWAITING REVIEW", action: "ADJUST OR CANCEL" },
  incoming: { cssClass: "", direction: "FROM ", status: "NEEDS YOU", action: "ACCEPT OR NEGOTIATE" },
} as const;

function tradeRailBlockHTML(trade: Trade, localServerId: RailSeatId) {
  if (!trade) return "";
  const outgoing = trade.fromPlayerId === localServerId;
  const copy = outgoing ? TRADE_OFFER_COPY.outgoing : TRADE_OFFER_COPY.incoming;
  const { other, headline } = tradeRailPresentation(trade, outgoing);
  return '<button class="player-contract-offer deal-collapsed ' + copy.cssClass + '" type="button" data-deal-view="trade:' + esc(trade.id) + '"><strong class="t-label f12 g100">TRADE ' + copy.direction + esc(other) + '</strong><span class="t-micro ink-3">' + esc(headline) + ' · ' + copy.status + '</span><span class="t-micro g400">VIEW DEAL · ' + copy.action + '</span></button>';
}

function contractHybridDetailHTML(contract: FinanceContract) {
  if (contract.status === "converted") {
    return Number(contract.conversionShare || 0) + "% EQUITY · CONVERTED";
  }
  const remaining = Number(contract.remaining || 0).toLocaleString();
  const dueRound = Number(contract.dueRound || 0);
  const conversion = Number(contract.conversionShare || 0);
  return "$" + remaining + " REMAINING · DUE R" + dueRound + " · CONVERTS " + conversion + "%";
}

// Third-party rows are redacted server-side (no amounts), so they render a
// neutral status line, not garbage zeros.
function contractDetailRedacted(contract: FinanceContract) {
  if (contract.remaining != null) return false;
  return contract.equityShare == null;
}

function contractRowDetailHTML(contract: FinanceContract) {
  if (contractDetailRedacted(contract)) {
    return String(contract.status || "active").toUpperCase() + " · PRIVATE TERMS";
  }
  if (contract.kind === "loan") {
    const remaining = Number(contract.remaining || 0).toLocaleString();
    const dueRound = Number(contract.dueRound || 0);
    return "$" + remaining + " REMAINING · DUE R" + dueRound;
  }
  if (contract.kind === "hybrid") return contractHybridDetailHTML(contract);
  return contractEquityDetailHTML(contract);
}

function contractEquityDetailHTML(contract: FinanceContract) {
  const share = Number(contract.equityShare || 0) + (isRentShare(contract) ? "% RENT SHARE" : "% LEGACY EQUITY");
  if (contract.expiresRound == null) return share;
  return share + (isRentShare(contract) ? " · EXPIRES AT START R" : " · EXPIRES R") + Number(contract.expiresRound);
}

function contractDebtKind(kind: FinanceContract["kind"]) {
  if (kind === "loan") return true;
  return kind === "hybrid";
}

function contractRepayableStatus(contract: FinanceContract) {
  if (contract.status === "active") return true;
  return contract.status === "due";
}

function contractRepayHTML(contract: FinanceContract, localServerId: RailSeatId) {
  if (!contractDebtKind(contract.kind)) return "";
  if (!contractRepayableStatus(contract)) return "";
  if (contract.toPlayerId !== localServerId) return "";
  const remaining = Math.max(1, Math.floor(Number(contract.remaining) || 1));
  return '<div class="contract-repay-controls"><label class="t-micro ink-3" for="contract-repay-' + esc(contract.id) + '">AMOUNT</label><input class="field contract-repay-input" id="contract-repay-' + esc(contract.id) + '" data-contract-repay-amount type="number" min="1" max="' + remaining + '" step="1" value="' + remaining + '" inputmode="numeric" aria-label="Amount to repay on player contract"><button class="btn-dark" type="button" data-player-contract-repay="' + esc(contract.id) + '"><span class="t-label f11">REPAY</span></button></div>';
}

function contractRowHTML(contract: FinanceContract, localServerId: RailSeatId) {
  const kind = esc(contractLabel(contract).toUpperCase());
  const from = esc(contract.fromPlayerName || "PLAYER");
  const to = esc(contract.toPlayerName || "PLAYER");
  const detail = contractRowDetailHTML(contract);
  return '<div class="player-contract-row"><div><strong class="t-label f11 g100">' + kind + ' · ' + from + ' → ' + to + '</strong><span class="t-micro ink-3">' + detail + '</span></div>' + contractRepayHTML(contract, localServerId) + '<button class="btn-dark" type="button" data-finance-view="' + esc(contract.id) + '"><span class="t-label f11">VIEW</span></button></div>';
}

function isMyDueDebt(contract: FinanceContract, localServerId: RailSeatId) {
  if (contract.status !== "due") return false;
  if (contract.toPlayerId !== localServerId) return false;
  return true;
}

function financeMyDueDebts(active: readonly FinanceContract[], localServerId: RailSeatId) {
  return active.filter((contract) => isMyDueDebt(contract, localServerId));
}

function financeNeedsCount(offer: RailDeal, dueDebts: readonly FinanceContract[], trade: Trade) {
  return (offer ? 1 : 0) + dueDebts.length + (trade ? 1 : 0);
}

function financeHeaderHTML(offer: RailDeal, dueDebts: readonly FinanceContract[], active: readonly FinanceContract[], trade: Trade) {
  const needs = financeNeedsCount(offer, dueDebts, trade);
  const live = active.length;
  return '<div class="finance-status"><span class="t-micro ink-3">DEALS</span><span class="t-label f11 g-muted">' + needs + ' NEED YOU · ' + live + ' ACTIVE</span></div>';
}

function byCureRound(a: FinanceContract, b: FinanceContract) {
  return Number(a.cureRound || 0) - Number(b.cureRound || 0);
}

function financeSortedDueDebts(dueDebts: readonly FinanceContract[]) {
  return [...dueDebts].sort(byCureRound);
}

function financeNeedsRowsHTML(dueDebts: readonly FinanceContract[], localServerId: RailSeatId) {
  return financeSortedDueDebts(dueDebts).map((contract) => contractRowHTML(contract, localServerId)).join("");
}

function financeNeedsEmpty(offerHTML: string, rowsHTML: string) {
  if (offerHTML) return false;
  if (rowsHTML) return false;
  return true;
}

function financeNeedsZoneHTML(offer: RailDeal, dueDebts: readonly FinanceContract[], localServerId: RailSeatId) {
  const offerHTML = contractOfferBlockHTML(offer, localServerId);
  const rowsHTML = financeNeedsRowsHTML(dueDebts, localServerId);
  if (financeNeedsEmpty(offerHTML, rowsHTML)) return '<div class="player-contract-active"><span class="t-micro g400">NEEDS YOU</span><span class="t-micro ink-3">Nothing needs you.</span></div>';
  return '<div class="player-contract-active"><span class="t-micro g400">NEEDS YOU</span>' + offerHTML + rowsHTML + '</div>';
}

function isOwedByYou(contract: FinanceContract, localServerId: RailSeatId) {
  if (!contractDebtKind(contract.kind)) return false;
  if (contract.toPlayerId !== localServerId) return false;
  return true;
}

function isOwedToYou(contract: FinanceContract, localServerId: RailSeatId) {
  if (contract.fromPlayerId !== localServerId) return false;
  return true;
}

function financeOwedByRowsHTML(active: readonly FinanceContract[], localServerId: RailSeatId) {
  return active.filter((contract) => isOwedByYou(contract, localServerId)).map((contract) => contractRowHTML(contract, localServerId)).join("");
}

function financeOwedToRowsHTML(active: readonly FinanceContract[], localServerId: RailSeatId) {
  return active.filter((contract) => isOwedToYou(contract, localServerId)).map((contract) => contractRowHTML(contract, localServerId)).join("");
}

function isMyEquityHolder(holderId: string, localServerId: RailSeatId) {
  if (holderId === localServerId) return true;
  const me = state.players[0];
  if (!me) return false;
  if (holderId === me.id) return true;
  return false;
}

function financeEquityEntries(localServerId: RailSeatId) {
  const found: EquityEntry[] = [];
  const tiles = state.serverTiles || [];
  for (const serverTile of tiles) {
    const shares = serverTile.equityShares || [];
    for (const entry of shares) {
      if (isMyEquityHolder(entry.holderId, localServerId)) found.push({ tile: serverTile, share: entry.share, contractId: entry.contractId, rentShareVersion: entry.rentShareVersion });
    }
  }
  return found;
}

function financeEquityTileName(serverTile: RailServerTile) {
  const tile = TILES[Number(serverTile.index)];
  if (tile) return tile.name;
  return "DEED";
}

function financeEquityViewHTML(entry: EquityEntry) {
  if (!entry.contractId) return "";
  return '<button class="btn-dark" type="button" data-finance-view="' + esc(entry.contractId) + '"><span class="t-label f11">VIEW</span></button>';
}

function financeEquityRowHTML(entry: EquityEntry) {
  const name = financeEquityTileName(entry.tile);
  const share = Number(entry.share || 0);
  const label = Number(entry.rentShareVersion) === 1 || isRentShare(state.playerContracts?.active?.find(contract => contract.id === entry.contractId)) ? "RENT SHARE HELD" : "LEGACY EQUITY HELD";
  return '<div class="player-contract-row"><div><strong class="t-label f11 g100">' + esc(name) + ' · ' + share + '%</strong><span class="t-micro ink-3">' + label + '</span></div>' + financeEquityViewHTML(entry) + '</div>';
}

function financeEquityRowsHTML(equityEntries: readonly EquityEntry[]) {
  return equityEntries.map(financeEquityRowHTML).join("");
}

function financeSubheadHTML(label: string) {
  return '<span class="t-micro g400">' + label + '</span>';
}

function financeOwedBySectionHTML(rowsHTML: string) {
  if (!rowsHTML) return "";
  return financeSubheadHTML("OWED BY YOU") + rowsHTML;
}

function financeOwedToSectionHTML(rowsHTML: string) {
  if (!rowsHTML) return "";
  return financeSubheadHTML("OWED TO YOU") + rowsHTML;
}

function financeEquitySectionHTML(rowsHTML: string) {
  if (!rowsHTML) return "";
  return financeSubheadHTML("YOUR SHARES") + rowsHTML;
}

function financeAwaitingSectionHTML(outgoingHTML: string) {
  if (!outgoingHTML) return "";
  return financeSubheadHTML("AWAITING THEM") + outgoingHTML;
}

function financePositionsGlobalEmpty(offer: RailDeal, outgoing: RailDeal, active: readonly FinanceContract[], equityRowsHTML: string) {
  if (offer) return false;
  if (outgoing) return false;
  if (active.length) return false;
  if (equityRowsHTML) return false;
  return true;
}

function financePositionsZoneHTML(ctx: RailContractContext, equityEntries: readonly EquityEntry[], includeOutgoing = true) {
  const owedBy = financeOwedByRowsHTML(ctx.active, ctx.localServerId);
  const owedTo = financeOwedToRowsHTML(ctx.active, ctx.localServerId);
  const equityRows = financeEquityRowsHTML(equityEntries);
  const outgoingHTML = includeOutgoing ? contractOutgoingBlockHTML(ctx.outgoing, ctx.localServerId) : "";
  const empty = includeOutgoing
    ? financePositionsGlobalEmpty(ctx.offer, ctx.outgoing, ctx.active, equityRows)
    : (!owedBy && !owedTo && !equityRows);
  if (empty) return '<div class="player-contract-active"><span class="t-micro g400">YOUR POSITIONS</span><span class="t-micro ink-3">No live deals. Send one when ready.</span></div>';
  return '<div class="player-contract-active"><span class="t-micro g400">YOUR POSITIONS</span>' + financeOwedBySectionHTML(owedBy) + financeOwedToSectionHTML(owedTo) + financeEquitySectionHTML(equityRows) + financeAwaitingSectionHTML(outgoingHTML) + '</div>';
}

function financeOutgoingZoneHTML(ctx: RailContractContext, trade: Trade) {
  const contractHTML = contractOutgoingBlockHTML(ctx.outgoing, ctx.localServerId);
  const tradeHTML = trade && trade.fromPlayerId === ctx.localServerId ? tradeRailBlockHTML(trade, ctx.localServerId) : "";
  if (!contractHTML && !tradeHTML) return '<div class="player-contract-active"><span class="t-micro g400">OUTGOING</span><span class="t-micro ink-3">No offers waiting for review.</span></div>';
  return '<div class="player-contract-active"><span class="t-micro g400">OUTGOING</span>' + (tradeHTML ? financeSubheadHTML("TRADE") + tradeHTML : "") + (contractHTML ? financeSubheadHTML("CONTRACT") + contractHTML : "") + '</div>';
}

function financeSendHTML() {
  if (!playerFinanceEnabled(state.settings)) return '<p class="t-micro ink-3">Enable Player Finance in the lobby to create new player loans or rent shares.</p>';
  return '<div class="finance-rail-actions"><button class="btn-dark" type="button" data-finance-open="loan"><span class="t-label f11">SEND A DEAL</span></button></div>';
}

function normalizeDirectTradeOffer(offer: RailTrade | null | undefined): Trade {
  if (!offer) return null;
  return {
    ...offer,
    fromPlayerId: offer.fromPlayerId || offer.from,
    toPlayerId: offer.toPlayerId || offer.to,
    givePropertyIndexes: offer.givePropertyIndexes || offer.giveDeeds || [],
    requestPropertyIndexes: offer.requestPropertyIndexes || offer.wantDeeds || [],
    requestCash: offer.requestCash ?? offer.wantCash ?? 0,
  };
}

function tradeIncludesViewer(trade: RailTrade, localServerId: RailSeatId) {
  return trade.fromPlayerId === localServerId || trade.toPlayerId === localServerId
    || trade.from === localServerId || trade.to === localServerId;
}

function railTradeForViewer(localServerId: RailSeatId): Trade {
  const incoming = (state.offers || []).find(offer =>
    offer?.id && (offer.toPlayerId === localServerId || offer.to === localServerId));
  const trade = state.pendingTrade || normalizeDirectTradeOffer(incoming);
  return trade && tradeIncludesViewer(trade, localServerId) ? trade : null;
}

function financeNeedsTabHTML(ctx: RailContractContext, dueDebts: readonly FinanceContract[], incoming: Trade) {
  const tradeBlock = tradeRailBlockHTML(incoming, ctx.localServerId);
  const tradeSection = tradeBlock ? financeSubheadHTML("TRADE") + tradeBlock : "";
  return tradeSection + financeNeedsZoneHTML(ctx.offer, dueDebts, ctx.localServerId);
}

interface ContractRailView {
  readonly ctx: RailContractContext;
  readonly dueDebts: readonly FinanceContract[];
  readonly equityEntries: readonly EquityEntry[];
  readonly trade: Trade;
  readonly incoming: Trade;
}

function contractRailFilterHTML(filter: DealsFilter, view: ContractRailView) {
  if (filter === "needs-you") return financeNeedsTabHTML(view.ctx, view.dueDebts, view.incoming);
  if (filter === "outgoing") return financeOutgoingZoneHTML(view.ctx, view.trade);
  return financePositionsZoneHTML(view.ctx, view.equityEntries, false);
}

export function playerContractRailHTML(filter = state.dealsFilter) {
  const currentFilter = normalizeDealsFilter(filter);
  const ctx = contractContext();
  const dueDebts = financeMyDueDebts(ctx.active, ctx.localServerId);
  const equityEntries = financeEquityEntries(ctx.localServerId);
  const trade = railTradeForViewer(ctx.localServerId);
  const incoming = trade && trade.toPlayerId === ctx.localServerId ? trade : null;
  const header = financeHeaderHTML(ctx.offer, dueDebts, ctx.active, incoming);
  const body = contractRailFilterHTML(currentFilter, { ctx, dueDebts, equityEntries, trade, incoming });
  return '<section class="player-contracts">' + header + body + financeSendHTML() + '</section>';
}
