export type Effect = Readonly<{ key: string; label: string; value: string; direction: 'up' | 'down' | '' }>;
export type SpriteName = 'civic' | 'crisis' | 'infrastructure' | 'hourglass' | 'chevronDown' | 'chevronUp' | 'trendUp' | 'trendDown' | 'ballot';
export type EventBannerModel = Readonly<{
  compact: boolean;
  voting: boolean;
  locked: boolean;
  categoryIcon: 'civic' | 'crisis' | 'infrastructure';
  kicker: string;
  title: string;
  compactTitle: string;
  summary: string;
  rounds: string;
  effects: readonly Effect[];
  choices: readonly Readonly<{ id: string; label: string; title: string }>[];
  sprite: (name: SpriteName, size: number) => string;
}>;
export type EventRibbonModel = Readonly<{ title: string; cue: string }>;


// Runtime projections for an optional server headline. The server still owns
// activation, duration, room voter identity and the final voted policy.
interface EventChoice {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
}
interface GlobalEventView {
  readonly id?: string;
  readonly phase?: string;
  readonly category?: string;
  readonly title?: string;
  readonly summary?: string;
  readonly effects?: Readonly<Record<string, unknown>> | null;
  readonly roundsRemaining?: number | null;
  readonly startedRound?: number | null;
  readonly voteRound?: number | null;
  readonly choices?: readonly EventChoice[] | null;
  readonly votes?: Readonly<Record<string, string>> | null;
}
interface EventAnnouncementState {
  globalEventAnnouncementRoomCode?: string;
  globalEventAnnouncementGameStarted?: boolean;
  lastAnnouncedGlobalEventKey?: string;
}
interface EventClientState extends EventAnnouncementState {
  readonly globalEvent?: GlobalEventView | null;
  readonly globalEventVotePending?: boolean;
  readonly phase: string;
  readonly roomCode?: string;
  readonly gameStarted?: boolean;
  readonly players: readonly { readonly id: string; readonly serverId?: string }[];
  globalEventCompact?: boolean;
}
interface EventEnvironment {
  readonly state: EventClientState;
  document(): Document | undefined;
  window(): Pick<Window,'addEventListener'> | undefined;
  formatMoney(value: unknown): string;
  escapeText(value: unknown): string;
  spriteHTML(name: SpriteName, size: number): string;
  hasEventBanner(): boolean;
  renderEventBanner(target: HTMLElement, model: EventBannerModel): boolean;
  renderEventRibbon(target: HTMLElement, model: EventRibbonModel): boolean;
}

export function observeGlobalEventAnnouncement(
  clientState: EventAnnouncementState, event: GlobalEventView | null | undefined,
  { roomCode = "", gameStarted = false }: { roomCode?: string; gameStarted?: boolean } = {},
) {
  const normalizedRoom = String(roomCode || "");
  const roomChanged = clientState.globalEventAnnouncementRoomCode !== normalizedRoom;
  const newGameStarted = gameStarted && !clientState.globalEventAnnouncementGameStarted;
  if (roomChanged || newGameStarted) clientState.lastAnnouncedGlobalEventKey = "";
  clientState.globalEventAnnouncementRoomCode = normalizedRoom;
  clientState.globalEventAnnouncementGameStarted = Boolean(gameStarted);

  if (!event || !event.id) return { announce: false, key: "" };
  if (event.phase !== "voting" && event.phase !== "warning") {
    return { announce: false, key: "" };
  }
  const eventRound = event.startedRound ?? event.voteRound ?? null;
  const key = JSON.stringify([normalizedRoom, String(event.id), eventRound]);
  if (clientState.lastAnnouncedGlobalEventKey === key) return { announce: false, key };
  clientState.lastAnnouncedGlobalEventKey = key;
  return { announce: true, key };
}


