// WALLET & ITEMS: one focused workbench for private round resources.
// The shell is client-owned; item mutations and eligibility belong to
// the server through the injected action seam.
import { $, esc } from "./clientDom.js";
import { state as legacyState } from "./clientState.js";
import { closeSurface, openSurface, setSurfaceReturnFocus } from "./clientSurfaces.js";
import { emitWithTimeout as emitWithTimeoutJS } from "./clientRequestController.js";
import { hydrateSprites as hydrateSpritesJS, spriteHTML } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { closeButtonHTML } from "./clientCloseButton.js";

import type {
  ItemAction, WalletAccountView, WalletItemAction, WalletItemView, WalletModel, WalletTab,
} from "../client-v2/src/economyContracts";
import type { ClientEmit, EmitWithTimeout } from "./economyUiTypes.js";

type DisplayNumber = number | string | null;
interface WalletItem {
  readonly itemId?: string;
  readonly id?: string;
  readonly name?: string;
  readonly catalogId?: string;
  readonly description?: string;
  readonly sellValue?: number | null;
  readonly bankSellValue?: number | null;
  readonly redeemValue?: number | null;
  readonly maturesRound?: number;
  readonly canUse?: boolean;
  readonly canSell?: boolean;
  readonly useReason?: string | null;
  readonly sellReason?: string | null;
  readonly actionLabel?: string;
}

interface WalletLedgerEntry {
  readonly label?: string;
  readonly type?: string;
  readonly amount?: DisplayNumber;
}

interface WalletUpgrade {
  readonly name?: string;
  readonly rebatePct?: DisplayNumber;
  readonly cost?: DisplayNumber;
  readonly available?: boolean;
  readonly reason?: string | null;
}

interface WalletBankAccount {
  readonly enabled?: boolean;
  readonly tier?: DisplayNumber;
  readonly name?: string;
  readonly rebatePct?: DisplayNumber;
  readonly cashbackEarned?: DisplayNumber;
  readonly nextTier?: WalletUpgrade | null;
  readonly ledger?: readonly WalletLedgerEntry[];
}

interface WalletSeat {
  readonly id?: string;
  readonly serverId?: string;
  readonly accountId?: string | null;
  readonly cash?: DisplayNumber;
  readonly reservedCash?: DisplayNumber;
  readonly bankAccountTier?: DisplayNumber;
  readonly bankAccount?: WalletBankAccount;
  readonly items?: readonly WalletItem[] | Readonly<Record<string, WalletItem | null>>;
}

// The existing client store owns the mutable state and applies server
// snapshots. This is only the wallet's read/write view of that same object.
interface WalletState {
  readonly players?: readonly WalletSeat[];
  readonly roomCode: string;
  readonly clientId: string;
  readonly account?: { readonly account?: { readonly id?: string } } | null;
  readonly settings: { readonly bankAccountUpgrades?: boolean; readonly itemRewards?: boolean };
  readonly roundNumber: number;
  walletView: string;
  walletItemId: string | null;
}
interface WalletActionResponse { success?: boolean; error?: string; cashReceived?: number }
interface WalletHost {
  emitServer: ClientEmit<"use-item" | "sell-item" | "upgrade-bank-account",
    { itemId?: string; requestId: string | undefined }, WalletActionResponse>;
  renderRightRail(): void;
  renderHud(): void;
  refreshWalletSnapshot?(): void;
  notice?(message: string): void;
  createRequestId?(kind: "item" | "bank-account"): string;
}

const state: WalletState = legacyState;
const emitWithTimeout: EmitWithTimeout = emitWithTimeoutJS;
// The JS default parameter is document, but hydration only uses ParentNode.querySelectorAll.
const hydrateSprites = hydrateSpritesJS as (root: ParentNode) => void;

let host: WalletHost = { emitServer: noop, renderRightRail: noop, renderHud: noop };
const pendingItems = new Set<string>();
const itemRequestIds = new Map<string, string>();
let itemStatus = "";
let itemContext: string | null = null;
let itemContextGeneration: object = {};
let pendingUpgradeContext: object | null = null;
function noop() {}

const TIER_NAMES: Partial<Record<number, string>> = {
  1: "STANDARD",
  2: "PARLOR PREMIUM",
  3: "PARLOR BLACK",
};

function localPlayer(): WalletSeat {
  return state.players?.[0] || {};
}

