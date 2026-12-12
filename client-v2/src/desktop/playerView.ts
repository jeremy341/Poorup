// Public player card, shared history rendering and the in-room card acknowledgement.
type Id = string | number;
type ReportCount = string | number;

interface HistoryParticipant {
  readonly accountId?: Id;
  readonly isViewedPlayer?: boolean;
  readonly sharedWithViewer?: boolean;
  readonly displayNameAtMatch?: string;
  readonly finalPlacement?: unknown; // old records may not contain a valid place
  readonly bankrupt?: boolean;
  readonly propertyCount?: ReportCount | null;
}

interface HistoryMatch {
  readonly participants?: readonly HistoryParticipant[] | null;
  readonly completedAt?: string;
  readonly playedAt?: string;
  readonly won?: boolean;
  readonly result?: string;
  readonly properties?: ReportCount | null;
  readonly globalEvents?: readonly unknown[] | null;
  readonly eventCombinations?: readonly unknown[] | null;
}

interface PublicNumbers {
  readonly gamesPlayed?: ReportCount;
  readonly wins?: ReportCount;
  readonly achievements?: ReportCount;
}

interface SeatCard {
  readonly id?: Id;
  readonly serverId?: Id;
  readonly roomPlayerId?: Id;
  readonly accountId?: Id;
  readonly name?: string;
  readonly displayName?: string;
  readonly online?: boolean;
  readonly isHost?: boolean;
  readonly bot?: boolean;
  readonly botDifficulty?: string;
  readonly bankrupt?: boolean;
  readonly spectating?: boolean;
  readonly stats?: PublicNumbers;
  readonly personaStats?: PublicNumbers;
  readonly achievementsPrivate?: boolean;
  readonly achievementsFriendsOnly?: boolean;
  readonly achievements?: readonly unknown[] | null;
  readonly mutualFriends?: ReportCount | null;
  readonly historyPrivate?: boolean;
  readonly recentMatches?: readonly HistoryMatch[] | null;
}

interface PublicPlayerReply {
  readonly success?: boolean;
  readonly player?: SeatCard | null;
  readonly relationship?: string;
}

interface FriendRef {
  readonly id?: Id;
  readonly publicId?: Id;
  readonly username?: string;
}

interface PlayerViewState {
  selectedPlayer: SeatCard | null;
  selectedPlayerRelationship?: string;
  selectedPlayerHistoryScope?: string;
  selectedPlayerView?: string;
  selectedPlayerHistory?: readonly HistoryMatch[] | null;
  readonly account?: { readonly account?: { readonly id?: Id } | null } | null;
  readonly social: { readonly friends?: readonly FriendRef[] | null };
  readonly players: readonly SeatCard[];
  readonly phase: string;
  readonly hostId?: Id | null;
}

interface PlayerViewHost {
  state: PlayerViewState;
  findCard(): HTMLElement | null;
  escape(value: unknown): string;
  avatarHTML(player: SeatCard, size: number, index: number): string;
  formatHistoryDate(value: string | undefined, fallback: string): string;
  closeButtonHTML(options: { id: string; label: string; className: string }): string;
}