export function createGlobalEventController(env: EventEnvironment) {
  const { state, formatMoney, escapeText: esc, spriteHTML } = env;
  const $ = <E extends HTMLElement = HTMLElement>(selector: string) => env.document()?.querySelector<E>(selector) ?? null;
  const setText = (selector: string, value: string) => {
    const node = $(selector);
    if (node) node.textContent = value;
  };

  let isCompact = Boolean(state.globalEventCompact);
  let listenerAttached = false;
  let ribbonTimer: ReturnType<typeof setTimeout> | null = null;
  let ribbonEventKey = "";
  let delayedBannerKey = "";

  function eventVisible(event: GlobalEventView | null | undefined): event is GlobalEventView {
    if (state.phase !== "playing") return false;
    return Boolean(event);
  }

  function globalEventAccent(category: string | undefined): string {
    if (category === "CIVIC") return "#d9a62f";
    if (category === "INFRASTRUCTURE") return "#286ea1";
    return "#d74438";
  }

  function categorySpriteName(category: string | undefined): EventBannerModel["categoryIcon"] {
    if (category === "CIVIC") return "civic";
    if (category === "INFRASTRUCTURE") return "infrastructure";
    return "crisis";
  }

  function globalEventKicker(event: GlobalEventView): string {
    if (event.phase === "voting") return "TABLE VOTE";
    return `${event.category} · GLOBAL EVENT`;
  }

  function renderGlobalEventHead(event: GlobalEventView, banner: HTMLElement): void {
    banner.style.setProperty("--event-accent", globalEventAccent(event.category));
    const emblemEl = $("#global-event-emblem");
    if (emblemEl) emblemEl.innerHTML = spriteHTML(categorySpriteName(event.category), 2);
    setText("#global-event-kicker", globalEventKicker(event));
    setText("#global-event-title", String(event.title || "GLOBAL EVENT"));
    setText("#global-event-copy", String(event.summary || "The table is under a global effect."));
  }

  function renderGlobalEventTimer() {
    const timerIcon = $("#global-event-timer-icon");
    if (timerIcon && !timerIcon.hasChildNodes()) {
      timerIcon.innerHTML = spriteHTML("hourglass", 2);
    }
  }

  const EFFECT_LABELS: Readonly<Record<string, string>> = {
    rentMultiplier: "RENTS",
    constructionBlocked: "BUILDING FROZEN",
    buildingSaleMultiplier: "BUILDING SALES",
    propertyValueMultiplier: "PROPERTY VALUE",
    bankLoansBlocked: "BANK LOANS",
    mortgagesBlocked: "MORTGAGES",
    taxMultiplier: "TAXES",
    buildingCostMultiplier: "BUILDING COST",
    loanPremiumMultiplier: "LOAN PREMIUM",
    airportRentMultiplier: "AIRPORT RENT",
    airportCardsBlocked: "AIRPORT CARDS",
    premiumRentMultiplier: "PREMIUM RENT",
    leaderRentMultiplier: "LEADER RENT",
    rentCap: "RENT CAP",
    buildingLimitPerTurn: "BUILD LIMIT",
    bankActionsBlocked: "BANK ACTIONS",
    auctionBlocked: "AUCTIONS",
    utilityRentMultiplier: "UTILITY RENT",
    marketPriceMultiplier: "MARKET PRICE",
    marketVolatility: "MARKET VOLATILITY",
    casinoMaxBet: "CASINO MAX BET",
    casinoEntryFee: "CASINO FEE",
    tradingEnabled: "MARKET TRADING",
    loanSettlementMultiplier: "LOAN SETTLEMENT",
    rentControlStipend: "RENT STIPEND",
    cashMultiplier: "CASH RESERVES",
  };

  const FIXED_EFFECT_KEYS = ["rentCap", "buildingLimitPerTurn", "casinoMaxBet", "casinoEntryFee", "buildingMaintenance", "rentControlStipend"];
  const CURRENCY_EFFECT_KEYS = ["casinoMaxBet", "casinoEntryFee", "buildingMaintenance", "rentControlStipend"];

  function effectLabel(key: string): string {
    const label = EFFECT_LABELS[key];
    if (label) return label;
    return key.replaceAll(/([A-Z])/g, " $1").toUpperCase();
  }

  function booleanEffectText(value: boolean): string {
    if (value) return "ON";
    return "OFF";
  }

  function percentEffectText(value: unknown): string {
    const delta = Math.round((Number(value) - 1) * 100);
    if (delta === 0) return "100%";
    const sign = delta > 0 ? "+" : "";
    return `${sign}${delta}%`;
  }

  function effectShownValue(key: string, value: unknown): string {
    if (typeof value === "boolean") return booleanEffectText(value);
    if (!FIXED_EFFECT_KEYS.includes(key)) return percentEffectText(value);
    if (CURRENCY_EFFECT_KEYS.includes(key)) return formatMoney(value);
    return String(value);
  }

  function directionSprite(direction: Effect["direction"]): string {
    if (!direction) return "";
    const icon = direction === "up" ? "trendUp" : "trendDown";
    return `<span class="global-event-trend global-event-trend-${direction}" aria-hidden="true">${spriteHTML(icon, 1)}</span> `;
  }

  function effectDirection(value: unknown): Effect["direction"] {
    if (typeof value === "boolean") return "";
    if (Number(value) > 1) return "up";
    return Number(value) < 1 ? "down" : "";
  }

  // One list of effect and ballot rows for the HTML and React banners.
  function effectViews(event: GlobalEventView): Effect[] {
    return Object.entries(event.effects || {}).map(([key, value]) => ({
      key, label: effectLabel(key), value: effectShownValue(key, value), direction: effectDirection(value),
    }));
  }

  function choiceViews(event: GlobalEventView): EventBannerModel["choices"] {
    if (!Array.isArray(event.choices)) return [];
    return event.choices.map((choice: EventChoice) => ({
      id: String(choice.id), label: String(choice.label), title: String(choice.description || "Cast your vote"),
    }));
  }

  function ballotLocked(event: GlobalEventView): boolean {
    return voterHasVoted(event) || Boolean(state.globalEventVotePending);
  }

  function globalEventEffectHTML({ label, value, direction }: Effect): string {
    const dir = directionSprite(direction);
    return `<span class="global-event-effect t-micro">${dir}${esc(label)} · ${esc(value)}</span>`;
  }

  function globalEventCompactEffectHTML({ label, value, direction }: Effect): string {
    const dir = directionSprite(direction);
    return `<span class="global-event-compact-chip t-micro">${dir}${esc(label)} ${esc(value)}</span>`;
  }

  function renderGlobalEventEffects(event: GlobalEventView): void {
    const effectEl = $("#global-event-effects");
    if (!effectEl) return;
    effectEl.innerHTML = effectViews(event).map(globalEventEffectHTML).join("");
  }

  function renderCompactRow(event: GlobalEventView): void {
    const compactTitle = $("#global-event-compact-title");
    if (compactTitle) compactTitle.textContent = String(event.title || "EVENT");
    const compactRounds = $("#global-event-compact-rounds");
    if (compactRounds) compactRounds.textContent = globalEventRoundsText(event);
    const compactEffects = $("#global-event-compact-effects");
    if (compactEffects) {
      compactEffects.innerHTML = effectViews(event).slice(0, 3).map(globalEventCompactEffectHTML).join("");
    }
    const compactVote = $("#global-event-compact-vote");
    if (compactVote) {
      if (event.phase === "voting") {
        compactVote.classList.remove("is-hidden");
        compactVote.setAttribute("aria-expanded", "false");
        compactVote.innerHTML = `<span class="global-event-vote-icon" aria-hidden="true">${spriteHTML("ballot", 2)}</span> VOTE REQUIRED`;
      } else {
        compactVote.classList.add("is-hidden");
        compactVote.innerHTML = "";
      }
    }
  }

  function globalEventRoundsText(event: GlobalEventView): string {
    if (event.phase === "voting") return "VOTE BEFORE NEXT ROUND";
    if (event.phase === "warning") return "ACTIVATES NEXT ROUND";
    if (event.phase === "recovery") return "RECOVERY · EFFECTS TAPERING";
    return `${event.roundsRemaining || 0} ROUNDS LEFT`;
  }

  function announcementCue(event: GlobalEventView): string {
    return event.phase === "voting" ? "VOTE NOW" : "ACTIVATES NEXT ROUND";
  }

  function clearEventRibbon() {
    if (ribbonTimer) clearTimeout(ribbonTimer);
    ribbonTimer = null;
    ribbonEventKey = "";
    delayedBannerKey = "";
    const ribbon = $("#global-event-ribbon");
    const banner = $("#global-event-banner");
    ribbon?.classList.add("is-hidden");
    ribbon?.classList.remove("is-visible");
    banner?.classList.remove("is-delayed");
  }

  function scheduleBannerReveal(ribbon: HTMLElement, banner: HTMLElement, key: string) {
    // On a newly opened banner, let the rare announcement land first. If an
    // existing vote choice owns focus, keep its container rendered in place.
    const alreadyVisible = !banner.classList.contains("is-hidden");
    const focusInsideBanner = banner.contains(env.document()?.activeElement ?? null);
    delayedBannerKey = alreadyVisible || focusInsideBanner ? "" : key;
    banner.classList.toggle("is-delayed", Boolean(delayedBannerKey));
    ribbonTimer = setTimeout(() => {
      if (ribbonEventKey !== key) return;
      ribbon.classList.add("is-hidden");
      ribbon.classList.remove("is-visible");
      if (delayedBannerKey === key) {
        delayedBannerKey = "";
        banner.classList.remove("is-delayed");
        renderGlobalEvent();
      }
      ribbonTimer = null;
      ribbonEventKey = "";
    }, 1250);
  }

  function showEventRibbon(event: GlobalEventView, key: string): void {
    const ribbon = $("#global-event-ribbon");
    const banner = $("#global-event-banner");
    const announcer = $("#global-event-announcer");
    if (!ribbon || !banner || !announcer) return;
    if (ribbonTimer) clearTimeout(ribbonTimer);
    ribbonTimer = null;
    ribbonEventKey = key;
    const title = String(event.title || "GLOBAL EVENT");
    const cue = announcementCue(event);
    if (!env.renderEventRibbon(ribbon, { title, cue })) {
      const titleNode = $("#global-event-ribbon-title");
      if (titleNode) titleNode.textContent = title;
      setText("#global-event-ribbon-cue", cue);
    }
    announcer.textContent = `Global event: ${title}. ${cue === "VOTE NOW" ? "A vote is open." : "Activates next round."}`;
    ribbon.classList.remove("is-hidden");
    ribbon.classList.add("is-visible");

    scheduleBannerReveal(ribbon, banner, key);
  }

  function voterHasVoted(event: GlobalEventView): boolean {
    const me = state.players[0];
    const voterId = me?.serverId || me?.id;
    if (!voterId) return false;
    return Boolean(event.votes?.[voterId]);
  }

  function globalEventChoiceHTML(choice: EventBannerModel["choices"][number], locked: boolean): string {
    const disabled = locked ? "disabled" : "";
    return `<button class="global-event-choice" type="button" data-global-choice="${esc(choice.id)}" ${disabled} title="${esc(choice.title)}">${esc(choice.label)}</button>`;
  }

  function choiceFocusKey(active: Element | null | undefined): string {
    const choice = active?.closest?.<HTMLElement>("[data-global-choice]");
    return choice?.dataset.globalChoice || "";
  }

  function restoreChoiceFocus(choices: HTMLElement, key: string): void {
    if (!key) return;
    const target = [...choices.querySelectorAll<HTMLElement>("[data-global-choice]")]
      .find(choice => choice.dataset.globalChoice === key);
    target?.focus({ preventScroll: true });
  }

  function renderGlobalEventChoices(event: GlobalEventView): void {
    const choices = $("#global-event-choices");
    if (!choices) return;
    const focusKey = choiceFocusKey(env.document()?.activeElement);
    if (event.phase !== "voting") {
      choices.innerHTML = "";
      return;
    }
    if (!Array.isArray(event.choices)) {
      choices.innerHTML = "";
      return;
    }
    const locked = ballotLocked(event);
    choices.innerHTML = choiceViews(event).map((choice) => globalEventChoiceHTML(choice, locked)).join("");
    restoreChoiceFocus(choices, focusKey);
  }

  function updateCompactState(banner: HTMLElement): void {
    banner.classList.toggle("is-compact", isCompact);
    const toggleBtn = $("#global-event-toggle");
    const toggleLabel = $("#global-event-toggle-label");
    const toggleIcon = $("#global-event-toggle-icon");
    const bodyWrap = $("#global-event-body-wrap");
    const compactRow = $("#global-event-compact-row");

    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", String(!isCompact));
      toggleBtn.title = isCompact ? "Expand event details" : "Hide event details";
    }
    const compactVote = $("#global-event-compact-vote");
    compactVote?.setAttribute("aria-expanded", String(!isCompact));
    if (toggleLabel) toggleLabel.textContent = isCompact ? "SHOW" : "HIDE";
    if (toggleIcon) toggleIcon.innerHTML = spriteHTML(isCompact ? "chevronDown" : "chevronUp", 2);
    if (bodyWrap) bodyWrap.classList.toggle("is-hidden", isCompact);
    if (compactRow) compactRow.classList.toggle("is-hidden", !isCompact);
  }

  function toggleCompactMode() {
    isCompact = !isCompact;
    state.globalEventCompact = isCompact;
    const banner = $("#global-event-banner");
    if (env.hasEventBanner()) renderGlobalEvent();
    else if (banner) updateCompactState(banner);
  }

  function bindGlobalEventControls() {
    if (listenerAttached) return;
    // The host survives renderer swaps; individual controls do not.
    $("#global-event-banner")?.addEventListener("click", e => {
      const target = e.target;
      if (!target || !("closest" in target) || typeof target.closest !== "function") return;
      if (target.closest("#global-event-toggle")) {
        e.stopPropagation();
        toggleCompactMode();
      } else if (isCompact && target.closest("#global-event-compact-vote")) {
        toggleCompactMode();
        $("#global-event-toggle")?.focus({ preventScroll: true });
      }
    });
    listenerAttached = true;
  }

  function paintEventBanner(event: GlobalEventView, banner: HTMLElement): void {
    if (!env.hasEventBanner()) {
      renderGlobalEventHead(event, banner);
      renderGlobalEventTimer();
      renderGlobalEventEffects(event);
      renderCompactRow(event);
      setText("#global-event-rounds", globalEventRoundsText(event));
      renderGlobalEventChoices(event);
      updateCompactState(banner);
      return;
    }
    banner.classList.toggle("is-compact", isCompact);
    banner.style.setProperty("--event-accent", globalEventAccent(event.category));
    env.renderEventBanner(banner, {
      compact: isCompact, voting: event.phase === "voting",
      locked: ballotLocked(event),
      categoryIcon: categorySpriteName(event.category), kicker: globalEventKicker(event),
      title: String(event.title || "GLOBAL EVENT"), compactTitle: String(event.title || "EVENT"),
      summary: String(event.summary || "The table is under a global effect."), rounds: globalEventRoundsText(event),
      effects: effectViews(event),
      choices: choiceViews(event),
      sprite: spriteHTML,
    });
  }

  function renderGlobalEvent(): void {
    const banner = $("#global-event-banner");
    if (!banner) return;
    const event = state.globalEvent;
    const observation = observeGlobalEventAnnouncement(state, event, {
      roomCode: state.roomCode,
      gameStarted: state.gameStarted,
    });
    if (!eventVisible(event)) {
      banner.classList.toggle("is-hidden", true);
      clearEventRibbon();
      return;
    }
    banner.dataset.phase = String(event.phase || "");
    if (observation.announce) showEventRibbon(event, observation.key);
    banner.classList.toggle("is-hidden", Boolean(delayedBannerKey && delayedBannerKey === observation.key));
    bindGlobalEventControls();
    paintEventBanner(event, banner);
    banner.tabIndex = event.phase === "warning" && banner.scrollHeight > banner.clientHeight ? 0 : -1;
  }
  return { renderGlobalEvent };
}
