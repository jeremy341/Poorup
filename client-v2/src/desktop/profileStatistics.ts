// Statistics uses the same completed rounds and outcome classification as History.
// Only formatted figures and labels cross into the desktop renderer.
import { accountHistoryList, categoricalOutcome, ownParticipant } from "./profileHistory.js";
import type { AccountId, HistoryAccount, HistoryEntry } from "./profileHistory.js";
import { focusProfileTabWithKey } from "./profileTabKeys.js";

type StatKey =
  | "gamesPlayed" | "wins" | "bankruptcies"
  | "casinoNet" | "marketProfit" | "bankLoanRepayments"
  | "eventSurvival" | "auctionWins" | "playerLoansGiven" | "equityDeals"
  | "patrolVerifiedBest" | "patrolBest" | "patrolVerifiedAceRuns" | "patrolAceRuns";
type StatValues = Readonly<Partial<Record<StatKey, number | string | null>>>;
interface StatisticsAccount extends HistoryAccount {
  readonly stats?: StatValues | null;
}
interface ProfileStatisticsContext {
  readonly account: StatisticsAccount | null;
  readonly accountId?: AccountId;
  readonly stats: StatValues;
  readonly games: number;
  readonly wins: number;
  readonly bankruptcies: number;
  readonly winShare: number;
  readonly averageCash?: number | null;
  readonly bestCash?: number | null;
  readonly bestProperties?: number | null;
  readonly historyLength?: number;
  readonly chronological: readonly HistoryEntry[];
}

type StatFormatter = (value: number) => string;
type StatField = readonly [label: string, key: StatKey, format?: StatFormatter];
type StatRecord = readonly [label: string, value: string];
type StatHeadline = readonly [label: string, value: string, tone: "g100" | "green" | "g300" | "g-muted"];
export const PROFILE_STAT_TABS = [
  { id: "results", label: "RESULTS" },
  { id: "economy", label: "ECONOMY" },
  { id: "deals-events", label: "DEALS & EVENTS" },
] as const;
type StatTab = typeof PROFILE_STAT_TABS[number]["id"];
interface RecentResult {
  readonly date: string;
  readonly outcome: ReturnType<typeof categoricalOutcome>;
  readonly tone: "green" | "red" | "g100";
}

export interface ProfileStatisticsModel {
  readonly headline: readonly StatHeadline[];
  readonly recent: readonly RecentResult[];
  readonly emptyResults: string;
  readonly records: readonly StatRecord[];
  readonly economy: readonly StatRecord[];
  readonly activity: readonly StatRecord[];
}

interface ProfileStatisticsHost {
  getDocument(): Document;
  getAccount(): StatisticsAccount | null;
  readonly patrolEnabled: boolean;
  hydrateSprites(root: HTMLElement): void;
  renderClientSlot(slot: "profileStatistics", root: HTMLElement, model: ProfileStatisticsModel & { readonly revision: number }): boolean;
}

export function formatStatDate(value: string | number | null | undefined) {
  if (!value) return "NOT RECORDED";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "NOT RECORDED";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" }).toUpperCase();
}

function baseSummary(account: StatisticsAccount | null) {
  const stats = account?.stats || {};
  const games = Math.max(0, Number(stats.gamesPlayed) || 0);
  const wins = Math.max(0, Math.min(games, Number(stats.wins) || 0));
  const bankruptcies = Math.max(0, Number(stats.bankruptcies) || 0);
  return { account, stats, games, wins, bankruptcies, winShare: games ? Math.round((wins / games) * 100) : 0 };
}

function recordedOwnValue(entry: HistoryEntry, accountId: AccountId, key: "endingCash" | "propertyCount", fallbackKey?: "properties") {
  const participant = ownParticipant(entry, accountId);
  const value = participant?.[key] ?? entry[fallbackKey ?? key];
  return value != null && Number.isFinite(Number(value)) ? Number(value) : null;
}

function historyValues(history: readonly HistoryEntry[], accountId: AccountId) {
  const cashValues = history.map((entry) => recordedOwnValue(entry, accountId, "endingCash")).filter((value) => value != null);
  const propertyValues = history.map((entry) => recordedOwnValue(entry, accountId, "propertyCount", "properties")).filter((value) => value != null);
  return {
    averageCash: cashValues.length ? Math.round(cashValues.reduce((sum, value) => sum + value, 0) / cashValues.length) : null,
    bestCash: cashValues.length ? Math.max(...cashValues) : null,
    bestProperties: propertyValues.length ? Math.max(...propertyValues) : null,
  };
}

export function summarizeProfileStatistics(account: StatisticsAccount | null): ProfileStatisticsContext {
  const history = accountHistoryList(account);
  return {
    ...baseSummary(account),
    ...historyValues(history, account?.id),
    accountId: account?.id,
    historyLength: history.length,
    chronological: [...history].reverse().slice(-12),
  };
}