function syncItemContext() {
  const player = localPlayer();
  const current = JSON.stringify([state.roomCode, state.clientId, state.account?.account?.id, player.serverId ?? player.id, player.accountId]);
  if (current !== itemContext) {
    itemContext = current;
    itemContextGeneration = {};
    pendingUpgradeContext = null;
    pendingItems.clear();
    itemRequestIds.clear();
    itemStatus = "";
  }
  return itemContextGeneration;
}

function normalizeView(view: unknown): WalletTab {
  return view === "items" ? "items" : "account";
}

function itemEntries(player: WalletSeat): WalletItem[] {
  const source = player?.items;
  if (Array.isArray(source)) return source.filter(item => item && typeof item === "object");
  if (!source || typeof source !== "object") return [];
  return Object.entries(source).map(([itemId, item]) => ({ itemId, ...(item || {}) }));
}

function itemLabel(item: WalletItem) {
  return String(item.name || item.itemId || item.id || "ITEM").replaceAll("-", " ").toUpperCase();
}

// The server sends each owner their account: tier, rebate, cap and what can be
// bought next. Nothing here is computed on the client.
function walletAccount(player: WalletSeat) {
  const raw = player.bankAccount || {};
  const enabled = Boolean(raw.enabled ?? state.settings.bankAccountUpgrades);
  const tier = Math.max(1, Math.floor(Number(raw.tier ?? player.bankAccountTier) || 1));
  return {
    enabled,
    tier,
    name: String(raw.name || TIER_NAMES[tier] || `TIER ${tier}`).toUpperCase(),
    rebatePct: Number(raw.rebatePct) || 0,
    earned: Number(raw.cashbackEarned) || 0,
    next: raw.nextTier || null,
    ledger: Array.isArray(raw.ledger) ? raw.ledger : [],
  };
}

function money(value: DisplayNumber | undefined) {
  return `$${Number(value || 0).toLocaleString()}`;
}

function accountLedgerHTML(ledger: readonly WalletLedgerEntry[]) {
  const rows = ledger.slice(0, 5);
  return rows.length
    ? rows.map(entry => `<div class="wallet-ledger-row"><span class="t-micro ink-3">${esc(String(entry.label || entry.type || "LEDGER").toUpperCase())}</span><strong class="t-label f11 ${Number(entry.amount) >= 0 ? "green" : "red"}">${Number(entry.amount) >= 0 ? "+" : "−"}$${Math.abs(Number(entry.amount) || 0).toLocaleString()}</strong></div>`).join("")
    : `<p class="t-micro ink-3">NO WALLET ENTRIES THIS ROUND.</p>`;
}

function accountCardHTML(account: ReturnType<typeof walletAccount>) {
  if (!account.enabled) {
    return `<div class="wallet-account-card is-off"><div class="slip-head"><span class="slip-icon" aria-hidden="true">${spriteHTML("note", 4)}</span><div><strong class="t-label f13 g100">BANK ACCOUNTS ARE OFF</strong><span class="t-micro ink-3">THE HOST CAN SWITCH THEM ON IN TABLE RULES</span></div></div></div>`;
  }
  const rebate = account.rebatePct ? `${account.rebatePct}% OF FEES` : "NONE YET";
  return `<div class="wallet-account-card"><div class="slip-head"><span class="slip-icon" aria-hidden="true">${spriteHTML("note", 4)}</span><div><span class="t-micro g400">BANK ACCOUNT · TIER ${account.tier}</span><h3 class="t-label f16 g100">${esc(account.name)}</h3></div></div><dl class="wallet-account-rows"><div><dt class="t-micro ink-3">REBATE</dt><dd class="t-label f12 g100">${rebate}</dd></div><div><dt class="t-micro ink-3">CASHBACK EARNED</dt><dd class="t-label f12 g100">${money(account.earned)}</dd></div></dl><p class="t-micro ink-3">Rebates apply to market and flight fees only.</p></div>`;
}

