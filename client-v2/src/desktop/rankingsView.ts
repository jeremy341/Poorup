// Original and React desktop Rankings preserve the same viewer-filtered
// snapshot and public row model, for the page and the in-game modal.
import { rankingsPageSlice, rankingDescription, rankingValueLabel } from "./rankingModel.js";
import type { createRankingModel, RankingMetric, RankingRow, RankingsPageModel, RankingScope, RankingsState, RankingWindow } from "./rankingModel.js";
import type { PixelFace } from "./lobbySetup.js";

interface RankingsViewHost {
  readonly state: RankingsState;
  getDocument(): Document;
  escape(value: unknown): string;
  avatarFaceView(row: RankingRow, size: number, seed: number): PixelFace;
  avatarHTML(row: RankingRow, size: number, seed: number): string;
  hasClientRenderer(slot: "rankingsPage"): boolean;
  renderClientSlot(slot: "rankingsPage", card: HTMLElement, model: RankingsPageModel): boolean;
  mountResponsiveRankingControls(card: HTMLElement, options: {
    pageSurface: boolean; surfaceKey?: "page" | "modal"; expanded?: boolean; query?: string; results?: string;
  }): void;
  surfaceCard(target: string, fallback: "#rankings-card"): HTMLElement | null;
  tableReturnBarHTML(id: "rankings-close", label: "Rankings"): string;
}

type RankingViewModel = Pick<ReturnType<typeof createRankingModel>, "RANKING_LABELS" | "RANKING_ORDER" | "normalizeRankingMetric" | "leaderboardCurrentRows">;