function statValue(stats: StatValues, key: StatKey, format: StatFormatter = String) {
  if (!Object.prototype.hasOwnProperty.call(stats, key)) return "NOT RECORDED";
  const value = stats[key];
  if (value == null || !Number.isFinite(Number(value))) return "NOT RECORDED";
  return format(Number(value));
}

const dollars = (value: number) => `$${value.toLocaleString()}`;
const ECONOMY_STAT_FIELDS: readonly StatField[] = [
  ["CASINO NET", "casinoNet", dollars],
  ["MARKET P/L", "marketProfit", dollars],
  ["BANK LOANS REPAID", "bankLoanRepayments"],
];
const ACTIVITY_STAT_FIELDS: readonly StatField[] = [
  ["EVENT SURVIVAL", "eventSurvival"],
  ["AUCTION WINS", "auctionWins"],
  ["LOANS GIVEN", "playerLoansGiven"],
  ["EQUITY DEALS", "equityDeals"],
];

function patrolStatFields(stats: StatValues): readonly StatField[] {
  const fields: StatField[] = [["PATROL VERIFIED BEST", "patrolVerifiedBest"]];
  if (Number(stats.patrolBest) > 0) fields.push(["PATROL LEGACY BEST", "patrolBest"]);
  fields.push(["PATROL VERIFIED ACE RUNS", "patrolVerifiedAceRuns"]);
  if (Number(stats.patrolAceRuns) > 0) fields.push(["PATROL LEGACY ACE RUNS", "patrolAceRuns"]);
  return fields;
}

function statisticsGroup(ctx: ProfileStatisticsContext, fields: readonly StatField[]): StatRecord[] {
  return fields.map(([label, key, format]) => [label, ctx.account ? statValue(ctx.stats, key, format) : "NOT RECORDED"]);
}

function recentResults(ctx: ProfileStatisticsContext): RecentResult[] {
  return ctx.chronological.map((entry) => {
    const outcome = categoricalOutcome(entry, ctx.accountId);
    return {
      date: formatStatDate(entry.completedAt || entry.playedAt),
      outcome,
      tone: outcome === "WIN" ? "green" : outcome === "BANKRUPT" ? "red" : "g100",
    };
  });
}

function headlineStats(ctx: ProfileStatisticsContext): ProfileStatisticsModel['headline'] {
  const account = ctx.account;
  return [
    ["ROUNDS", account ? String(ctx.games) : "-", "g100"],
    ["WINS", account ? String(ctx.wins) : "-", "green"],
    ["WIN RATE", account ? `${ctx.winShare}%` : "-", "g300"],
    ["BANKRUPTCIES", account ? String(ctx.bankruptcies) : "-", "g-muted"],
  ];
}

export function profileStatisticsModel(ctx: ProfileStatisticsContext, patrolEnabled: boolean): ProfileStatisticsModel {
  const account = ctx.account;
  return {
    headline: headlineStats(ctx),
    recent: recentResults(ctx),
    emptyResults: account ? "NO COMPLETED ROUNDS YET" : "ACCOUNT HISTORY UNAVAILABLE",
    records: [
      ["AVG ENDING CASH", ctx.averageCash == null ? "NOT RECORDED" : dollars(ctx.averageCash)],
      ["BEST CASH STACK", ctx.bestCash == null ? "NOT RECORDED" : dollars(ctx.bestCash)],
      ["MOST PROPERTIES", ctx.bestProperties == null ? "NOT RECORDED" : String(ctx.bestProperties)],
      ["DATA WINDOW", account ? (ctx.historyLength ? `${ctx.historyLength} ROUNDS` : "NO ROUNDS") : "ACCOUNT ONLY"],
    ],
    economy: statisticsGroup(ctx, [...ECONOMY_STAT_FIELDS, ...(patrolEnabled ? patrolStatFields(ctx.stats) : [])]),
    activity: statisticsGroup(ctx, ACTIVITY_STAT_FIELDS),
  };
}

function statRecordsHTML(items: readonly StatRecord[]) {
  return `<dl class="profile-stat-list">${items.map(([label, value]) => `<div class="profile-stat-record"><dt class="t-micro ink-3">${label}</dt><dd class="t-label f14 g100">${value}</dd></div>`).join("")}</dl>`;
}

function recentResultsHTML(model: ProfileStatisticsModel) {
  if (!model.recent.length) return `<p class="profile-results-empty t-body ink-2">${model.emptyResults}</p>`;
  const rows = model.recent.map(({ date, outcome, tone }) => `<li class="profile-result-row"><span class="t-micro ink-3">${date}</span><strong class="t-label f12 ${tone}">${outcome}</strong></li>`).join("");
  return `<ol class="profile-recent-results" aria-label="Recent completed match outcomes">${rows}</ol>`;
}