export function createPlayerView({ state, findCard, escape: esc, avatarHTML, formatHistoryDate, closeButtonHTML }: PlayerViewHost) {
  function publicPlayerResponseValid(response: PublicPlayerReply | undefined | null): response is PublicPlayerReply & { player: SeatCard } {
    if (!response?.success) return false;
    return Boolean(response.player);
  }

  function applyPublicPlayerCard(response: PublicPlayerReply & { player: SeatCard }) {
    const seat = state.selectedPlayer;
    state.selectedPlayer = { ...seat, ...response.player, id: seat?.id || response.player.id, serverId: seat?.serverId || seat?.id, accountId: response.player.id };
    state.selectedPlayerRelationship = response.relationship;
    renderPlayerSurface();
  }

  function publicPlayerAck(response?: PublicPlayerReply | null) {
    if (!publicPlayerResponseValid(response)) return;
    applyPublicPlayerCard(response);
  }

  function historyScopeMatch(entry: HistoryMatch, scope: string) {
    if (scope === "global") return globalEventRow(entry);
    if (scope === "with-me") return sharedRowWithViewer(entry);
    return true;
  }

  function globalEventRow(entry: HistoryMatch) {
    if (!Array.isArray(entry.globalEvents)) return false;
    return entry.globalEvents.length > 0;
  }

  function viewerAccountId() {
    return state.account?.account?.id || "__owner__";
  }

  function sharedRowWithViewer(entry: HistoryMatch) {
    if (!Array.isArray(entry.participants)) return false;
    const viewer = viewerAccountId();
    return entry.participants.some((item) => item.sharedWithViewer === true || item.accountId === viewer);
  }

  function historyParticipant(entry: HistoryMatch, player: SeatCard) {
    if (!Array.isArray(entry.participants)) return null;
    const id = player.accountId || player.id;
    return entry.participants.find((item) => item.isViewedPlayer === true || item.accountId === id) || null;
  }

  function historyRowWon(participant: HistoryParticipant | null, entry: HistoryMatch) {
    const placement = participant?.finalPlacement;
    if (typeof placement === 'number' && Number.isInteger(placement) && placement > 0) return placement === 1;
    if (entry.won === true) return true;
    return entry.result === 'WIN';
  }

  function placementHistoryResult(participant: HistoryParticipant | null) {
    const placement = participant?.finalPlacement;
    if (typeof placement !== 'number' || !Number.isInteger(placement) || placement <= 0) return '';
    if (placement === 1) return 'WIN';
    return 'PLACE ' + placement;
  }

  function declaredHistoryResult(entry: HistoryMatch) {
    if (entry.won === true) return 'WIN';
    if (entry.result === 'WIN') return 'WIN';
    if (entry.won === false) return 'LOSS';
    if (entry.result === 'LOSS' || entry.result === 'LOST') return 'LOSS';
    return 'RESULT NOT RECORDED';
  }

  // A bankrupt finish reads BANKRUPT here exactly as it does in the owner's own
  // profile history, not a bare placement number.
  function historyRowResult(participant: HistoryParticipant | null, entry: HistoryMatch) {
    if (participant?.bankrupt === true) return 'BANKRUPT';
    const placement = placementHistoryResult(participant);
    if (placement) return placement;
    return declaredHistoryResult(entry);
  }

  function historyRowDate(entry: HistoryMatch) {
    return formatHistoryDate(entry.completedAt || entry.playedAt, 'UNKNOWN DATE');
  }

  function historyRowDeeds(participant: HistoryParticipant | null, entry: HistoryMatch) {
    if (participant?.propertyCount != null) return participant.propertyCount;
    if (entry.properties != null) return entry.properties;
    return 'NOT RECORDED';
  }

  function playerHistoryMetaHTML(participants: ReportCount, deeds: ReportCount, events: ReportCount, combos: ReportCount) {
    const eventsTone = events !== 'NOT RECORDED' && events ? 'g300' : 'ink-3';
    const combosTone = combos !== 'NOT RECORDED' && combos ? 'g300' : 'ink-3';
    return '<div class="player-history-meta"><span class="t-micro ink-3">' + esc(String(participants)) + ' PLAYERS</span><span class="t-micro ink-3">' + esc(String(deeds)) + ' DEEDS</span><span class="t-micro ' + eventsTone + '">' + esc(String(events)) + ' EVENTS</span><span class="t-micro ' + combosTone + '">' + esc(String(combos)) + ' COMBOS</span></div></article>';
  }

  function historyRowHTML(entry: HistoryMatch, index: number, history: readonly HistoryMatch[], player: SeatCard) {
    const participant = historyParticipant(entry, player);
    const won = historyRowWon(participant, entry);
    const result = historyRowResult(participant, entry);
    const date = historyRowDate(entry);
    const deeds = historyRowDeeds(participant, entry);
    const participants = Array.isArray(entry.participants) ? entry.participants.length : 'NOT RECORDED';
    const events = Array.isArray(entry.globalEvents) ? entry.globalEvents.length : 'NOT RECORDED';
    const combos = Array.isArray(entry.eventCombinations) ? entry.eventCombinations.length : 'NOT RECORDED';
    const bankrupt = result === 'BANKRUPT';
    const tone = won ? 'green' : bankrupt ? 'red' : 'g100';
    return '<article class="player-history-row' + (won ? ' is-win' : '') + (bankrupt ? ' is-bankrupt' : '') + '"><div class="player-history-main"><span class="t-micro ink-3">' + esc(date) + ' · MATCH ' + String(history.length - index).padStart(2, '0') + '</span><strong class="t-label f12 ' + tone + '">' + esc(result) + '</strong></div>' + playerHistoryMetaHTML(participants, deeds, events, combos);
  }

  function playerHistoryHTML(history: readonly HistoryMatch[], player: SeatCard) {
    const scope = state.selectedPlayerHistoryScope || "all";
    const filtered = history.filter((entry) => historyScopeMatch(entry, scope));
    if (!filtered.length) return '<p class="t-body ink-3 social-empty">NO MATCHES IN THIS HISTORY VIEW.</p>';
    // Number each match by its place in the full history, so a scope filter never renumbers rows.
    return filtered.map((entry) => historyRowHTML(entry, history.indexOf(entry), history, player)).join('');
  }

  function currentFriendStatus(accountId: Id | undefined) {
    if (state.selectedPlayerRelationship !== "none") return state.selectedPlayerRelationship;
    const friends = state.social.friends || [];
    if (friends.some((friend) => friend.id === accountId || friend.publicId === accountId || friend.username === accountId)) return "accepted";
    return "none";
  }

  function friendButtonLabel(status: string | undefined) {
    if (status === "accepted") return "REMOVE FRIEND";
    if (status === "requested") return "REQUEST SENT";
    return "SEND FRIEND REQUEST";
  }

  function playerIdentityBits(player: SeatCard) {
    const name = esc(player.displayName || player.name);
    const online = player.online === false ? "OFFLINE" : "IN THIS ROOM";
    return { name, online };
  }

  function playerFactsBits(player: SeatCard) {
    const stats = player.personaStats || player.stats;
    const games = stats?.gamesPlayed ?? "-";
    const wins = stats?.wins ?? "-";
    const achievements = player.personaStats ? (player.personaStats.achievements ?? 0) : player.achievementsPrivate ? "PRIVATE" : player.achievementsFriendsOnly ? "FRIENDS ONLY" : (player.achievements?.length ?? "-");
    const mutual = player.mutualFriends ?? "-";
    return { games, wins, achievements, mutual };
  }

  function disabledWhen(off: unknown) {
    return off ? "disabled" : "";
  }

  function playerActionBits(player: SeatCard, canSocial: boolean, friendStatus: string | undefined) {
    const friendReady = canSocial && friendStatus !== "requested";
    return {
      friendAttr: disabledWhen(!friendReady),
      canSocialAttr: disabledWhen(!canSocial),
      historyAttr: disabledWhen(!canSocial || player.historyPrivate),
    };
  }

  // Before the round, the host can remove a computer seat from its card.
  function localPlayerIsHost() {
    const me = state.players?.[0];
    return Boolean(me && (me.isHost || (me.serverId && me.serverId === state.hostId)));
  }

  function playerActionPanelHTML(player: SeatCard, canSocial: boolean, actions: ReturnType<typeof playerActionBits>, friendLabel: string) {
    if (!canSocial) {
      const copy = player.id === "p1"
        ? "THIS IS YOUR PLAYER CARD · USE PROFILE FOR PRIVATE DETAILS"
        : player.bot
          ? `COMPUTER · ${String(player.botDifficulty || "table").toUpperCase()} · NO SOCIAL ACCOUNT`
          : "GUEST SEAT · SOCIAL ACTIONS NEED AN ACCOUNT";
      const removeAction = player.bot && state.phase === "lobby" && localPlayerIsHost()
        ? `<button class="cta-red" type="button" data-player-action="remove-computer"><span class="cta-text cta-text-sm">Remove computer player</span></button>`
        : "";
      return `<p class="t-micro ink-3 player-profile-actions-note">${copy}</p>${removeAction}`;
    }
    return `<button class="cta-red" type="button" data-player-action="friend" ${actions.friendAttr}><span class="cta-text cta-text-sm">${friendLabel}</span></button><button class="btn-dark" type="button" data-player-action="invite" ${actions.canSocialAttr}><span class="t-label f11">INVITE TO ROOM</span></button><button class="btn-dark" type="button" data-player-action="history" ${actions.historyAttr}><span class="t-label f11">MATCH HISTORY</span></button><button class="btn-dark" type="button" data-player-action="block" ${actions.canSocialAttr}><span class="t-label f11">BLOCK</span></button><button class="btn-dark" type="button" data-player-action="report" ${actions.canSocialAttr}><span class="t-label f11">REPORT</span></button>`;
  }

  function placementLabel(participant: HistoryParticipant | undefined) {
    if (participant?.finalPlacement === 1) return "WIN";
    if (participant?.finalPlacement) return "PLACE " + String(participant.finalPlacement);
    return "MATCH";
  }

  function playerMatchRowHTML(match: HistoryMatch, player: SeatCard) {
    const participants = match.participants || [];
    const participant = participants.find((entry) => entry.isViewedPlayer)
      || participants.find((entry) => entry.displayNameAtMatch === player.displayName);
    const placement = placementLabel(participant);
    const date = esc(String(match.completedAt || "").slice(0, 10));
    const tone = placement === "WIN" ? "green" : "g100";
    const players = (match.participants || []).length;
    const events = (match.globalEvents || []).length;
    return '<div class="player-profile-match"><span class="t-micro ink-3">' + date + '</span><strong class="t-label f11 ' + tone + '">' + placement + '</strong><span class="t-micro ink-3">' + players + ' PLAYERS · ' + events + ' EVENTS</span></div>';
  }

  function renderRecentMatches(card: HTMLElement, player: SeatCard) {
    if (!Array.isArray(player.recentMatches)) return;
    const recent = player.recentMatches.slice(0, 3).map((match) => playerMatchRowHTML(match, player)).join("");
    const matches = recent || '<span class="t-micro ink-3">NO PUBLIC MATCHES YET.</span>';
    card.insertAdjacentHTML("beforeend", '<section class="player-profile-recent"><div class="t-micro g400">RECENT MATCHES</div>' + matches + '</section>');
  }

  function historyScopesHTML() {
    return [["all", "ALL"], ["with-me", "WITH ME"], ["global", "GLOBAL EVENTS"]].map(([id, label]) => `<button class="player-history-scope${state.selectedPlayerHistoryScope === id ? " is-active" : ""}" type="button" role="tab" data-player-history-scope="${id}" aria-selected="${state.selectedPlayerHistoryScope === id}"><span class="t-label f11">${label}</span></button>`).join("");
  }

  function renderPlayerHistoryView(card: HTMLElement, player: SeatCard) {
    const history = state.selectedPlayerHistory || [];
    const name = esc(player.displayName || player.name);
    const scopes = historyScopesHTML();
    card.innerHTML = `<div class="social-surface-head"><div><div class="t-micro g400">PLAYER RECORD · SHARED VIEW</div><h2 class="t-section g100" id="player-modal-title">${name}</h2><p class="t-body ink-2" id="player-modal-description">Recent match records visible to you.</p></div>${closeButtonHTML({ id: "player-modal-close", label: "Close player profile", className: "social-close" })}</div><div class="player-history-scopes" role="tablist" aria-label="Match history scope">${scopes}</div><div class="player-history-list thin-scroll">${playerHistoryHTML(history, player)}</div><button class="btn-dark social-back" id="player-modal-back" type="button"><span class="t-label f11">BACK TO PLAYER</span></button>`;
  }

  function isVoteKickPhase(phase: string) {
    return ["lobby", "playing"].includes(phase);
  }

  function isEligibleVoteKickTarget(player: SeatCard, localId: Id | undefined, targetId: Id | undefined) {
    if (player.bot) return false;
    if (player.bankrupt) return false;
    if (player.spectating) return false;
    return String(targetId) !== String(localId);
  }

  function isActiveHumanForVote(player: SeatCard) {
    return [!player.bot, !player.bankrupt, !player.spectating].every(Boolean);
  }

  function playerVoteKickHTML(player: SeatCard, localId: Id | undefined, targetId: Id | undefined) {
    if (!isVoteKickPhase(state.phase)) return "";
    if (!isEligibleVoteKickTarget(player, localId, targetId)) return "";
    const activeHumans = state.players.filter(isActiveHumanForVote);
    const voteDisabled = activeHumans.length < 3;
    const help = voteDisabled ? "A vote needs at least three human seats." : "A passed vote removes this seat from the room.";
    const disabled = voteDisabled ? 'disabled aria-describedby="player-votekick-help"' : "";
    return `<div class="player-profile-votekick"><button class="btn-dark" type="button" data-player-action="vote-kick" ${disabled}><span class="t-label f11">START VOTE KICK</span></button><span class="t-micro ink-3" id="player-votekick-help">${help}</span></div>`;
  }

  function playerProfileViewModel(player: SeatCard, accountId: Id | undefined) {
    const friendStatus = currentFriendStatus(accountId);
    const friendLabel = friendButtonLabel(friendStatus);
    const isSelf = player.id === "p1";
    const canSocial = Boolean(player.accountId && !isSelf);
    const bits = playerIdentityBits(player);
    const facts = playerFactsBits(player);
    const actions = playerActionBits(player, canSocial, friendStatus);
    const localId = state.players[0]?.serverId || state.players[0]?.id;
    const targetId = player.serverId || player.roomPlayerId || player.id;
    return {
      player,
      bits,
      facts,
      canSocial,
      actions,
      friendLabel,
      voteAction: playerVoteKickHTML(player, localId, targetId),
    };
  }

  function playerProfileHTML(view: ReturnType<typeof playerProfileViewModel>) {
    const { player, bits, facts, canSocial, actions, friendLabel, voteAction } = view;
    return `<div class="social-surface-head"><div><div class="t-micro g400">PLAYER CARD · IN THIS ROOM</div><h2 class="t-section g100" id="player-modal-title">${bits.name}</h2><p class="t-body ink-2" id="player-modal-description">Public details only. Private cash, loans, and hidden records stay hidden.</p></div>${closeButtonHTML({ id: "player-modal-close", label: "Close player profile", className: "social-close" })}</div><div class="player-profile-head"><div class="player-profile-avatar">${avatarHTML(player, 6, 0)}</div><div><strong class="t-label f14 g100">${bits.name}</strong><span class="t-micro ink-3">${bits.online}</span></div></div><div class="player-profile-facts"><div><span class="t-micro ink-3">GAMES</span><strong class="t-label f13 g100">${facts.games}</strong></div><div><span class="t-micro ink-3">WINS</span><strong class="t-label f13 green">${facts.wins}</strong></div><div><span class="t-micro ink-3">ACHIEVEMENTS</span><strong class="t-label f13 g300">${facts.achievements}</strong></div><div><span class="t-micro ink-3">MUTUAL FRIENDS</span><strong class="t-label f13 g300">${facts.mutual}</strong></div></div><div class="player-profile-actions">${playerActionPanelHTML(player, canSocial, actions, friendLabel)}</div>${voteAction}`;
  }

  function renderPlayerProfileView(card: HTMLElement, player: SeatCard, accountId: Id | undefined) {
    const view = playerProfileViewModel(player, accountId);
    card.innerHTML = playerProfileHTML(view);
    renderRecentMatches(card, player);
  }

  function renderPlayerSurface() {
    const card = findCard();
    const player = state.selectedPlayer;
    if (!card || !player) return;
    const accountId = player.accountId || player.id;
    if (state.selectedPlayerView === "history") {
      renderPlayerHistoryView(card, player);
      return;
    }
    renderPlayerProfileView(card, player, accountId);
  }

  return { publicPlayerAck, renderPlayerSurface, playerHistoryHTML };
}