function accountUpgradeHTML(account: ReturnType<typeof walletAccount>) {
  if (!account.enabled) return "";
  const next = account.next;
  if (!next) return `<p class="t-micro ink-3 wallet-upgrade-done">TOP TIER · NOTHING LEFT TO BUY</p>`;
  const reason = next.available || !next.reason ? "" : `<p class="t-micro red wallet-upgrade-reason" role="status">${esc(next.reason)}</p>`;
  return `<div class="wallet-upgrade-row"><div class="wallet-upgrade-copy"><span class="t-micro g400">NEXT TIER</span><strong class="t-label f13 g100">${esc(String(next.name || "NEXT TIER").toUpperCase())}</strong><span class="t-micro ink-3">${Number(next.rebatePct) || 0}% REBATE ON FEES</span></div><button class="cta-red wallet-primary" type="button" data-wallet-upgrade ${next.available ? "" : "disabled"}><span class="cta-text cta-text-sm">UPGRADE ${money(next.cost)}</span></button></div>${reason}`;
}

function accountView(player: WalletSeat) {
  const account = walletAccount(player);
  return `<section class="wallet-view" id="wallet-view-account" role="tabpanel" aria-labelledby="wallet-tab-account"><div class="wallet-balance-grid"><div><span class="t-micro ink-3">CASH ON HAND</span><strong class="t-label f20 green">${money(player.cash)}</strong></div><div><span class="t-micro ink-3">RESERVED</span><strong class="t-label f16 g300">${money(player.reservedCash)}</strong></div></div>${accountCardHTML(account)}${accountUpgradeHTML(account)}<section class="wallet-ledger"><div class="rail-section-head"><span class="t-micro g400">RECENT WALLET LEDGER</span></div>${accountLedgerHTML(account.ledger)}</section></section>`;
}

