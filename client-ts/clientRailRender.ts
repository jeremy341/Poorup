// RIGHT RAIL: holdings/deals/activity panel plus the live player-contract
// rail. Complex computations stay in small helpers so every tab renders from
// the same server snapshot.
import { esc, hasInPlaceMutation, setHtml, setText } from "./clientDom.js";
import { avatarFaceView, avatarHTML, hydrateSprites } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { TILES } from "./clientBoardData.js";
import { state as roomState } from "./clientState.js";
import { propertyRowHTML, propertyRowView } from "./clientDeedsRender.js";
import { activityProjection, normalizeActivityMode } from "./clientRailActivity.js";
import { dealContracts, dealsPlayerRow, dealsProjection, displayCash, itemCountForPlayer, normalizeDealsFilter } from "./clientRailDeals.js";

import type { HoldingsModel } from "../client-v2/src/economyContracts";
import type {
  ActivityContent, ActivityModel, BankAction, BankCreditModel, DealGroup, DealItem, DealsModel, DealsPlayerRow, RailPanelModel,
} from "../client-v2/src/railContracts";
import type { DealContracts } from "./clientRailDeals.js";
import type { DeedTile } from "./clientDeedTypes.js";
import type { RailPlayer, RailState, RailTab } from "./clientRailTypes.js";

// This adapter reads the existing room state at render time, not a second store.
const state = roomState as unknown as RailState;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
interface RailSlotModels {
  holdings: HoldingsModel | null;
  railPanel: RailPanelModel | null;
}
type RailSlot = keyof RailSlotModels;
const renderRailSlot: <K extends RailSlot>(slot: K, mount: HTMLElement, model: RailSlotModels[K]) => boolean = renderClientSlot;

const DEAL_FILTERS = [["needs-you", "NEEDS YOU"], ["active", "ACTIVE"], ["outgoing", "OUTGOING"]] as const;

function playerRowHTML(row: DealsPlayerRow, avatar: string) {
  return `<div class="trade-player-row">
    <div class="trade-player-avatar">${avatar}</div>
    <div class="trade-player-info">
      <span class="t-label f13" style="color:${row.textColor}">${esc(row.name)}</span>
      <span class="t-micro ink-3 trade-player-detail">${row.detail}</span>
    </div>
    <button class="btn-dark" data-trade="${row.id}" ${row.canTrade ? "" : "disabled"}><span class="t-label f11">TRADE</span></button>
  </div>`;
}

export function tradePlayerRowHTML(p: RailPlayer, seed: number) {
  return playerRowHTML(dealsPlayerRow(state, p, seed), avatarHTML(p, 4, seed));
}

function financeMetricCellHTML([label, value]: BankCreditModel["metrics"][number]) {
  return `<div><span class="t-micro ink-3">${label}</span><strong class="t-label f12 g100">${esc(value)}</strong></div>`;
}

function financeMetricsBlock(metrics: BankCreditModel["metrics"]) {
  if (!metrics.length) return "";
  return `<div class="finance-bank-metrics">${metrics.map(financeMetricCellHTML).join("")}</div>`;
}

function bankActionHTML(action: BankAction) {
  if (action.kind === "unavailable") return `<p class="t-body ink-2 finance-bank-unavailable" data-bank-offer-reason>${esc(action.reason)}</p>`;
  const flag = action.disabled ? "disabled" : "";
  if (action.kind === "review") return `<button class="cta-red finance-bank-action" type="button" data-bank-offer-open aria-haspopup="dialog" aria-controls="bank-loan-modal" ${flag}><span class="cta-text cta-text-sm">${action.label}</span></button>`;
  const remaining = action.remaining;
  return `<div class="finance-repay-controls"><label class="t-micro ink-3" for="bank-repay-amount">AMOUNT TO REPAY</label><input class="field finance-repay-input" id="bank-repay-amount" data-bank-repay-amount type="number" min="1" max="${remaining}" step="1" value="${remaining}" inputmode="numeric" ${flag} aria-label="Amount to repay on bank loan"><button class="cta-red finance-bank-action" type="button" data-bank-action="repay" ${flag}><span class="cta-text cta-text-sm">REPAY</span></button></div>`;
}

function financeActionsBlock(action: BankAction | null) {
  if (!action) return "";
  return `<div class="finance-bank-actions">${bankActionHTML(action)}</div>`;
}

