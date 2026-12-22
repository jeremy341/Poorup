export function createPlayerView({ state, findCard, escape: esc, avatarHTML, avatarFaceView, hasCardRenderer, renderCard, formatHistoryDate, closeButtonHTML, }) {
    function publicPlayerResponseValid(response) {
        if (!response?.success)
            return false;
        return Boolean(response.player);
    }
    function applyPublicPlayerCard(response) {
        const seat = state.selectedPlayer;
        state.selectedPlayer = { ...seat, ...response.player, id: seat?.id || response.player.id, serverId: seat?.serverId || seat?.id, accountId: response.player.id };
        state.selectedPlayerRelationship = response.relationship;
        renderPlayerSurface();
    }
    function publicPlayerAck(response) {
        if (!publicPlayerResponseValid(response))
            return;
        applyPublicPlayerCard(response);
    }
    function historyScopeMatch(entry, scope) {
        if (scope === "global")
            return globalEventRow(entry);
        if (scope === "with-me")
            return sharedRowWithViewer(entry);
        return true;
    }
    function globalEventRow(entry) {
        if (!Array.isArray(entry.globalEvents))
            return false;
        return entry.globalEvents.length > 0;
    }
    function viewerAccountId() {
        return state.account?.account?.id || "__owner__";
    }
    function sharedRowWithViewer(entry) {
        if (!Array.isArray(entry.participants))
            return false;
        const viewer = viewerAccountId();
        return entry.participants.some((item) => item.sharedWithViewer === true || item.accountId === viewer);
    }
    function historyParticipant(entry, player) {
        if (!Array.isArray(entry.participants))
            return null;
        const id = player.accountId || player.id;
        return entry.participants.find((item) => item.isViewedPlayer === true || item.accountId === id) || null;
    }
    function historyRowWon(participant, entry) {
        const placement = participant?.finalPlacement;
        if (typeof placement === 'number' && Number.isInteger(placement) && placement > 0)
            return placement === 1;
        if (entry.won === true)
            return true;
        return entry.result === 'WIN';
    }
    function placementHistoryResult(participant) {
        const placement = participant?.finalPlacement;
        if (typeof placement !== 'number' || !Number.isInteger(placement) || placement <= 0)
            return '';
        if (placement === 1)
            return 'WIN';
        return 'PLACE ' + placement;
    }
    function declaredHistoryResult(entry) {
        if (entry.won === true)
            return 'WIN';
        if (entry.result === 'WIN')
            return 'WIN';
        if (entry.won === false)
            return 'LOSS';
        if (entry.result === 'LOSS' || entry.result === 'LOST')
            return 'LOSS';
        return 'RESULT NOT RECORDED';
    }
    // A bankrupt finish reads BANKRUPT here exactly as it does in the owner's own
    // profile history, not a bare placement number.
    function historyRowResult(participant, entry) {
        if (participant?.bankrupt === true)
            return 'BANKRUPT';
        const placement = placementHistoryResult(participant);
        if (placement)
            return placement;
        return declaredHistoryResult(entry);
    }
    function historyRowDate(entry) {
        return formatHistoryDate(entry.completedAt || entry.playedAt, 'UNKNOWN DATE');
    }
    function historyRowDeeds(participant, entry) {
        if (participant?.propertyCount != null)
            return participant.propertyCount;
        if (entry.properties != null)
            return entry.properties;
        return 'NOT RECORDED';
    }
    function historyRowView(entry, index, history, player) {
        const participant = historyParticipant(entry, player);
        const won = historyRowWon(participant, entry);
        const result = historyRowResult(participant, entry);
        const date = historyRowDate(entry);
        const deeds = historyRowDeeds(participant, entry);
        const participants = Array.isArray(entry.participants) ? entry.participants.length : 'NOT RECORDED';
        const events = Array.isArray(entry.globalEvents) ? entry.globalEvents.length : 'NOT RECORDED';
        const combos = Array.isArray(entry.eventCombinations) ? entry.eventCombinations.length : 'NOT RECORDED';
        const bankrupt = result === 'BANKRUPT';
        return {
            date: date + ' · MATCH ' + String(history.length - index).padStart(2, '0'),
            result, won, bankrupt,
            tone: won ? 'green' : bankrupt ? 'red' : 'g100',
            players: String(participants), deeds: String(deeds), events: String(events), combos: String(combos),
            eventsTone: events !== 'NOT RECORDED' && events ? 'g300' : 'ink-3',
            combosTone: combos !== 'NOT RECORDED' && combos ? 'g300' : 'ink-3',
        };
    }
    function playerHistoryRows(history, player) {
        const scope = state.selectedPlayerHistoryScope || "all";
        const filtered = history.filter((entry) => historyScopeMatch(entry, scope));
        // Number each match by its place in the full history, so a scope filter never renumbers rows.
        return filtered.map((entry) => historyRowView(entry, history.indexOf(entry), history, player));
    }
    function historyRowHTML(row) {
        return '<article class="player-history-row' + (row.won ? ' is-win' : '') + (row.bankrupt ? ' is-bankrupt' : '') + '"><div class="player-history-main"><span class="t-micro ink-3">' + esc(row.date) + '</span><strong class="t-label f12 ' + row.tone + '">' + esc(row.result) + '</strong></div><div class="player-history-meta"><span class="t-micro ink-3">' + esc(row.players) + ' PLAYERS</span><span class="t-micro ink-3">' + esc(row.deeds) + ' DEEDS</span><span class="t-micro ' + row.eventsTone + '">' + esc(row.events) + ' EVENTS</span><span class="t-micro ' + row.combosTone + '">' + esc(row.combos) + ' COMBOS</span></div></article>';
    }
    function historyRowsHTML(rows) {
        if (!rows.length)
            return '<p class="t-body ink-3 social-empty">NO MATCHES IN THIS HISTORY VIEW.</p>';
        return rows.map(historyRowHTML).join('');
    }
    function playerHistoryHTML(history, player) {
        return historyRowsHTML(playerHistoryRows(history, player));
    }
    function currentFriendStatus(accountId) {
        if (state.selectedPlayerRelationship !== "none")
            return state.selectedPlayerRelationship;
        const friends = state.social.friends || [];
        if (friends.some((friend) => friend.id === accountId || friend.publicId === accountId || friend.username === accountId))
            return "accepted";
        return "none";
    }
    function friendButtonLabel(status) {
        if (status === "accepted")
            return "REMOVE FRIEND";
        if (status === "requested")
            return "REQUEST SENT";
        return "SEND FRIEND REQUEST";
    }
    function playerIdentityBits(player) {
        const name = String(player.displayName || player.name);
        const presence = player.online === false ? "OFFLINE" : "IN THIS ROOM";
        return { name, presence };
    }
    function playerFactsBits(player) {
        const stats = player.personaStats || player.stats;
        const games = String(stats?.gamesPlayed ?? "-");
        const wins = String(stats?.wins ?? "-");
        const achievements = String(player.personaStats ? (player.personaStats.achievements ?? 0) : player.achievementsPrivate ? "PRIVATE" : player.achievementsFriendsOnly ? "FRIENDS ONLY" : (player.achievements?.length ?? "-"));
        const mutual = String(player.mutualFriends ?? "-");
        return { games, wins, achievements, mutual };
    }
    // Before the round, the host can remove a computer seat from its card.
    function localPlayerIsHost() {
        const me = state.players?.[0];
        return Boolean(me && (me.isHost || (me.serverId && me.serverId === state.hostId)));
    }
    function playerActions(player, canSocial, friendStatus) {
        if (!canSocial) {
            const note = player.id === "p1"
                ? "THIS IS YOUR PLAYER CARD · USE PROFILE FOR PRIVATE DETAILS"
                : player.bot
                    ? `COMPUTER · ${String(player.botDifficulty || "table").toUpperCase()} · NO SOCIAL ACCOUNT`
                    : "GUEST SEAT · SOCIAL ACTIONS NEED AN ACCOUNT";
            return { kind: "note", note, removeComputer: Boolean(player.bot && state.phase === "lobby" && localPlayerIsHost()) };
        }
        return {
            kind: "social",
            friendLabel: friendButtonLabel(friendStatus),
            friendDisabled: friendStatus === "requested",
            historyDisabled: Boolean(player.historyPrivate),
        };
    }
    function playerActionPanelHTML(actions) {
        if (actions.kind === "note") {
            const removeAction = actions.removeComputer
                ? `<button class="cta-red" type="button" data-player-action="remove-computer"><span class="cta-text cta-text-sm">Remove computer player</span></button>`
                : "";
            return `<p class="t-micro ink-3 player-profile-actions-note">${actions.note}</p>${removeAction}`;
        }
        const off = (disabled) => disabled ? "disabled" : "";
        return `<button class="cta-red" type="button" data-player-action="friend" ${off(actions.friendDisabled)}><span class="cta-text cta-text-sm">${actions.friendLabel}</span></button><button class="btn-dark" type="button" data-player-action="invite"><span class="t-label f11">INVITE TO ROOM</span></button><button class="btn-dark" type="button" data-player-action="history" ${off(actions.historyDisabled)}><span class="t-label f11">MATCH HISTORY</span></button><button class="btn-dark" type="button" data-player-action="block"><span class="t-label f11">BLOCK</span></button><button class="btn-dark" type="button" data-player-action="report"><span class="t-label f11">REPORT</span></button>`;
    }
    function placementLabel(participant) {
        if (participant?.finalPlacement === 1)
            return "WIN";
        if (participant?.finalPlacement)
            return "PLACE " + String(participant.finalPlacement);
        return "MATCH";
    }
    function recentMatchView(match, player) {
        const participants = match.participants || [];
        const participant = participants.find((entry) => entry.isViewedPlayer)
            || participants.find((entry) => entry.displayNameAtMatch === player.displayName);
        const placement = placementLabel(participant);
        return {
            date: String(match.completedAt || "").slice(0, 10),
            placement,
            tone: placement === "WIN" ? "green" : "g100",
            players: (match.participants || []).length,
            events: (match.globalEvents || []).length,
        };
    }
    function recentMatches(player) {
        if (!Array.isArray(player.recentMatches))
            return null;
        return player.recentMatches.slice(0, 3).map((match) => recentMatchView(match, player));
    }
    function recentMatchesHTML(recent) {
        if (!recent)
            return "";
        const rows = recent.map((match) => '<div class="player-profile-match"><span class="t-micro ink-3">' + esc(match.date) + '</span><strong class="t-label f11 ' + match.tone + '">' + match.placement + '</strong><span class="t-micro ink-3">' + match.players + ' PLAYERS · ' + match.events + ' EVENTS</span></div>').join("");
        const matches = rows || '<span class="t-micro ink-3">NO PUBLIC MATCHES YET.</span>';
        return '<section class="player-profile-recent"><div class="t-micro g400">RECENT MATCHES</div>' + matches + '</section>';
    }
    const HISTORY_SCOPES = [["all", "ALL"], ["with-me", "WITH ME"], ["global", "GLOBAL EVENTS"]];
    function historyCardView(player) {
        return {
            name: String(player.displayName || player.name),
            scopes: HISTORY_SCOPES.map(([id, label]) => ({ id, label, active: state.selectedPlayerHistoryScope === id })),
            rows: playerHistoryRows(state.selectedPlayerHistory || [], player),
        };
    }
    function historyCardHTML({ name, scopes, rows }) {
        const tabs = scopes.map(({ id, label, active }) => `<button class="player-history-scope${active ? " is-active" : ""}" type="button" role="tab" data-player-history-scope="${id}" aria-selected="${active}"><span class="t-label f11">${label}</span></button>`).join("");
        return `<div class="social-surface-head"><div><div class="t-micro g400">PLAYER RECORD · SHARED VIEW</div><h2 class="t-section g100" id="player-modal-title">${esc(name)}</h2><p class="t-body ink-2" id="player-modal-description">Recent match records visible to you.</p></div>${closeButtonHTML({ id: "player-modal-close", label: "Close player profile", className: "social-close" })}</div><div class="player-history-scopes" role="tablist" aria-label="Match history scope">${tabs}</div><div class="player-history-list thin-scroll">${historyRowsHTML(rows)}</div><button class="btn-dark social-back" id="player-modal-back" type="button"><span class="t-label f11">BACK TO PLAYER</span></button>`;
    }
    function isVoteKickPhase(phase) {
        return ["lobby", "playing"].includes(phase);
    }
    function isEligibleVoteKickTarget(player, localId, targetId) {
        if (player.bot)
            return false;
        if (player.bankrupt)
            return false;
        if (player.spectating)
            return false;
        return String(targetId) !== String(localId);
    }
    function isActiveHumanForVote(player) {
        return [!player.bot, !player.bankrupt, !player.spectating].every(Boolean);
    }
    function playerVoteKick(player, localId, targetId) {
        if (!isVoteKickPhase(state.phase))
            return null;
        if (!isEligibleVoteKickTarget(player, localId, targetId))
            return null;
        const activeHumans = state.players.filter(isActiveHumanForVote);
        const disabled = activeHumans.length < 3;
        const help = disabled ? "A vote needs at least three human seats." : "A passed vote removes this seat from the room.";
        return { disabled, help };
    }
    function playerVoteKickHTML(vote) {
        if (!vote)
            return "";
        const disabled = vote.disabled ? 'disabled aria-describedby="player-votekick-help"' : "";
        return `<div class="player-profile-votekick"><button class="btn-dark" type="button" data-player-action="vote-kick" ${disabled}><span class="t-label f11">START VOTE KICK</span></button><span class="t-micro ink-3" id="player-votekick-help">${vote.help}</span></div>`;
    }
    function profileCardView(player, face) {
        const accountId = player.accountId || player.id;
        const friendStatus = currentFriendStatus(accountId);
        const canSocial = Boolean(player.accountId && player.id !== "p1");
        const localId = state.players[0]?.serverId || state.players[0]?.id;
        const targetId = player.serverId || player.roomPlayerId || player.id;
        return {
            ...playerIdentityBits(player),
            face,
            facts: playerFactsBits(player),
            actions: playerActions(player, canSocial, friendStatus),
            voteKick: playerVoteKick(player, localId, targetId),
            recent: recentMatches(player),
        };
    }
    function profileCardHTML(view) {
        const { facts, presence, face } = view;
        const name = esc(view.name);
        return `<div class="social-surface-head"><div><div class="t-micro g400">PLAYER CARD · IN THIS ROOM</div><h2 class="t-section g100" id="player-modal-title">${name}</h2><p class="t-body ink-2" id="player-modal-description">Public details only. Private cash, loans, and hidden records stay hidden.</p></div>${closeButtonHTML({ id: "player-modal-close", label: "Close player profile", className: "social-close" })}</div><div class="player-profile-head"><div class="player-profile-avatar">${face}</div><div><strong class="t-label f14 g100">${name}</strong><span class="t-micro ink-3">${presence}</span></div></div><div class="player-profile-facts"><div><span class="t-micro ink-3">GAMES</span><strong class="t-label f13 g100">${facts.games}</strong></div><div><span class="t-micro ink-3">WINS</span><strong class="t-label f13 green">${facts.wins}</strong></div><div><span class="t-micro ink-3">ACHIEVEMENTS</span><strong class="t-label f13 g300">${facts.achievements}</strong></div><div><span class="t-micro ink-3">MUTUAL FRIENDS</span><strong class="t-label f13 g300">${facts.mutual}</strong></div></div><div class="player-profile-actions">${playerActionPanelHTML(view.actions)}</div>${playerVoteKickHTML(view.voteKick)}${recentMatchesHTML(view.recent)}`;
    }
    let revision = 0;
    function reactCard(player) {
        revision += 1;
        if (state.selectedPlayerView === "history")
            return { revision, kind: "history", ...historyCardView(player) };
        return { revision, kind: "profile", ...profileCardView(player, avatarFaceView(player, 6, 0)) };
    }
    function cardHTML(player) {
        if (state.selectedPlayerView === "history")
            return historyCardHTML(historyCardView(player));
        return profileCardHTML(profileCardView(player, avatarHTML(player, 6, 0)));
    }
    function renderPlayerSurface() {
        const card = findCard();
        const player = state.selectedPlayer;
        if (!card || !player)
            return;
        if (hasCardRenderer() && renderCard(card, reactCard(player)))
            return;
        card.innerHTML = cardHTML(player);
    }
    return { publicPlayerAck, renderPlayerSurface, playerHistoryHTML };
}