export function createRankingsView(host: RankingsViewHost, model: RankingViewModel) {
  const { state, escape: esc, avatarFaceView, avatarHTML, hasClientRenderer, renderClientSlot,
    mountResponsiveRankingControls, surfaceCard, tableReturnBarHTML } = host;
  const { RANKING_LABELS, RANKING_ORDER, normalizeRankingMetric, leaderboardCurrentRows } = model;
  const SCOPE_CHOICES = [["all", "ALL TIME"], ["month", "30 DAYS"], ["friends", "FRIENDS"]] as const;
  const METRIC_CHOICES = RANKING_ORDER.map(id => ({ id, label: String(RANKING_LABELS[id]) }));
  let pageRevision = 0;

  function rankingMetricNavigationHTML(metric: RankingMetric) {
    const selected = normalizeRankingMetric(metric);
    const options = RANKING_ORDER.map(value => `<option value="${value}"${value === selected ? " selected" : ""}>${RANKING_LABELS[value]}</option>`).join("");
    return `<div class="ranking-metric-navigation"><label class="ranking-metric-picker"><span class="t-micro ink-3">RANKING METRIC</span><select class="field" data-ranking-metric>${options}</select></label></div>`;
  }

  function rankingSelfBits(currentRows: readonly RankingRow[]) {
    const selfId = state.account?.account?.id;
    const selfUsername = state.account?.account?.username;
    const selfIndex = selfId || selfUsername
      ? currentRows.findIndex((row) => row.accountId === selfId || row.accountId === selfUsername || row.username === selfUsername)
      : -1;
    const selfRow = selfIndex >= 0 ? currentRows[selfIndex] ?? null : null;
    const selfRank = selfRow ? `#${selfIndex + 1}` : "-";
    return { selfRow, selfRank };
  }

  function rankingSelfTone(selfRow: RankingRow | null): RankingsPageModel["self"]["tone"] {
    if (selfRow) return "green";
    return "g-muted";
  }

  function rankingSelfStat(selfRow: RankingRow | null) {
    if (!selfRow) return state.account?.account ? "NOT RANKED YET" : "SIGN IN TO TRACK";
    const value = rankingValueLabel(state.leaderboard.metric, selfRow.value);
    return `${value} · ${RANKING_LABELS[state.leaderboard.metric]}`;
  }

  function scopeLabel() {
    if (state.leaderboard.scope === "month") return "30 DAYS";
    if (state.leaderboard.scope === "friends") return "FRIENDS";
    return "ALL TIME";
  }

  function generatedLabel() {
    if (leaderboardRefreshing()) return "REFRESHING…";
    if (leaderboardStale()) return "STALE · LAST SYNC";
    return state.leaderboard.generatedAt ? `SYNCED ${new Date(state.leaderboard.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "WAITING FOR SERVER";
  }

  function leaderboardRefreshing() {
    return state.leaderboard.loading && (state.leaderboard.stale || state.leaderboard.rows?.length);
  }

  function leaderboardStale() {
    return state.leaderboard.error && state.leaderboard.stale;
  }

  function rankingsShellClass(pageSurface: boolean) {
    if (pageSurface) return "rankings-page-shell is-page";
    return "rankings-page-shell is-modal";
  }

  function rankingsCloseButton(pageSurface: boolean) {
    if (pageSurface) return "";
    return tableReturnBarHTML("rankings-close", "Rankings");
  }

  function scopesTabs() {
    return SCOPE_CHOICES.map(([id, label]) => `<button class="ranking-scope${state.leaderboard.scope === id ? " is-active" : ""}" type="button" data-ranking-scope="${id}" aria-pressed="${state.leaderboard.scope === id}"><span class="t-label f11">${label}</span></button>`).join("");
  }

  function ledgerEmptyHTML() {
    if (state.leaderboard.loading) {
      const placeholders = Array.from({ length: 4 }, () => `<span class="ranking-loading-row"><span></span><span></span><span></span></span>`).join("");
      return `<div class="social-empty ranking-loading" role="status" aria-live="polite"><p class="t-body ink-2">SYNCING VERIFIED RECORDS…</p><div class="ranking-loading-rows" aria-hidden="true">${placeholders}</div></div>`;
    }
    if (state.leaderboard.error) return rankingErrorHTML(state.leaderboard.error);
    const { title, hint, showAll } = ledgerEmptyCopy(state.leaderboard.scope);
    const scopeReset = showAll ? `<button class="btn-dark" type="button" data-ranking-scope="all"><span class="t-label f11">SHOW ALL-TIME RANKINGS</span></button>` : "";
    return `<div class="social-empty ranking-empty-state"><p class="t-body ink-2">${title}</p><p class="t-body ink-3">${hint}</p>${scopeReset}</div>`;
  }

  // Every empty ranking says what to do next; narrower scopes can reset to all-time.
  function ledgerEmptyCopy(scope: RankingScope) {
    if (scope === "friends") return { title: "NONE OF YOUR FRIENDS ARE RANKED YET.", hint: "Add friends from the Social tab, or look at everyone.", showAll: true };
    if (scope === "month") return { title: "NO VERIFIED MATCHES IN THE LAST 30 DAYS.", hint: "Finish a match while signed in to get on this ledger, or look at the all-time view.", showAll: true };
    return { title: "NO VERIFIED PLAYERS YET.", hint: "Sign in and finish a match to claim the first spot on the ledger.", showAll: false };
  }

  function rankingErrorHTML(message: string) {
    return `<div class="social-empty ranking-error" role="alert"><p class="t-body ink-2">${esc(message)}</p><button class="btn-dark" type="button" data-ranking-retry><span class="t-label f11">TRY AGAIN</span></button></div>`;
  }

  function ledgerStatusHTML() {
    if (state.leaderboard.loading) return `<p class="t-micro ink-3" data-ranking-status aria-live="polite">REFRESHING… LAST VERIFIED SNAPSHOT SHOWN.</p>`;
    if (state.leaderboard.error) return `${rankingErrorHTML(`${state.leaderboard.error} LAST VERIFIED SNAPSHOT SHOWN.`)}`;
    return "";
  }

  function rankingTrend(row: RankingRow) {
    const trend = row.trend || { direction: "flat", delta: 0 };
    const label = trend.direction === "up" ? "TREND UP" : trend.direction === "down" ? "TREND DOWN" : "TREND FLAT";
    const delta = trend.delta ? ` · ${trend.delta > 0 ? "+" : ""}${trend.delta}` : "";
    return { ...trend, label, delta };
  }

  function ledgerRowHTML(row: RankingRow, index: number) {
    const trend = rankingTrend(row);
    const valueClass = state.leaderboard.metric === "rate" ? "g300" : "green";
    const rankClass = index === 0 ? " is-first-place" : index === 1 ? " is-second-place" : index === 2 ? " is-third-place" : "";
    return `<button class="ranking-row${rankClass}" type="button" data-ranking-player="${esc(row.accountId)}"><span class="ranking-place t-label f13">${String(index + 1).padStart(2, "0")}</span><span class="ranking-avatar">${avatarHTML(row, 3, index)}</span><span class="ranking-player"><strong class="t-label f12 g100">${esc(row.displayName)}</strong><span class="t-micro ink-3">@${esc(row.username)} · ${row.games} GAMES · ${row.wins} WINS</span><span class="t-micro ranking-trend ranking-trend-${trend.direction}" aria-label="${trend.label}">${trend.label}${trend.delta}</span></span><strong class="ranking-value t-label f16 ${valueClass}">${rankingValueLabel(state.leaderboard.metric, row.value)}</strong></button>`;
  }

  function ledgerRowsHTML(currentRows: readonly RankingRow[]) {
    if (!currentRows.length) return ledgerEmptyHTML();
    const window = rankingsPageSlice(currentRows, state.leaderboard.page);
    state.leaderboard.page = window.page;
    return `${ledgerStatusHTML()}${window.rows.map((row, index) => ledgerRowHTML(row, window.start + index)).join("")}`;
  }

  function rankingPaginationHTML(currentRows: readonly RankingRow[]) {
    const window = rankingsPageSlice(currentRows, state.leaderboard.page);
    if (window.pageCount <= 1) return "";
    return `<nav class="ranking-pagination" aria-label="Leaderboard pages"><button class="btn-dark" type="button" data-ranking-page="-1" aria-label="Previous leaderboard page" ${window.page === 0 ? "disabled" : ""}><span class="t-label f11">PREVIOUS</span></button><span class="t-micro ink-3" aria-live="polite">PAGE ${window.page + 1} OF ${window.pageCount}</span><button class="btn-dark" type="button" data-ranking-page="1" aria-label="Next leaderboard page" ${window.page >= window.pageCount - 1 ? "disabled" : ""}><span class="t-label f11">NEXT</span></button></nav>`;
  }

  function rankingSearchResultsHTML() {
  if (state.rankingSearchLoading) return `<span class="t-micro ink-3" data-ranking-search-status aria-live="polite">SEARCHING…</span>`;
  if (state.rankingSearchError) return `<span class="t-micro red" data-ranking-search-status role="alert">${esc(state.rankingSearchError)}</span>`;
  return Array.isArray(state.rankingSearchResults) && state.rankingSearchResults.length
      ? state.rankingSearchResults.map((player) => `<button class="ranking-search-result" type="button" data-ranking-player="${esc(player.id)}"><span class="t-label f12 g100">${esc(player.displayName)}</span><span class="t-micro ink-3">@${esc(player.username)}</span><span class="t-label f11 g300">VIEW</span></button>`).join("")
      : state.rankingSearchQuery ? `<span class="t-micro ink-3">NO EXACT USERNAME MATCH.</span>` : "";
  }

  function lookupModel(): RankingsPageModel["search"]["lookup"] {
    if (state.rankingSearchLoading) return { kind: "loading" };
    if (state.rankingSearchError) return { kind: "error", message: String(state.rankingSearchError) };
    const results = state.rankingSearchResults;
    if (Array.isArray(results) && results.length) return {
      kind: "results",
      players: results.map(({ id, displayName, username }) => ({ id: String(id ?? ""), displayName: String(displayName ?? ""), username: String(username ?? "") })),
    };
    return { kind: state.rankingSearchQuery ? "empty" : "idle" };
  }

  function rankRowModel(row: RankingRow, index: number, metric: RankingMetric) {
    const trend = rankingTrend(row);
    return {
      id: String(row.accountId ?? ""),
      place: String(index + 1).padStart(2, "0"),
      avatar: avatarFaceView(row, 3, index),
      displayName: String(row.displayName ?? ""),
      byline: `@${row.username ?? ""} · ${row.games} GAMES · ${row.wins} WINS`,
      trend: { label: trend.label, text: trend.label + trend.delta, direction: String(trend.direction) },
      value: rankingValueLabel(metric, row.value),
    };
  }

  function ledgerModel(window: RankingWindow<RankingRow>, metric: RankingMetric): RankingsPageModel["ledger"] {
    const { loading, error, scope } = state.leaderboard;
    if (window.total) return {
      kind: "rows",
      rows: window.rows.map((row, i) => rankRowModel(row, window.start + i, metric)),
      refresh: Boolean(loading),
      error: !loading && error ? `${error} LAST VERIFIED SNAPSHOT SHOWN.` : null,
    };
    if (loading) return { kind: "loading" };
    if (error) return { kind: "error", message: String(error) };
    return { kind: "empty", ...ledgerEmptyCopy(scope) };
  }

  // The native controller remains the only consumer of snapshots, viewer
  // identity, session changes and search ACKs. Pass the renderer only the
  // viewer's already-filtered page of public rows, and the rendered self label.
  function rankingsPageModel(window: RankingWindow<RankingRow>, self: ReturnType<typeof rankingSelfBits>, pageSurface: boolean): RankingsPageModel {
    const { metric, scope } = state.leaderboard;
    return {
      revision: ++pageRevision,
      table: pageSurface ? null : { room: String(state.roomCode || "") },
      self: { rank: self.selfRank, tone: rankingSelfTone(self.selfRow), stat: rankingSelfStat(self.selfRow) },
      syncLabel: generatedLabel(),
      scope: { id: scope, label: scopeLabel(), choices: SCOPE_CHOICES.map(([id, label]) => ({ id, label })) },
      metric: { id: normalizeRankingMetric(metric), label: String(RANKING_LABELS[metric]),
        description: rankingDescription(metric), choices: METRIC_CHOICES },
      valueTone: metric === "rate" ? "g300" : "green",
      page: { number: window.page + 1, total: window.total, count: window.pageCount },
      search: { expanded: state.rankingSearchExpanded === true, query: String(state.rankingSearchQuery || ""), lookup: lookupModel() },
      ledger: ledgerModel(window, metric),
    };
  }

  function renderRankingsSurface(target = "#rankings-card") {
    const card = surfaceCard(target, "#rankings-card");
    const pickerFocused = card?.querySelector("[data-ranking-metric]") === host.getDocument().activeElement;
    if (!card) return;
    const pageSurface = card.id === "rankings-page-content";
    const snapshots = state.leaderboard.snapshots || {};
    const currentRows = leaderboardCurrentRows(snapshots);
    const currentPage = rankingsPageSlice(currentRows, state.leaderboard.page);
    state.leaderboard.page = currentPage.page;
    const self = rankingSelfBits(currentRows);
    if (hasClientRenderer("rankingsPage")) {
      // Request status notes are appended to the card itself. Rewriting the
      // markup drops them; React only replaces its own nodes.
      card.querySelector(":scope > .action-status")?.remove();
      renderClientSlot("rankingsPage", card, rankingsPageModel(currentPage, self, pageSurface));
      // There is no placeholder to fill in React. This only preserves the
      // page's responsive observer and avoids two owners of the search form.
      if (pageSurface) mountResponsiveRankingControls(card, { pageSurface });
      if (pickerFocused) card.querySelector<HTMLElement>("[data-ranking-metric]")?.focus({ preventScroll: true });
      return;
    }
    const selfRank = self.selfRank;
    const selfTone = rankingSelfTone(self.selfRow);
    const selfStat = rankingSelfStat(self.selfRow);
    const scopes = scopesTabs();
    const rows = ledgerRowsHTML(currentRows);
    const syncLabel = generatedLabel();
    const shellClass = rankingsShellClass(pageSurface);
    const closeBtn = rankingsCloseButton(pageSurface);
    const surfaceKey = pageSurface ? "page" : "modal";
    card.innerHTML = `<div class="${shellClass}">${closeBtn}<section class="rankings-hero panel noise"><div class="rankings-hero-mark"><img src="/assets/rankings-podium.svg" alt="" width="32" height="32"></div><div class="rankings-hero-copy"><h2 class="t-section g100" id="rankings-${surfaceKey}-title">Global Rankings</h2><span class="t-micro g400">PARLOR RECORDS · VERIFIED</span><p class="t-body ink-2" id="rankings-${surfaceKey}-description">One clear ledger for the people who keep finishing the table.</p></div><div class="rankings-hero-stats"><div class="rankings-hero-stat"><span class="t-micro ink-3">YOUR RANK</span><strong class="t-label f20 ${selfTone}">${selfRank}</strong><span class="t-micro ink-3">${selfStat}</span></div><div class="rankings-hero-stat"><span class="t-micro ink-3">DATA</span><strong class="t-label f12 g300">${syncLabel}</strong><span class="t-micro ink-3">SERVER SNAPSHOT</span></div></div></section><div class="rankings-search-slot"></div><div class="rankings-main-grid" data-ranking-layout><section class="rankings-stage panel noise" data-ranking-stage tabindex="0" aria-labelledby="rankings-${surfaceKey}-ledger-title"><div class="rankings-stage-head"><div class="rankings-stage-copy"><h3 class="t-section g100" id="rankings-${surfaceKey}-ledger-title">${RANKING_LABELS[state.leaderboard.metric]} standings</h3><p class="t-body ink-2" id="rankings-${surfaceKey}-metric-description" aria-live="polite">${rankingDescription(state.leaderboard.metric)}</p></div></div><div class="rankings-stage-toolbar">${rankingMetricNavigationHTML(state.leaderboard.metric)}<div class="ranking-scopes" role="toolbar" aria-label="Time filter">${scopes}</div><span class="ranking-stage-count" aria-live="polite">${currentRows.length} ${currentRows.length === 1 ? "PLAYER" : "PLAYERS"}</span></div><div class="ranking-list thin-scroll" role="region" aria-busy="${Boolean(state.leaderboard.loading)}" aria-label="${scopeLabel()} ${RANKING_LABELS[state.leaderboard.metric]} leaderboard">${rows}</div>${rankingPaginationHTML(currentRows)}</section></div></div>`;
    mountResponsiveRankingControls(card, { pageSurface, surfaceKey, expanded: state.rankingSearchExpanded, query: state.rankingSearchQuery, results: rankingSearchResultsHTML() });
    if (pickerFocused) card.querySelector<HTMLElement>("[data-ranking-metric]")?.focus({ preventScroll: true });
  }

  return { rankingMetricNavigationHTML, renderRankingsSurface };
}
