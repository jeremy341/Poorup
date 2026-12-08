// Generated from client-v2/src/gameplay; do not edit.
import { formatInactiveTime, inactiveBadgeHTML, inactiveBadgeModel, URGENT_MS } from './roomPresence.js';
export const PLAYER_RAIL_ROLE_LABEL = {
    host: 'HOST',
    computer: 'COMPUTER',
    ready: 'READY',
    waiting: 'NOT READY',
};
function lobbyAddSeatHTML() {
    return `<button class="player-add-row" type="button" data-add-computer>
    <span class="player-row-avatar" aria-hidden="true">+</span>
    <span class="t-label">Add computer player</span>
  </button>`;
}
function playerDotHTML(online, eliminated) {
    if (eliminated)
        return `<span class="player-row-dot player-row-dot-spectating"></span>`;
    const background = online ? '#35a653' : '#3a382a';
    const boxShadow = online ? '0 0 5px rgb(53 166 83 / 60%)' : 'none';
    return `<span class="player-row-dot" style="background:${background};box-shadow:${boxShadow}"></span>`;
}
function playerStatusLabel(player, spectating) {
    if (spectating)
        return 'SPECTATING';
    if (player.bankrupt)
        return 'BANKRUPT';
    if (!player.online)
        return 'AFK';
    if (player.id === 'p1')
        return 'YOU';
    if (player.bot)
        return `COMPUTER · ${(player.botBrain || 'ai').toUpperCase()} · ${(player.botDifficulty || 'table').toUpperCase()}`;
    return 'ONLINE';
}
export function createPlayerRailRenderer(state, hooks) {
    function hasHostSeat(player) {
        return Boolean(player && (player.isHost || (player.serverId && player.serverId === state.hostId)));
    }
    function roleFor(player) {
        if (state.phase === 'playing')
            return null;
        if (hasHostSeat(player))
            return 'host';
        if (player.bot)
            return 'computer';
        return state.phase === 'lobby' && player.online ? (player.ready ? 'ready' : 'waiting') : null;
    }
    function row(player, index) {
        const playing = state.phase === 'playing';
        const spectating = Boolean(player.spectating || (player.bankrupt && !player.bot));
        return {
            active: index === state.turnIndex && playing,
            spectating,
            eliminated: Boolean(player.bankrupt),
            online: Boolean(player.online),
            role: roleFor(player),
            status: playerStatusLabel(player, spectating),
            cash: Number(player.visualCash ?? player.cash ?? 0).toLocaleString(),
        };
    }
    function playerRowHTML(player, index, serverNow) {
        const { active, spectating, eliminated, online, status, role, cash } = row(player, index);
        const playerId = hooks.escape(player.serverId || player.id);
        const name = hooks.escape(player.name);
        const tag = role ? `<span class="player-row-tag player-row-tag-${role} t-micro">${PLAYER_RAIL_ROLE_LABEL[role]}</span>` : '';
        return `<button class="player-row player-row-action${active ? ' is-active' : ''}${spectating ? ' is-spectating' : ''}${eliminated ? ' is-eliminated' : ''}" type="button" data-player-id="${playerId}" aria-label="Open player card for ${name}${spectating ? ', spectating' : eliminated ? ', bankrupt' : ''}">
        ${active ? `<span class="player-row-arrow">${hooks.spriteHtml('arrow', 3)}</span>` : ''}
        <div class="player-row-avatar${spectating ? ' player-row-avatar-spectating' : ''}">${hooks.avatarHtml(player, 4, index)}</div>
        <div class="player-row-main">
          <div class="player-row-nameline">
            ${active ? hooks.spriteHtml('crown', 2) : ''}
            <span class="t-label player-row-name" style="color:${player.textColor}">${name}</span>
            ${tag}
            ${state.phase === 'playing' ? inactiveBadgeHTML(player, serverNow) : ''}
          </div>
          ${spectating ? `<span class="t-micro player-row-spectating-label">SPECTATING</span>` : ''}
          <div class="t-label player-row-cash numeric">$${cash}</div>
        </div>
        <div class="player-row-right">
          ${playerDotHTML(online, eliminated)}
          <span class="t-micro ink-3">${status}</span>
        </div>
      </button>`;
    }
    return function renderPlayers() {
        const seated = state.players.slice(0, state.settings.maxPlayers);
        const list = hooks.getList();
        const addSeat = state.phase === 'lobby' && hasHostSeat(state.players[0]) && seated.length < state.settings.maxPlayers;
        if (hooks.hasRenderer()) {
            hooks.renderModel(list, {
                players: seated.map((player, index) => ({
                    id: String(player.serverId || player.id),
                    name: String(player.name),
                    ...row(player, index),
                    nameColor: player.textColor,
                    avatar: hooks.avatarView(player, 4, index),
                    timer: state.phase === 'playing' ? inactiveBadgeModel(player) : null,
                })),
                addSeat, marks: hooks.marks, now: hooks.currentServerTime,
                formatTime: formatInactiveTime, urgentMs: URGENT_MS,
            });
            return;
        }
        const serverNow = hooks.currentServerTime();
        const rows = seated.map((player, index) => playerRowHTML(player, index, serverNow));
        if (addSeat)
            rows.push(lobbyAddSeatHTML());
        hooks.setHtml(list, rows.join(''));
    };
}