function statisticsTabsHTML(model: ProfileStatisticsModel) {
  const records = `<section class="profile-personal-records" aria-label="Personal records">${model.records.map(([label, value]) => `<div class="profile-personal-record"><span class="t-micro ink-3">${label}</span><strong class="t-label f12 g100">${value}</strong></div>`).join("")}</section>`;
  const buttons = PROFILE_STAT_TABS.map(({ id, label }, index) => `<button class="profile-stat-tab${index === 0 ? " is-active" : ""}" type="button" role="tab" id="profile-stat-tab-${id}" aria-selected="${index === 0}" aria-controls="profile-stat-panel-${id}" tabindex="${index === 0 ? "0" : "-1"}" data-profile-stat-tab="${id}">${label.replace("&", "&amp;")}</button>`).join("");
  return `<div class="profile-stat-tabs" role="tablist" aria-label="Statistics categories">${buttons}</div>
    <section class="profile-stat-tab-panel" role="tabpanel" id="profile-stat-panel-results" aria-labelledby="profile-stat-tab-results" tabindex="0">${recentResultsHTML(model)}${records}</section>
    <section class="profile-stat-tab-panel" role="tabpanel" id="profile-stat-panel-economy" aria-labelledby="profile-stat-tab-economy" tabindex="0" hidden>${statRecordsHTML(model.economy)}</section>
    <section class="profile-stat-tab-panel" role="tabpanel" id="profile-stat-panel-deals-events" aria-labelledby="profile-stat-tab-deals-events" tabindex="0" hidden>${statRecordsHTML(model.activity)}</section>`;
}

function statisticsHTML(model: ProfileStatisticsModel) {
  return `<section class="profile-stats-overview panel noise" aria-label="Statistics overview"><div><span class="t-micro g400">PERFORMANCE</span><h2 class="t-section g100">Statistics</h2></div><div class="profile-stats-headline">${model.headline.map(([label, value, tone]) => `<div class="profile-stats-kpi"><span class="t-micro ink-3">${label}</span><strong class="t-label f18 ${tone}">${value}</strong></div>`).join("")}</div></section>
    <div class="profile-stats-categories">${statisticsTabsHTML(model)}</div>`;
}

const ROOT = "#profile-statistics-content";
const TAB = "[data-profile-stat-tab]";

function isStatTab(value: string | undefined): value is StatTab {
  return PROFILE_STAT_TABS.some(tab => tab.id === value);
}

function onStatisticsClick(event: Event) {
  if (!(event.target instanceof Element) || !(event.currentTarget instanceof HTMLElement)) return;
  const button = event.target.closest<HTMLButtonElement>(TAB);
  const selected = button?.dataset.profileStatTab;
  if (!button || !isStatTab(selected)) return;
  const root = event.currentTarget;
  root.querySelectorAll<HTMLButtonElement>(TAB).forEach((tab) => {
    const active = tab === button;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  root.querySelectorAll<HTMLElement>(".profile-stat-tab-panel").forEach((panel) => {
    panel.hidden = panel.id !== `profile-stat-panel-${selected}`;
  });
  button.focus({ preventScroll: true });
}

function onStatisticsKeydown(event: KeyboardEvent) {
  if (!(event.target instanceof Element)) return;
  const tablist = event.target.closest<HTMLElement>(".profile-stat-tabs");
  if (tablist) focusProfileTabWithKey(event, tablist, TAB);
}

export function createProfileStatistics(host: ProfileStatisticsHost) {
  let revision = 0;
  const rootElement = () => host.getDocument().querySelector<HTMLElement>(ROOT);

  function profileStatisticsHTML(ctx: ProfileStatisticsContext) {
    return statisticsHTML(profileStatisticsModel(ctx, host.patrolEnabled));
  }

  function renderProfileStatistics() {
    const root = rootElement();
    if (!root) return;
    const model = profileStatisticsModel(summarizeProfileStatistics(host.getAccount()), host.patrolEnabled);
    // A summary refresh reopens Results in both implementations, as before.
    if (!host.renderClientSlot("profileStatistics", root, { ...model, revision: ++revision })) root.innerHTML = statisticsHTML(model);
    host.hydrateSprites(root);
  }

  function bindProfileStatisticsControls() {
    const root = rootElement();
    root?.addEventListener("click", onStatisticsClick);
    root?.addEventListener("keydown", onStatisticsKeydown);
  }

  return { profileStatisticsHTML, renderProfileStatistics, bindProfileStatisticsControls };
}