function railFinanceBodyHTML(bank: BankCreditModel | null) {
  if (!bank) return "";
  const head = '<div><div class="t-micro g400">BANK CREDIT · LIVE</div><h3 class="t-section g100" id="bank-credit-heading">Emergency liquidity</h3></div><span class="t-micro ' + bank.tone + '">' + esc(bank.status) + '</span>';
  return '<details class="finance-bank panel noise"' + (bank.open ? ' open' : '') + '><summary class="finance-bank-head">' + head + '</summary>' + financeMetricsBlock(bank.metrics) + '<p class="t-body ink-2 finance-bank-copy">' + esc(bank.copy) + '</p>' + financeActionsBlock(bank.action) + '<p class="t-micro ink-3 finance-bank-note">Predatory terms are fixed at acceptance. The bank never negotiates.</p></details>';
}

type Content<K extends ActivityContent["kind"]> = Extract<ActivityContent, { kind: K }>;

const CASINO_OFF_HTML = '<section class="economy-empty panel noise"><img src="/assets/casino-wheel.svg" alt="" width="40" height="40"><span class="t-micro g400">OPTIONAL TABLE ADD-ON</span><strong class="t-label f13 g100">CASINO ACCESS IS OFF</strong><p class="t-body ink-2">The host can enable virtual-money European roulette before the round begins.</p></section>';

function casinoHTML({ result }: Content<"casino">) {
  return `<section class="economy-surface casino-surface" aria-labelledby="casino-heading"><div class="economy-surface-head"><img src="/assets/casino-wheel.svg" alt="" width="32" height="32"><div><span class="t-micro g400">EUROPEAN WHEEL · SERVER SETTLED</span><h3 class="t-section g100" id="casino-heading">Place a bet</h3></div></div><div class="casino-odds" aria-label="Roulette odds"><span><strong>RED</strong><small>18 / 37 · 1:1</small></span><span><strong>BLACK</strong><small>18 / 37 · 1:1</small></span><span><strong class="green">GREEN 0</strong><small>1 / 37 · 35:1</small></span></div><button class="btn-dark casino-desk-open" type="button" data-casino-desk aria-haspopup="dialog" aria-controls="casino-modal"><span class="t-label f11">OPEN CASINO DESK</span></button><div class="economy-result" aria-live="polite">${result}</div><p class="t-micro ink-3 economy-note">Stakes come from your in-game cash. Loan-backed cash cannot enter the casino. Bets open in the Casino Desk.</p></section>`;
}

const MARKET_OFF_HTML = '<section class="economy-empty panel noise"><img src="/assets/market-chart.svg" alt="" width="40" height="40"><span class="t-micro g400">OPTIONAL TABLE ADD-ON</span><strong class="t-label f13 g100">MARKET ACCESS IS OFF</strong><p class="t-body ink-2">The host can enable fictional sector indexes before the round begins.</p></section>';

function marketRiskSummaryHTML(market: Content<"market">) {
  return `<div class="market-risk-strip" aria-label="Market obligations"><div><span class="t-micro ink-3">MARGIN</span><strong class="t-label f11 g100">${market.marginBalance}</strong><span class="t-micro ink-3">MAINT ${market.marginMaintenance}</span></div><div><span class="t-micro ink-3">RESERVED</span><strong class="t-label f11 g300">${market.reservedCash}</strong><span class="t-micro ink-3">CASH HELD</span></div><div><span class="t-micro ink-3">SHORTS</span><strong class="t-label f11 g100">${market.shortQuantity}</strong><span class="t-micro ink-3">UNITS OPEN</span></div><div><span class="t-micro ink-3">OPTIONS</span><strong class="t-label f11 g100">${market.openOptions}</strong><span class="t-micro ink-3">POSITIONS OPEN</span></div></div>`;
}