function itemBankValue(item: WalletItem) {
  const value = item.sellValue ?? item.bankSellValue;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function isKeyOrBond(item: WalletItem) {
  return item.catalogId === "prison-key" || item.catalogId === "parlor-bond";
}

function itemUseLabel(item: WalletItem) {
  const label = String(item.actionLabel || "USE").toUpperCase();
  const amount = item.redeemValue;
  return typeof amount === "number" && Number.isFinite(amount) && amount > 0
    ? `${label} ${money(amount)}`
    : label;
}

function itemActionsProjection(item: WalletItem, id: string): ItemAction[] {
  const pending = pendingItems.has(id);
  const actions: ItemAction[] = [];
  const button = (action: WalletItemAction, label: string, available: boolean, reason?: string | null): ItemAction => ({
    action, available, pending, title: pending ? "PROCESSING…" : label, reason: reason ? String(reason) : "",
  });
  if (isKeyOrBond(item) || item.canUse === true) {
    actions.push(button("use", itemUseLabel(item), item.canUse === true, item.useReason));
  }
  const value = itemBankValue(item);
  if (value !== null && value > 0) actions.push(button("sell", `SELL ${money(value)}`, item.canSell === true, item.sellReason));
  return actions;
}

function itemActionHTML(id: string, actions: readonly ItemAction[]) {
  const buttons = actions.map(({ action, title, available, pending, reason }) => `<button class="btn-dark" type="button" data-wallet-item-action="${action}" data-wallet-item-id="${esc(id)}" ${available && !pending ? "" : "disabled"} ${pending ? 'aria-busy="true"' : ""} ${reason ? `title="${esc(reason)}"` : ""}><span class="t-label f11">${esc(title)}</span></button>`);
  return buttons.length ? `<div class="wallet-item-actions">${buttons.join("")}</div>` : "";
}

function itemDetailHTML(item: WalletItem | null) {
  if (!item) return "";
  return `<div class="wallet-item-detail"><span class="t-micro g400">ITEM DETAILS</span><strong class="t-label f12 g100">${esc(itemLabel(item))}</strong><p class="t-body ink-2">${esc(item.description || "No item description available.")}</p><span class="t-micro ink-3">${itemValueLabel(item)}</span></div>`;
}

function itemValueLabel(item: WalletItem) {
  if (item.catalogId === "prison-key" && item.sellReason === "This prison card cannot be sold under classic rules.") return "NOT FOR SALE";
  const value = itemBankValue(item);
  return value === null ? "BANK VALUE UNAVAILABLE" : `BANK ${money(value)}`;
}

const ITEM_GLYPHS: readonly string[] = ["prison-key", "parlor-bond", "silver-keepsake"];

function isItemGlyph(value: unknown): value is Exclude<WalletItemView["glyph"], ""> {
  return ITEM_GLYPHS.includes(value as string);
}

function itemGlyphHTML(glyph: WalletItemView["glyph"]) {
  if (!glyph) return spriteHTML("chest", 3);
  return `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="/assets/item-icons.svg#${glyph}"/></svg>`;
}

function itemMaturity(item: WalletItem) {
  const round = item.maturesRound;
  if (typeof round !== "number" || !Number.isFinite(round)) return { label: "", reason: "" };
  const status = state.roundNumber >= round ? "MATURE SINCE" : "MATURES";
  return { label: `${status} ROUND ${round}`, reason: `Matures in round ${round}.` };
}

function itemRestrictionNote(item: WalletItem, maturityReason: string) {
  const use = item.canUse === false && isKeyOrBond(item) ? item.useReason : "";
  const sale = item.canSell === false ? item.sellReason : "";
  return [...new Set([use === maturityReason ? "" : use, sale].filter(Boolean))].join(" ");
}

function walletItemProjection(item: WalletItem, selectedId: string | null): WalletItemView {
  const id = String(item.itemId || item.id || "");
  const maturity = itemMaturity(item);
  return {
    id,
    selected: selectedId !== null && id === selectedId,
    name: itemLabel(item),
    description: String(item.description || "No item description available."),
    glyph: isItemGlyph(item.catalogId) ? item.catalogId : "",
    value: itemValueLabel(item),
    actions: itemActionsProjection(item, id),
    maturity: maturity.label,
    note: itemRestrictionNote(item, maturity.reason),
  };
}

export function itemRowHTML(item: WalletItem, selected?: WalletItem | null) {
  const row = walletItemProjection(item, selected ? String(selected.itemId || selected.id || "") : null);
  const maturity = row.maturity ? `<span class="wallet-item-maturity">${row.maturity}</span>` : "";
  const selectedClass = row.selected ? " is-selected" : "";
  return `<article class="wallet-item-row${selectedClass}"><button class="wallet-item-select" type="button" data-wallet-item-select="${esc(row.id)}" aria-label="View details for ${esc(row.name)}"><span class="holding-item-glyph" aria-hidden="true">${itemGlyphHTML(row.glyph)}</span><span class="wallet-item-copy"><strong class="t-label f12 g100">${esc(row.name)}</strong><span class="wallet-item-meta t-micro g300"><span>${row.value}</span>${maturity}</span>${row.note ? `<span class="t-micro ink-3">${esc(row.note)}</span>` : ""}</span></button>${itemActionHTML(row.id, row.actions)}</article>`;
}

function itemsView(player: WalletSeat) {
  const items = itemEntries(player);
  const status = `<p class="wallet-item-status t-body ink-2" id="wallet-item-status" tabindex="-1" role="status" aria-live="polite">${esc(itemStatus)}</p>`;
  if (!items.length) return `<section class="wallet-view" id="wallet-view-items" role="tabpanel" aria-labelledby="wallet-tab-items"><div class="wallet-empty"><span class="holding-item-glyph" aria-hidden="true">${spriteHTML("chest", 4)}</span><strong class="t-label f13 g100">NO ITEMS THIS ROUND</strong><p class="t-body ink-3">${state.settings.itemRewards ? "Surprise and Treasure can award bonds and keepsakes." : "Item rewards are off. Prison cards still appear here when earned."}</p></div>${status}</section>`;
  const selected = items.find(item => String(item.itemId || item.id || "") === String(state.walletItemId || "")) || null;
  const rows = items.map(item => itemRowHTML(item, selected)).join("");
  return `<section class="wallet-view" id="wallet-view-items" role="tabpanel" aria-labelledby="wallet-tab-items"><div class="wallet-items-head"><span class="t-micro g400">ROUND INVENTORY</span><span class="t-micro ink-3">${items.length} HELD</span></div><div class="wallet-items-list thin-scroll" id="wallet-items-list" tabindex="0" aria-label="Your items">${rows}</div>${itemDetailHTML(selected)}${status}</section>`;
}

function changeWalletTab(card: HTMLElement, view: unknown) {
  state.walletView = normalizeView(view);
  renderWalletModal();
  card.querySelector<HTMLButtonElement>(`#wallet-tab-${state.walletView}`)?.focus({ preventScroll: true });
}

function bindWalletTabs(card: HTMLElement) {
  card.querySelectorAll<HTMLButtonElement>("[data-wallet-view]").forEach(button => button.addEventListener("click", () => {
    changeWalletTab(card, button.dataset.walletView);
  }));
  card.querySelector<HTMLElement>(".wallet-tabs")?.addEventListener("keydown", event => {
    const current = (event.target as Element).closest<HTMLButtonElement>("[role=tab]");
    if (!current) return;
    const tabs = [...card.querySelectorAll<HTMLButtonElement>(".wallet-tabs [role=tab]")];
    let index = tabs.indexOf(current);
    if (event.key === "ArrowRight" || event.key === "ArrowDown") index = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") index = (index - 1 + tabs.length) % tabs.length;
    else return;
    event.preventDefault();
    tabs[index]?.click();
  });
}

function selectWalletItem(card: HTMLElement, id?: string) {
  state.walletView = "items";
  state.walletItemId = id || null;
  renderWalletModal();
  [...card.querySelectorAll<HTMLButtonElement>("[data-wallet-item-select]")]
    .find(node => node.dataset.walletItemSelect === state.walletItemId)
    ?.focus({ preventScroll: true });
}

function bindWalletItems(card: HTMLElement) {
  card.querySelectorAll<HTMLButtonElement>("[data-wallet-item-select]").forEach(button => button.addEventListener("click", () => {
    selectWalletItem(card, button.dataset.walletItemSelect);
  }));
  card.querySelectorAll<HTMLButtonElement>("[data-wallet-item-action]").forEach(button => button.addEventListener("click", () => {
    submitWalletItemAction(button.dataset.walletItemAction, button.dataset.walletItemId);
  }));
}

function isWalletItemAction(action?: string): action is WalletItemAction {
  return action === "use" || action === "sell";
}

function availableWalletItem(action: WalletItemAction, itemId: string) {
  if (pendingItems.has(itemId)) return null;
  const item = itemEntries(localPlayer()).find(entry => String(entry.itemId || entry.id) === itemId);
  if (!item) return null;
  if (action === "use") return item.canUse === true ? item : null;
  return item.canSell === true && itemBankValue(item) !== null ? item : null;
}

function completedWalletAction(action: WalletItemAction, item: WalletItem, payoutAmount?: number) {
  const payout = Number.isFinite(payoutAmount) ? ` for ${money(payoutAmount)}` : "";
  if (action === "sell") return `Sold${payout}.`;
  return item.catalogId === "parlor-bond" ? `Redeemed${payout}.` : "Prison Key used.";
}

// Keep the receipt on a timed-out intent so the same click can be safely retried.
function requestIdForWalletIntent(key: string) {
  const prior = itemRequestIds.get(key);
  if (prior) return prior;
  const fromHost = host.createRequestId?.("item");
  const requestId = fromHost || `item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  itemRequestIds.set(key, requestId);
  return requestId;
}

export function submitWalletItemAction(action?: string, itemId?: string) {
  const context = syncItemContext();
  if (!isWalletItemAction(action)) return false;
  const item = availableWalletItem(action, String(itemId));
  if (!item) return false;
  const key = `${action}:${itemId}`;
  const requestId = requestIdForWalletIntent(key);
  pendingItems.add(String(itemId));
  itemStatus = "PROCESSING…";
  renderWalletModal();
  const finish = (message: string) => {
    if (syncItemContext() !== context) return;
    pendingItems.delete(String(itemId));
    itemStatus = message;
    renderWalletModal();
    host.refreshWalletSnapshot?.();
    host.renderRightRail();
    host.renderHud();
  };
  emitWithTimeout(host.emitServer, `${action}-item`, { itemId, requestId }, {
    onResponse: (response?: WalletActionResponse) => {
      if (syncItemContext() !== context) return;
      itemRequestIds.delete(key);
      if (response?.success !== true) return finish(response?.error || "The item action could not be completed. Try again.");
      finish(completedWalletAction(action, item, response.cashReceived));
    },
    onTimeout: () => finish("The item action could not be confirmed. Retry to check the same request."),
  });
  return true;
}

function resetUpgradeButton(button: HTMLButtonElement) {
  button.disabled = false;
  button.removeAttribute("aria-busy");
  button.querySelector(".cta-text")?.replaceChildren(document.createTextNode(button.dataset.label || "UPGRADE"));
}

function walletUpgradeResponse(button: HTMLButtonElement, response?: WalletActionResponse) {
  if (response?.success === false) {
    resetUpgradeButton(button);
    host.notice?.(response.error || "Account upgrade could not be completed.");
    return;
  }
  renderWalletModal();
  host.renderRightRail();
  host.renderHud();
}

function submitWalletUpgrade(button: HTMLButtonElement | null) {
  if (!button || button.disabled) return;
  button.dataset.label = button.querySelector(".cta-text")?.textContent || "UPGRADE";
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.querySelector(".cta-text")?.replaceChildren(document.createTextNode("PROCESSING…"));
  const requestId = host.createRequestId?.("bank-account");
  emitWithTimeout(host.emitServer, "upgrade-bank-account", { requestId }, {
    onResponse: (response?: WalletActionResponse) => walletUpgradeResponse(button, response),
    onTimeout: () => {
      resetUpgradeButton(button);
      host.notice?.("Account upgrade timed out. Your wallet will refresh when the connection returns.");
    }
  });
}

function bindWalletUpgrade(card: HTMLElement) {
  card.querySelector<HTMLButtonElement>("[data-wallet-upgrade]")?.addEventListener("click", () => {
    submitWalletUpgrade(card.querySelector<HTMLButtonElement>("[data-wallet-upgrade]"));
  });
}

function accountProjection(player: WalletSeat): WalletAccountView {
  const account = walletAccount(player);
  const next = account.next;
  return {
    enabled: account.enabled,
    tier: account.tier,
    name: account.name,
    rebate: account.rebatePct ? `${account.rebatePct}% OF FEES` : "NONE YET",
    cashback: money(account.earned),
    next: next ? {
      title: String(next.name || "NEXT TIER").toUpperCase(),
      rebate: `${Number(next.rebatePct) || 0}% REBATE ON FEES`,
      price: money(next.cost), available: Boolean(next.available),
      reason: next.available || !next.reason ? "" : String(next.reason),
    } : null,
    ledger: account.ledger.slice(0, 5).map(entry => {
      const credit = Number(entry.amount) >= 0;
      return {
        title: String(entry.label || entry.type || "LEDGER").toUpperCase(),
        amount: `${credit ? "+" : "−"}$${Math.abs(Number(entry.amount) || 0).toLocaleString()}`,
        credit,
      };
    }),
  };
}

function walletProjection(card: HTMLElement, player: WalletSeat, view: WalletTab): WalletModel {
  const selectedId = String(state.walletItemId || "");
  const items = itemEntries(player).map(item => walletItemProjection(item, selectedId));
  return {
    view, items, selected: items.find(item => item.selected) || null,
    status: itemStatus, rewardsEnabled: Boolean(state.settings.itemRewards),
    account: accountProjection(player), cash: money(player.cash), reserved: money(player.reservedCash),
    upgrading: pendingUpgradeContext === itemContextGeneration,
    onClose: closeWalletModal,
    onTab: next => changeWalletTab(card, next),
    onSelect: id => selectWalletItem(card, id),
    onItem: submitWalletItemAction,
    onUpgrade: submitReactWalletUpgrade,
  };
}

function finishWalletUpgrade(context: object) {
  if (syncItemContext() !== context || pendingUpgradeContext !== context) return false;
  pendingUpgradeContext = null;
  renderWalletModal();
  return true;
}

function handleUpgradeReply(context: object, response?: WalletActionResponse) {
  if (!finishWalletUpgrade(context)) return;
  if (response?.success === false) {
    host.notice?.(response.error || "Account upgrade could not be completed.");
    return;
  }
  host.renderRightRail();
  host.renderHud();
}

function submitReactWalletUpgrade() {
  const context = syncItemContext();
  if (pendingUpgradeContext || !walletAccount(localPlayer()).next?.available) return;
  pendingUpgradeContext = context;
  renderWalletModal();
  const requestId = host.createRequestId?.("bank-account");
  emitWithTimeout(host.emitServer, "upgrade-bank-account", { requestId }, {
    onResponse: (response?: WalletActionResponse) => {
      handleUpgradeReply(context, response);
    },
    onTimeout: () => {
      if (finishWalletUpgrade(context)) host.notice?.("Account upgrade timed out. Your wallet will refresh when the connection returns.");
    },
  });
}

function walletTabHTML(tab: WalletTab, selected: boolean, itemCount?: number) {
  const badge = itemCount === undefined ? "" : `<span class="t-micro ink-3">${itemCount}</span>`;
  return `<button class="wallet-tab${selected ? " is-active" : ""}" id="wallet-tab-${tab}" type="button" role="tab" aria-selected="${selected}" aria-controls="wallet-view-${tab}" data-wallet-view="${tab}"><span class="t-label f11">${tab.toUpperCase()}</span>${badge}</button>`;
}

function renderLegacyWallet(card: HTMLElement, player: WalletSeat, view: WalletTab) {
  const tabs = walletTabHTML("account", view === "account") + walletTabHTML("items", view === "items", itemEntries(player).length);
  const body = view === "account" ? accountView(player) : itemsView(player);
  card.innerHTML = `<div class="wallet-modal-body"><div class="wallet-modal-head"><div><span class="t-micro g400">PRIVATE ROUND LEDGER</span><h2 class="t-section g100" id="wallet-modal-title">Wallet &amp; Items</h2><p class="sr-only" id="wallet-modal-description">Your cash, account tier, and earned items stay in one place.</p></div>${closeButtonHTML({ id: "wallet-modal-close", label: "Close wallet and items" })}</div><div class="wallet-tabs" role="tablist" aria-label="Wallet views">${tabs}</div>${body}</div>`;
  card.querySelector("#wallet-modal-close")?.addEventListener("click", closeWalletModal);
  bindWalletTabs(card);
  bindWalletItems(card);
  bindWalletUpgrade(card);
}

function walletFocusSnapshot(card: HTMLElement) {
  const focused = document.activeElement as HTMLElement | null;
  if (!focused || !card.contains?.(focused)) return null;
  return {
    id: focused.id,
    itemId: focused.dataset?.walletItemSelect || focused.dataset?.walletItemId,
    action: focused.dataset?.walletItemAction,
  };
}

type WalletFocus = NonNullable<ReturnType<typeof walletFocusSnapshot>>;

function walletControlForFocus(card: HTMLElement, focus: WalletFocus) {
  if (focus.id) return card.querySelector<HTMLElement & { disabled?: boolean }>(`#${focus.id}`);
  const itemControls = card.querySelectorAll<HTMLButtonElement>("[data-wallet-item-select], [data-wallet-item-action]");
  return Array.from(itemControls).find(({ dataset }) => {
    if (!focus.action) return dataset.walletItemSelect === focus.itemId;
    return dataset.walletItemId === focus.itemId && dataset.walletItemAction === focus.action;
  });
}

function restoreWalletFocus(card: HTMLElement, focus: WalletFocus | null) {
  if (!focus) return;
  const control = walletControlForFocus(card, focus);
  const next = control && !control.disabled ? control : card.querySelector<HTMLElement>("#wallet-item-status");
  next?.focus({ preventScroll: true });
}

function renderWalletModal() {
  syncItemContext();
  const card = document.querySelector<HTMLElement>("#wallet-card");
  if (!card) return;
  const focus = walletFocusSnapshot(card);
  const scrollTop = card.querySelector(".wallet-items-list")?.scrollTop || 0;
  const player = localPlayer();
  const view = normalizeView(state.walletView);
  state.walletView = view;
  if (hasClientRenderer("wallet")) {
    renderClientSlot("wallet", card, walletProjection(card, player, view));
    hydrateSprites(card);
  } else renderLegacyWallet(card, player, view);

  const list = card.querySelector(".wallet-items-list");
  if (list) list.scrollTop = scrollTop;
  restoreWalletFocus(card, focus);
}

export function configureWalletUi(hooks: Partial<WalletHost>) {
  host = { ...host, ...hooks };
}

export function openWalletModal(view: string = "account", trigger: HTMLElement | null = null) {
  syncItemContext();
  if (!pendingItems.size) itemStatus = "";
  state.walletView = normalizeView(view);
  state.walletItemId = trigger?.dataset?.walletItem || null;
  renderWalletModal();
  if (trigger instanceof HTMLElement) setSurfaceReturnFocus(trigger);
  openSurface("#wallet-modal", `#wallet-tab-${state.walletView}`);
}

export function closeWalletModal() {
  closeSurface("#wallet-modal");
}

export function renderWalletModalIfOpen() {
  const modal = $("#wallet-modal");
  if (!modal || modal.classList.contains("is-hidden")) return;
  renderWalletModal();
}

export function bindWalletUi() {
  $("#wallet-scrim")?.addEventListener("click", closeWalletModal);
}
