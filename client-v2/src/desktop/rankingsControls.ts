// Browser delegation for the Rankings page and its stock room-modal twin.
// Existing request and player-card hooks are retained, without room authority.
import type { RankingMetric, RankingScope, RankingsState, RankingUser } from "./rankingModel.js";

type RankingSurface = "#rankings-page-content" | "#rankings-card";
interface Reply {
  readonly success?: boolean;
  readonly error?: string;
  readonly players?: readonly RankingUser[];
}
interface RankingsControlsHost {
  readonly state: RankingsState;
  readonly rankingOrder: readonly RankingMetric[];
  readonly requestTimeout: number;
  isRankingMetric(metric: unknown): metric is RankingMetric;
  getDocument(): Document;
  onNextFrame(run: () => void): void;
  setTimeout(run: () => void, ms: number): number;
  clearTimeout(timer: number | null): void;
  emitServer(event: "search-players", payload: { query: string; exact: true }, ack: (response?: Reply) => void): void;
  openRankingsSurface(metric: RankingMetric, scope: RankingScope): void;
  renderRankingsSurface(target: RankingSurface): void;
  requestLeaderboardSnapshot(target: RankingSurface): void;
  openPlayerSurface(id?: string): void;
  leaveRoomForHome(): void;
  closeSurface(selector: "#rankings-modal"): void;
}