function marketHTML(market: Content<"market">) {
  const rows = market.rows.map(row => '<div class="market-row"><div><strong class="t-label f11 g100">' + row.label + '</strong><span class="t-micro ink-3">' + row.holding + '</span></div><strong class="t-label f13 g300">' + row.quote + '</strong></div>').join("");
  return `<section class="economy-surface market-surface" aria-labelledby="market-heading"><div class="economy-surface-head"><img src="/assets/market-chart.svg" alt="" width="32" height="32"><div><span class="t-micro g400">FICTIONAL EXCHANGE · ROUND ${market.round}</span><h3 class="t-section g100" id="market-heading">Sector indexes</h3></div><span class="t-micro g300">${market.complexity}</span></div>${marketRiskSummaryHTML(market)}<button class="btn-dark market-desk-open" type="button" data-market-desk aria-haspopup="dialog" aria-controls="market-modal"><span class="t-label f11">OPEN MARKET DESK · 11 INDEXES</span></button><div class="market-list thin-scroll" aria-label="Shared sector index quotes">${rows}</div><p class="t-micro ink-3 economy-note">Sector names are display labels, not deed ownership. Round drift and global events move all shared quotes; your orders affect only your holdings and P&amp;L. ${market.expansion} Select an index, review its chart, and place orders in the Market Desk.</p></section>`;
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

const REACT_HOSTS: Readonly<Record<RailSlot, string>> = { holdings: "react-holdings", railPanel: "react-rail-panel" };

function reactHost(rail: HTMLElement | null, slot: RailSlot) {
  return rail?.querySelector<HTMLElement>(`#${REACT_HOSTS[slot]}`);
}

function renderReactRail<K extends RailSlot>(rail: HTMLElement | null, slot: K, model: () => RailSlotModels[K]) {
  if (!rail || !hasClientRenderer(slot)) return false;
  let mount = reactHost(rail, slot);
  if (!mount) {
    mount = document.createElement("div");
    mount.id = REACT_HOSTS[slot];
    mount.style.display = "contents";
    rail.replaceChildren(mount);
  }
  return renderRailSlot(slot, mount, model());
}

function releaseReactRail(rail: HTMLElement | null, slot: RailSlot) {
  const mount = hasClientRenderer(slot) && reactHost(rail, slot);
  if (!mount) return;
  // Each surface owns the rail alone. Unmount before another one replaces the
  // right-rail contents.
  renderRailSlot(slot, mount, null);
  mount.remove();
}

function dealsFilterHTML(current: DealsModel["filter"]) {
  return `<div class="deals-filter-bar" role="tablist" aria-label="Deal views">${DEAL_FILTERS.map(([id, label]) => `<button class="deals-filter${current === id ? " is-active" : ""}" id="deals-filter-${id}" type="button" role="tab" aria-selected="${current === id}" aria-controls="deals-panel" data-deals-filter="${id}"><span class="t-label f11">${label}</span></button>`).join("")}</div>`;
}

function dealsPlayerDirectoryHTML(directory: DealsModel["directory"]) {
  if (!directory) return "";
  if (directory.kind === "note") return `<section class="rail-section deals-directory"><span class="t-micro ink-3">PLAYER DEALS</span><p class="t-body ink-3 right-rail-empty">${directory.note}</p></section>`;
  const rows = directory.rows.map((row) => {
    const seat = state.players.findIndex((player) => player.id === row.id);
    return playerRowHTML(row, avatarHTML(state.players[seat], 4, seat));
  }).join("");
  return `<section class="rail-section deals-directory" aria-labelledby="deals-directory-heading"><div class="rail-section-head"><span class="t-micro g400" id="deals-directory-heading">PLAYER DEALS</span><span class="t-micro ink-3">${directory.available}</span></div><div class="deals-player-list">${rows}</div></section>`;
}

function financeSubheadHTML(label: string) {
  return '<span class="t-micro g400">' + label + '</span>';
}

function contractRepayHTML(id: string, remaining: number) {
  return '<div class="contract-repay-controls"><label class="t-micro ink-3" for="contract-repay-' + esc(id) + '">AMOUNT</label><input class="field contract-repay-input" id="contract-repay-' + esc(id) + '" data-contract-repay-amount type="number" min="1" max="' + remaining + '" step="1" value="' + remaining + '" inputmode="numeric" aria-label="Amount to repay on player contract"><button class="btn-dark" type="button" data-player-contract-repay="' + esc(id) + '"><span class="t-label f11">REPAY</span></button></div>';
}

function financeViewHTML(id: string | null) {
  if (!id) return "";
  return '<button class="btn-dark" type="button" data-finance-view="' + esc(id) + '"><span class="t-label f11">VIEW</span></button>';
}

function dealItemHTML(item: DealItem) {
  if (item.kind === "card") {
    return '<button class="' + item.className + '" type="button" data-deal-view="' + esc(item.view) + '"><strong class="t-label f12 g100">' + esc(item.title) + '</strong><span class="t-micro ink-3">' + esc(item.detail) + '</span><span class="t-micro g400">' + esc(item.action) + '</span></button>';
  }
  const copy = '<div><strong class="t-label f11 g100">' + esc(item.title) + '</strong><span class="t-micro ink-3">' + esc(item.detail) + '</span></div>';
  if (item.kind === "share") return '<div class="player-contract-row">' + copy + financeViewHTML(item.viewId) + '</div>';
  const repay = item.repayMax === null ? "" : contractRepayHTML(item.id, item.repayMax);
  return '<div class="player-contract-row">' + copy + repay + financeViewHTML(item.id) + '</div>';
}

function dealGroupHTML({ label, items }: DealGroup) {
  return (label ? financeSubheadHTML(label) : "") + items.map(dealItemHTML).join("");
}

function financeZoneHTML({ heading, empty, groups }: DealsModel["zone"]) {
  const body = groups.length ? groups.map(dealGroupHTML).join("") : '<span class="t-micro ink-3">' + empty + '</span>';
  return '<div class="player-contract-active">' + financeSubheadHTML(heading) + body + '</div>';
}

function financeSendHTML(canSend: boolean) {
  if (!canSend) return '<p class="t-micro ink-3">Enable Player Finance in the lobby to create new player loans or rent shares.</p>';
  return '<div class="finance-rail-actions"><button class="btn-dark" type="button" data-finance-open="loan"><span class="t-label f11">SEND A DEAL</span></button></div>';
}

function contractSectionHTML(model: DealContracts) {
  const header = '<div class="finance-status"><span class="t-micro ink-3">DEALS</span><span class="t-label f11 g-muted">' + model.summary + '</span></div>';
  return '<section class="player-contracts">' + header + model.lead.map(dealGroupHTML).join("") + financeZoneHTML(model.zone) + financeSendHTML(model.canSend) + '</section>';
}

export function playerContractRailHTML(filter = state.dealsFilter) {
  return contractSectionHTML(dealContracts(state, normalizeDealsFilter(filter)));
}

function railDealsBodyHTML(model: DealsModel) {
  return `<div class="deals-surface" id="deals-panel" role="tabpanel" aria-labelledby="deals-filter-${model.filter}">${dealsFilterHTML(model.filter)}${dealsPlayerDirectoryHTML(model.directory)}${contractSectionHTML(model)}${railFinanceBodyHTML(model.bank)}<p class="t-micro ink-3 deals-note">Close any detail view to keep the deal pending. Only an explicit action changes the ledger.</p></div>`;
}

// The legacy rail rewrites its markup only when it changes, or when a rail
// action left a control pending, and that resets typed amounts and focus. The
// React panel is keyed on the same two conditions so both reset together.
let dealsPaint = { signature: "", revision: 0 };

function dealsPanelModel(body: HTMLElement | null, model: DealsModel): RailPanelModel {
  const signature = JSON.stringify(model);
  if (signature !== dealsPaint.signature || hasInPlaceMutation(reactHost(body, "railPanel"))) {
    dealsPaint = { signature, revision: dealsPaint.revision + 1 };
  }
  return { ...model, revision: dealsPaint.revision };
}

function renderDeals(body: HTMLElement | null) {
  const filter = normalizeDealsFilter(state.dealsFilter);
  state.dealsFilter = filter;
  const model = dealsProjection(state, filter);
  if (!renderReactRail(body, "railPanel", () => dealsPanelModel(body, model))) setHtml(body, railDealsBodyHTML(model));
  hydrateSprites();
}

function activityModeTabsHTML(current: ActivityModel["mode"]) {
  const tabs = [["indexes", "INDEXES"], ["predictions", "PREDICTIONS"], ["casino", "CASINO"]];
  return `<div class="activity-mode-tabs" role="tablist" aria-label="Activity views">${tabs.map(([id, label]) => `<button class="activity-mode-tab${current === id ? " is-active" : ""}" id="activity-mode-${id}" type="button" role="tab" aria-selected="${current === id}" aria-controls="activity-mode-panel-${id}" data-activity-mode="${id}"><span class="t-label f11">${label}</span></button>`).join("")}</div>`;
}

function predictionsHTML({ rows }: Content<"predictions">) {
  const list = rows.map(row => `<div class="prediction-summary-row"><div><strong class="t-label f11 g100">${esc(row.title)}</strong><span class="t-micro ink-3">${esc(row.detail)}</span></div><span class="t-label f12 g300">${row.stake}</span></div>`).join("");
  return `<section class="economy-surface prediction-surface"><div class="economy-surface-head"><img src="/assets/market-chart.svg" alt="" width="32" height="32"><div><span class="t-micro g400">FICTIONAL TICKETS · SERVER SETTLED</span><h3 class="t-section g100">Predictions</h3></div></div><div class="prediction-list thin-scroll">${list}</div><p class="t-micro ink-3 economy-note">Virtual board cash only. Odds, fees, lock round, and maximum profit are shown before confirmation.</p></section>`;
}

const PREDICTIONS_QUIET_HTML = '<section class="economy-empty panel noise"><img src="/assets/market-chart.svg" alt="" width="40" height="40"><span class="t-micro g400">OPTIONAL TABLE ADD-ON</span><strong class="t-label f13 g100">PREDICTIONS ARE QUIET</strong><p class="t-body ink-2">No fictional prediction tickets are open for this round. Locked outcomes are settled by the server.</p></section>';

function activityContentHTML(content: ActivityContent) {
  switch (content.kind) {
    case "market": return marketHTML(content);
    case "predictions": return predictionsHTML(content);
    case "casino": return casinoHTML(content);
    case "market-off": return MARKET_OFF_HTML;
    case "predictions-quiet": return PREDICTIONS_QUIET_HTML;
    case "casino-off": return CASINO_OFF_HTML;
  }
}

const ACTIVITY_STATUS_HTML = {
  stale: '<p class="t-micro red activity-data-status" role="status" aria-live="polite">ACTIVITY DATA STALE · RECONNECTING…</p>',
  fresh: '<p class="t-micro ink-3 activity-data-status" role="status" aria-live="polite">ACTIVITY DATA VERIFIED</p>',
} as const;

function railActivityBodyHTML({ mode, status, content }: ActivityModel) {
  const statusHTML = status ? ACTIVITY_STATUS_HTML[status] : "";
  return `<div class="activity-surface">${activityModeTabsHTML(mode)}${statusHTML}<div class="activity-mode-content" id="activity-mode-panel-${mode}" role="tabpanel" aria-labelledby="activity-mode-${mode}">${activityContentHTML(content)}</div></div>`;
}

function renderActivity(body: HTMLElement | null) {
  const mode = normalizeActivityMode(state.activityMode);
  state.activityMode = mode;
  const model = activityProjection(state, mode);
  if (!renderReactRail(body, "railPanel", () => model)) setHtml(body, railActivityBodyHTML(model));
}

function spectatorRailHTML(playerName: string) {
  const name = esc(playerName);
  return `<section class="spectator-rail panel noise" aria-labelledby="spectator-rail-heading"><div class="spectator-rail-kicker t-micro g400">ROUND OBSERVER</div><h3 class="t-section g100" id="spectator-rail-heading">SPECTATOR MODE</h3><p class="t-body ink-2">${name}, you are out of the turn order. The board, public ledger, chat, log, and event headlines remain visible.</p><p class="t-micro ink-3">No rolls, purchases, trades, loans, auctions, or market actions are available.</p><button class="btn-dark" type="button" data-spectator-leave><span class="t-label f11">LEAVE TABLE</span></button></section>`;
}

function renderRailBody(tab: RailTab, owned: readonly DeedTile[]) {
  const body = $("#right-rail-body");
  if (tab !== "holdings") releaseReactRail(body, "holdings");
  if (tab === "deals") {
    renderDeals(body);
    return;
  }
  if (tab === "activity") {
    renderActivity(body);
    return;
  }
  releaseReactRail(body, "railPanel");
  if (!renderReactRail(body, "holdings", () => holdingsProjection(owned))) {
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
    releaseReactRail(body, "holdings");
    const name = state.players[0].name || "PLAYER";
    if (!renderReactRail(body, "railPanel", () => ({ kind: "spectator", name }))) setHtml(body, spectatorRailHTML(name));
    return;
  }
  renderRailBody(tab, owned);
}
