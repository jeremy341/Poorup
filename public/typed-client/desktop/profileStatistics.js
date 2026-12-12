// Statistics uses the same completed rounds and outcome classification as History.
// Only formatted figures and labels cross into the desktop renderer.
import { accountHistoryList, categoricalOutcome, ownParticipant } from "./profileHistory.js";
import { focusProfileTabWithKey } from "./profileTabKeys.js";
export const PROFILE_STAT_TABS = [
    { id: "results", label: "RESULTS" },
    { id: "economy", label: "ECONOMY" },
    { id: "deals-events", label: "DEALS & EVENTS" },
];
export function formatStatDate(value) {
    if (!value)
        return "NOT RECORDED";
    const date = new Date(value);
    if (Number.isNaN(date.getTime()))
        return "NOT RECORDED";
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" }).toUpperCase();
}
function baseSummary(account) {
    const stats = account?.stats || {};
    const games = Math.max(0, Number(stats.gamesPlayed) || 0);
    const wins = Math.max(0, Math.min(games, Number(stats.wins) || 0));
    const bankruptcies = Math.max(0, Number(stats.bankruptcies) || 0);
    return { account, stats, games, wins, bankruptcies, winShare: games ? Math.round((wins / games) * 100) : 0 };
}
function recordedOwnValue(entry, accountId, key, fallbackKey) {
    const participant = ownParticipant(entry, accountId);
    const value = participant?.[key] ?? entry[fallbackKey ?? key];
    return value != null && Number.isFinite(Number(value)) ? Number(value) : null;
}
function historyValues(history, accountId) {
    const cashValues = history.map((entry) => recordedOwnValue(entry, accountId, "endingCash")).filter((value) => value != null);
    const propertyValues = history.map((entry) => recordedOwnValue(entry, accountId, "propertyCount", "properties")).filter((value) => value != null);
    return {
        averageCash: cashValues.length ? Math.round(cashValues.reduce((sum, value) => sum + value, 0) / cashValues.length) : null,
        bestCash: cashValues.length ? Math.max(...cashValues) : null,
        bestProperties: propertyValues.length ? Math.max(...propertyValues) : null,
    };
}
export function summarizeProfileStatistics(account) {
    const history = accountHistoryList(account);
    return {
        ...baseSummary(account),
        ...historyValues(history, account?.id),
        accountId: account?.id,
        historyLength: history.length,
        chronological: [...history].reverse().slice(-12),
    };
}
function statValue(stats, key, format = String) {
    if (!Object.prototype.hasOwnProperty.call(stats, key))
        return "NOT RECORDED";
    const value = stats[key];
    if (value == null || !Number.isFinite(Number(value)))
        return "NOT RECORDED";
    return format(Number(value));
}
const dollars = (value) => `$${value.toLocaleString()}`;
const ECONOMY_STAT_FIELDS = [
    ["CASINO NET", "casinoNet", dollars],
    ["MARKET P/L", "marketProfit", dollars],
    ["BANK LOANS REPAID", "bankLoanRepayments"],
];
const ACTIVITY_STAT_FIELDS = [
    ["EVENT SURVIVAL", "eventSurvival"],
    ["AUCTION WINS", "auctionWins"],
    ["LOANS GIVEN", "playerLoansGiven"],
    ["EQUITY DEALS", "equityDeals"],
];
function patrolStatFields(stats) {
    const fields = [["PATROL VERIFIED BEST", "patrolVerifiedBest"]];
    if (Number(stats.patrolBest) > 0)
        fields.push(["PATROL LEGACY BEST", "patrolBest"]);
    fields.push(["PATROL VERIFIED ACE RUNS", "patrolVerifiedAceRuns"]);
    if (Number(stats.patrolAceRuns) > 0)
        fields.push(["PATROL LEGACY ACE RUNS", "patrolAceRuns"]);
    return fields;
}
function statisticsGroup(ctx, fields) {
    return fields.map(([label, key, format]) => [label, ctx.account ? statValue(ctx.stats, key, format) : "NOT RECORDED"]);
}
function recentResults(ctx) {
    return ctx.chronological.map((entry) => {
        const outcome = categoricalOutcome(entry, ctx.accountId);
        return {
            date: formatStatDate(entry.completedAt || entry.playedAt),
            outcome,
            tone: outcome === "WIN" ? "green" : outcome === "BANKRUPT" ? "red" : "g100",
        };
    });
}
function headlineStats(ctx) {
    const account = ctx.account;
    return [
        ["ROUNDS", account ? String(ctx.games) : "-", "g100"],
        ["WINS", account ? String(ctx.wins) : "-", "green"],
        ["WIN RATE", account ? `${ctx.winShare}%` : "-", "g300"],
        ["BANKRUPTCIES", account ? String(ctx.bankruptcies) : "-", "g-muted"],
    ];
}
export function profileStatisticsModel(ctx, patrolEnabled) {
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
function statRecordsHTML(items) {
    return `<dl class="profile-stat-list">${items.map(([label, value]) => `<div class="profile-stat-record"><dt class="t-micro ink-3">${label}</dt><dd class="t-label f14 g100">${value}</dd></div>`).join("")}</dl>`;
}
function recentResultsHTML(model) {
    if (!model.recent.length)
        return `<p class="profile-results-empty t-body ink-2">${model.emptyResults}</p>`;
    const rows = model.recent.map(({ date, outcome, tone }) => `<li class="profile-result-row"><span class="t-micro ink-3">${date}</span><strong class="t-label f12 ${tone}">${outcome}</strong></li>`).join("");
    return `<ol class="profile-recent-results" aria-label="Recent completed match outcomes">${rows}</ol>`;
}
function statisticsTabsHTML(model) {
    const records = `<section class="profile-personal-records" aria-label="Personal records">${model.records.map(([label, value]) => `<div class="profile-personal-record"><span class="t-micro ink-3">${label}</span><strong class="t-label f12 g100">${value}</strong></div>`).join("")}</section>`;
    const buttons = PROFILE_STAT_TABS.map(({ id, label }, index) => `<button class="profile-stat-tab${index === 0 ? " is-active" : ""}" type="button" role="tab" id="profile-stat-tab-${id}" aria-selected="${index === 0}" aria-controls="profile-stat-panel-${id}" tabindex="${index === 0 ? "0" : "-1"}" data-profile-stat-tab="${id}">${label.replace("&", "&amp;")}</button>`).join("");
    return `<div class="profile-stat-tabs" role="tablist" aria-label="Statistics categories">${buttons}</div>
    <section class="profile-stat-tab-panel" role="tabpanel" id="profile-stat-panel-results" aria-labelledby="profile-stat-tab-results" tabindex="0">${recentResultsHTML(model)}${records}</section>
    <section class="profile-stat-tab-panel" role="tabpanel" id="profile-stat-panel-economy" aria-labelledby="profile-stat-tab-economy" tabindex="0" hidden>${statRecordsHTML(model.economy)}</section>
    <section class="profile-stat-tab-panel" role="tabpanel" id="profile-stat-panel-deals-events" aria-labelledby="profile-stat-tab-deals-events" tabindex="0" hidden>${statRecordsHTML(model.activity)}</section>`;
}
function statisticsHTML(model) {
    return `<section class="profile-stats-overview panel noise" aria-label="Statistics overview"><div><span class="t-micro g400">PERFORMANCE</span><h2 class="t-section g100">Statistics</h2></div><div class="profile-stats-headline">${model.headline.map(([label, value, tone]) => `<div class="profile-stats-kpi"><span class="t-micro ink-3">${label}</span><strong class="t-label f18 ${tone}">${value}</strong></div>`).join("")}</div></section>
    <div class="profile-stats-categories">${statisticsTabsHTML(model)}</div>`;
}
const ROOT = "#profile-statistics-content";
const TAB = "[data-profile-stat-tab]";
function isStatTab(value) {
    return PROFILE_STAT_TABS.some(tab => tab.id === value);
}
function onStatisticsClick(event) {
    if (!(event.target instanceof Element) || !(event.currentTarget instanceof HTMLElement))
        return;
    const button = event.target.closest(TAB);
    const selected = button?.dataset.profileStatTab;
    if (!button || !isStatTab(selected))
        return;
    const root = event.currentTarget;
    root.querySelectorAll(TAB).forEach((tab) => {
        const active = tab === button;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;
    });
    root.querySelectorAll(".profile-stat-tab-panel").forEach((panel) => {
        panel.hidden = panel.id !== `profile-stat-panel-${selected}`;
    });
    button.focus({ preventScroll: true });
}
function onStatisticsKeydown(event) {
    if (!(event.target instanceof Element))
        return;
    const tablist = event.target.closest(".profile-stat-tabs");
    if (tablist)
        focusProfileTabWithKey(event, tablist, TAB);
}
export function createProfileStatistics(host) {
    let revision = 0;
    const rootElement = () => host.getDocument().querySelector(ROOT);
    function profileStatisticsHTML(ctx) {
        return statisticsHTML(profileStatisticsModel(ctx, host.patrolEnabled));
    }
    function renderProfileStatistics() {
        const root = rootElement();
        if (!root)
            return;
        const model = profileStatisticsModel(summarizeProfileStatistics(host.getAccount()), host.patrolEnabled);
        // A summary refresh reopens Results in both implementations, as before.
        if (!host.renderClientSlot("profileStatistics", root, { ...model, revision: ++revision }))
            root.innerHTML = statisticsHTML(model);
        host.hydrateSprites(root);
    }
    function bindProfileStatisticsControls() {
        const root = rootElement();
        root?.addEventListener("click", onStatisticsClick);
        root?.addEventListener("keydown", onStatisticsKeydown);
    }
    return { profileStatisticsHTML, renderProfileStatistics, bindProfileStatisticsControls };
}
