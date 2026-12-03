export function createRankingsControls(host) {
    const { state, rankingOrder: RANKING_ORDER, closeSurface, leaveRoomForHome, openPlayerSurface, openRankingsSurface, renderRankingsSurface, requestLeaderboardSnapshot } = host;
    let rankingSearchRequestId = 0;
    let rankingSearchTimer = null;
    function rankingScopeInGame() {
        return ["setup", "lobby", "playing"].includes(state.phase);
    }
    function onRankingScope(scope, inGameModal) {
        const value = scope.dataset.rankingScope;
        if (value !== "all" && value !== "friends" && value !== "month")
            return;
        if (inGameModal) {
            state.leaderboard.scope = value;
            renderRankingsSurface("#rankings-card");
            requestLeaderboardSnapshot("#rankings-card");
            return;
        }
        openRankingsSurface(state.leaderboard.metric, value);
    }
    function focusRankingStep(surface, direction) {
        host.onNextFrame(() => {
            const button = host.getDocument().querySelector(`${surface} [data-ranking-step="${direction}"]`);
            button?.focus({ preventScroll: true });
        });
    }
    function focusRankingPage(surface, direction) {
        host.onNextFrame(() => {
            const fallback = direction === "1" ? "-1" : "1";
            const button = host.getDocument().querySelector(`${surface} [data-ranking-page="${direction}"]:not(:disabled)`)
                || host.getDocument().querySelector(`${surface} [data-ranking-page="${fallback}"]:not(:disabled)`);
            button?.focus({ preventScroll: true });
        });
    }
    function onRankingStep(step, inGameModal, surface) {
        const current = Math.max(0, RANKING_ORDER.indexOf(state.leaderboard.metric));
        const next = (current + step + RANKING_ORDER.length) % RANKING_ORDER.length;
        state.leaderboard.metric = RANKING_ORDER[next] ?? "wins";
        if (inGameModal) {
            renderRankingsSurface(surface);
            requestLeaderboardSnapshot(surface);
        }
        else {
            openRankingsSurface(state.leaderboard.metric, state.leaderboard.scope);
        }
        focusRankingStep(surface, String(step > 0 ? 1 : -1));
    }
    function closeRankingsFromEvent(event) {
        if ((event.currentTarget instanceof HTMLElement ? event.currentTarget.id : "") === "rankings-page-content")
            leaveRoomForHome();
        else
            closeSurface("#rankings-modal");
    }
    function focusRankingControl(surface, selector) {
        host.onNextFrame(() => host.getDocument().querySelector(`${surface} ${selector}`)?.focus({ preventScroll: true }));
    }
    function handleRankingClick(event) {
        if (!(event.target instanceof Element))
            return;
        const inGameModal = (event.currentTarget instanceof HTMLElement ? event.currentTarget.id : "") === "rankings-card" && rankingScopeInGame();
        const surface = rankingSearchSurface(event);
        const searchToggle = event.target.closest("[data-ranking-search-toggle]");
        if (searchToggle) {
            state.rankingSearchExpanded = !state.rankingSearchExpanded;
            renderRankingsSurface(surface);
            focusRankingControl(surface, state.rankingSearchExpanded ? "[data-ranking-search-input]" : "[data-ranking-search-toggle]");
            return;
        }
        const step = event.target.closest("[data-ranking-step]");
        if (step) {
            onRankingStep(Number(step.dataset.rankingStep) || 1, inGameModal, surface);
            return;
        }
        const page = event.target.closest("[data-ranking-page]");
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
        const scope = event.target.closest("[data-ranking-scope]");
        if (scope) {
            onRankingScope(scope, inGameModal);
            return;
        }
        const player = event.target.closest("[data-ranking-player]");
        if (player)
            openPlayerSurface(player.dataset.rankingPlayer);
        if (event.target.closest(".rankings-close, #rankings-close"))
            closeRankingsFromEvent(event);
    }
    function handleRankingKeydown(event) {
        if (!(event.target instanceof Element))
            return;
        if (event.target.matches?.("[data-ranking-metric]"))
            return;
        if (!event.target.closest("[data-ranking-stage]"))
            return;
        let step = 0;
        if (event.key === "ArrowLeft")
            step = -1;
        if (event.key === "ArrowRight")
            step = 1;
        if (event.key === "Home")
            step = -RANKING_ORDER.length;
        if (event.key === "End")
            step = RANKING_ORDER.length;
        if (!step)
            return;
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
        }
        else {
            openRankingsSurface(state.leaderboard.metric, state.leaderboard.scope);
        }
        focusRankingStep(surface, String(direction));
    }
    function rankingSearchSurface(event) {
        return (event.currentTarget instanceof HTMLElement ? event.currentTarget.id : "") === "rankings-page-content" ? "#rankings-page-content" : "#rankings-card";
    }
    function handleRankingChange(event) {
        if (!(event.target instanceof HTMLSelectElement) || !event.target.matches("[data-ranking-metric]"))
            return;
        const metric = event.target.value;
        if (!host.isRankingMetric(metric) || metric === state.leaderboard.metric)
            return;
        state.leaderboard.metric = metric;
        state.leaderboard.page = 0;
        const surface = rankingSearchSurface(event);
        requestLeaderboardSnapshot(surface);
        focusRankingControl(surface, "[data-ranking-metric]");
    }
    function handleRankingSubmit(event) {
        if (!(event.target instanceof HTMLFormElement) || !event.target.matches("[data-ranking-search-form]"))
            return;
        event.preventDefault();
        const input = event.target.querySelector("[data-ranking-search-input]");
        state.rankingSearchQuery = String(input?.value || "").trim();
        state.rankingSearchResults = [];
        const surface = rankingSearchSurface(event);
        if (surface === "#rankings-page-content")
            state.rankingSearchExpanded = true;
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
    function onRankingSearchResponse(surface, requestId, response) {
        if (requestId !== rankingSearchRequestId)
            return;
        host.clearTimeout(rankingSearchTimer);
        rankingSearchTimer = null;
        state.rankingSearchLoading = false;
        state.rankingSearchError = response?.success === false ? response.error || "Player search is unavailable." : "";
        state.rankingSearchResults = response?.players || [];
        renderRankingsSurface(surface);
    }
    function bindRankingsListeners() {
        for (const selector of ["#rankings-card", "#rankings-page-content"]) {
            const root = host.getDocument().querySelector(selector);
            root?.addEventListener("click", handleRankingClick);
            root?.addEventListener("keydown", handleRankingKeydown);
            root?.addEventListener("change", handleRankingChange);
            root?.addEventListener("submit", handleRankingSubmit);
        }
    }
    return { bindRankingsListeners };
}