export function createRankingsControls(host: RankingsControlsHost) {
  const { state, rankingOrder: RANKING_ORDER, closeSurface, leaveRoomForHome, openPlayerSurface, openRankingsSurface, renderRankingsSurface, requestLeaderboardSnapshot } = host;
  let rankingSearchRequestId = 0;
  let rankingSearchTimer: number | null = null;

  function rankingScopeInGame() {
    return ["setup", "lobby", "playing"].includes(state.phase);
  }

  function onRankingScope(scope: HTMLElement, inGameModal: boolean) {
    const value = scope.dataset.rankingScope;
    if (value !== "all" && value !== "friends" && value !== "month") return;
    if (inGameModal) {
      state.leaderboard.scope = value;
      renderRankingsSurface("#rankings-card");
      requestLeaderboardSnapshot("#rankings-card");
      return;
    }
    openRankingsSurface(state.leaderboard.metric, value);
  }

  function focusRankingStep(surface: RankingSurface, direction: string) {
    host.onNextFrame(() => {
      const button = host.getDocument().querySelector<HTMLElement>(`${surface} [data-ranking-step="${direction}"]`);
      button?.focus({ preventScroll: true });
    });
  }

  function focusRankingPage(surface: RankingSurface, direction: string) {
    host.onNextFrame(() => {
      const fallback = direction === "1" ? "-1" : "1";
      const button = host.getDocument().querySelector<HTMLElement>(`${surface} [data-ranking-page="${direction}"]:not(:disabled)`)
        || host.getDocument().querySelector<HTMLElement>(`${surface} [data-ranking-page="${fallback}"]:not(:disabled)`);
      button?.focus({ preventScroll: true });
    });
  }

  function onRankingStep(step: number, inGameModal: boolean, surface: RankingSurface) {
    const current = Math.max(0, RANKING_ORDER.indexOf(state.leaderboard.metric));
    const next = (current + step + RANKING_ORDER.length) % RANKING_ORDER.length;
    state.leaderboard.metric = RANKING_ORDER[next] ?? "wins";
    if (inGameModal) {
      renderRankingsSurface(surface);
      requestLeaderboardSnapshot(surface);
    } else {
      openRankingsSurface(state.leaderboard.metric, state.leaderboard.scope);
    }
    focusRankingStep(surface, String(step > 0 ? 1 : -1));
  }

  function closeRankingsFromEvent(event: Event) {
    if ((event.currentTarget instanceof HTMLElement ? event.currentTarget.id : "") === "rankings-page-content") leaveRoomForHome();
    else closeSurface("#rankings-modal");
  }

  function focusRankingControl(surface: RankingSurface, selector: string) {
    host.onNextFrame(() => host.getDocument().querySelector<HTMLElement>(`${surface} ${selector}`)?.focus({ preventScroll: true }));
  }

  function handleRankingClick(event: Event) {
    if (!(event.target instanceof Element)) return;
    const inGameModal = (event.currentTarget instanceof HTMLElement ? event.currentTarget.id : "") === "rankings-card" && rankingScopeInGame();
    const surface = rankingSearchSurface(event);
    const searchToggle = event.target.closest("[data-ranking-search-toggle]");
    if (searchToggle) {
      state.rankingSearchExpanded = !state.rankingSearchExpanded;
      renderRankingsSurface(surface);
      focusRankingControl(surface, state.rankingSearchExpanded ? "[data-ranking-search-input]" : "[data-ranking-search-toggle]");
      return;
    }
    const step = event.target.closest<HTMLButtonElement>("[data-ranking-step]");
    if (step) {
      onRankingStep(Number(step.dataset.rankingStep) || 1, inGameModal, surface);
      return;
    }
    const page = event.target.closest<HTMLButtonElement>("[data-ranking-page]");
    if (page && !page.disabled) {
      state.leaderboard.page = Math.max(0, state.leaderboard.page + (Number(page.dataset.rankingPage) || 0));
      renderRankingsSurface(surface);
      focusRankingPage(surface, String(Number(page.dataset.rankingPage) > 0 ? 1 : -1));
      return;
    }
    if (event.target.closest("[data-ranking-retry]")) {
      requestLeaderboardSnapshot(surface);
      return;
    }
    const scope = event.target.closest<HTMLButtonElement>("[data-ranking-scope]");
    if (scope) { onRankingScope(scope, inGameModal); return; }
    const player = event.target.closest<HTMLButtonElement>("[data-ranking-player]");
    if (player) openPlayerSurface(player.dataset.rankingPlayer);
    if (event.target.closest(".rankings-close, #rankings-close")) closeRankingsFromEvent(event);
  }

  function handleRankingKeydown(event: KeyboardEvent) {
    if (!(event.target instanceof Element)) return;
    if (event.target.matches?.("[data-ranking-metric]")) return;
    if (!event.target.closest("[data-ranking-stage]")) return;
    let step = 0;
    if (event.key === "ArrowLeft") step = -1;
    if (event.key === "ArrowRight") step = 1;
    if (event.key === "Home") step = -RANKING_ORDER.length;
    if (event.key === "End") step = RANKING_ORDER.length;
    if (!step) return;
    event.preventDefault();
    const current = Math.max(0, RANKING_ORDER.indexOf(state.leaderboard.metric));
    const next = event.key === "Home" ? 0 : event.key === "End" ? RANKING_ORDER.length - 1 : (current + step + RANKING_ORDER.length) % RANKING_ORDER.length;
    const direction = next > current || event.key === "End" ? 1 : -1;
    const surface = (event.currentTarget instanceof HTMLElement ? event.currentTarget.id : "") === "rankings-page-content" ? "#rankings-page-content" : "#rankings-card";
    const inGameModal = (event.currentTarget instanceof HTMLElement ? event.currentTarget.id : "") === "rankings-card" && rankingScopeInGame();
    state.leaderboard.metric = RANKING_ORDER[next] ?? "wins";
    if (inGameModal) {
      renderRankingsSurface(surface);
      requestLeaderboardSnapshot(surface);
    } else {
      openRankingsSurface(state.leaderboard.metric, state.leaderboard.scope);
    }
    focusRankingStep(surface, String(direction));
  }

  function rankingSearchSurface(event: Event): RankingSurface {
    return (event.currentTarget instanceof HTMLElement ? event.currentTarget.id : "") === "rankings-page-content" ? "#rankings-page-content" : "#rankings-card";
  }

  function handleRankingChange(event: Event) {
    if (!(event.target instanceof HTMLSelectElement) || !event.target.matches("[data-ranking-metric]")) return;
    const metric = event.target.value;
    if (!host.isRankingMetric(metric) || metric === state.leaderboard.metric) return;
    state.leaderboard.metric = metric;
    state.leaderboard.page = 0;
    const surface = rankingSearchSurface(event);
    requestLeaderboardSnapshot(surface);
    focusRankingControl(surface, "[data-ranking-metric]");
  }

  function handleRankingSubmit(event: Event) {
    if (!(event.target instanceof HTMLFormElement) || !event.target.matches("[data-ranking-search-form]")) return;
    event.preventDefault();
    const input = event.target.querySelector<HTMLInputElement>("[data-ranking-search-input]");
    state.rankingSearchQuery = String(input?.value || "").trim();
    state.rankingSearchResults = [];
    const surface = rankingSearchSurface(event);
    if (surface === "#rankings-page-content") state.rankingSearchExpanded = true;
    rankingSearchRequestId += 1;
    const requestId = rankingSearchRequestId;
    state.rankingSearchLoading = false;
    state.rankingSearchError = "";
    host.clearTimeout(rankingSearchTimer);
    if (state.rankingSearchQuery.length < 3) {
      renderRankingsSurface(surface);
      return;
    }
    state.rankingSearchLoading = true;
    renderRankingsSurface(surface);
    rankingSearchTimer = host.setTimeout(() => onRankingSearchResponse(surface, requestId, { success: false, error: "Player search timed out. Try again." }), host.requestTimeout);
    host.emitServer("search-players", { query: state.rankingSearchQuery, exact: true }, (response) => onRankingSearchResponse(surface, requestId, response));
  }

  function onRankingSearchResponse(surface: RankingSurface, requestId: number, response?: Reply) {
    if (requestId !== rankingSearchRequestId) return;
    host.clearTimeout(rankingSearchTimer);
    rankingSearchTimer = null;
    state.rankingSearchLoading = false;
    state.rankingSearchError = response?.success === false ? response.error || "Player search is unavailable." : "";
    state.rankingSearchResults = response?.players || [];
    renderRankingsSurface(surface);
  }

  function bindRankingsListeners() {
    for (const selector of ["#rankings-card", "#rankings-page-content"] as const) {
      const root = host.getDocument().querySelector<HTMLElement>(selector);
      root?.addEventListener("click", handleRankingClick);
      root?.addEventListener("keydown", handleRankingKeydown);
      root?.addEventListener("change", handleRankingChange);
      root?.addEventListener("submit", handleRankingSubmit);
    }
  }

  return { bindRankingsListeners };
}
