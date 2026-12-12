import { formatInactiveTime, inactiveBadgeHTML, inactiveBadgeModel, URGENT_MS } from './roomPresence.js';
import type { InactiveBadgeModel, PresencePlayer } from './roomPresence.js';

type Role = 'host' | 'computer' | 'ready' | 'waiting';
export const PLAYER_RAIL_ROLE_LABEL: Readonly<Record<Role, string>> = {
  host: 'HOST',
  computer: 'COMPUTER',
  ready: 'READY',
  waiting: 'NOT READY',
};

export interface PlayerRailSeat<Face> {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly spectating: boolean;
  readonly eliminated: boolean;
  readonly online: boolean;
  readonly nameColor?: string;
  readonly role: Role | null;
  readonly status: string;
  readonly cash: string;
  readonly avatar: Face;
  readonly timer: InactiveBadgeModel | null;
}

export interface PlayerRailView<Face> {
  readonly players: readonly PlayerRailSeat<Face>[];
  readonly addSeat: boolean;
  readonly marks: {
    readonly arrow: readonly string[];
    readonly crown: readonly string[];
    readonly fill: string;
  };
  readonly now: () => number;
  readonly formatTime: (remaining: number) => string;
  readonly urgentMs: number;
}

interface Seat extends PresencePlayer {
  readonly isHost?: boolean;
  readonly ready?: boolean;
  readonly bot?: boolean;
  readonly bankrupt?: boolean;
  readonly spectating?: boolean;
  readonly online?: boolean;
  readonly textColor?: string;
  readonly cash?: number | null;
  readonly visualCash?: number | null;
  readonly botBrain?: string;
  readonly botDifficulty?: string;
}

interface RailState {
  readonly phase: string;
  readonly turnIndex: number;
  readonly hostId?: string | null;
  readonly players: readonly Seat[];
  readonly settings: { readonly maxPlayers: number };
}

interface RailHooks<Face> {
  getList(): HTMLElement | null;
  currentServerTime(): number;
  hasRenderer(): boolean;
  renderModel(list: HTMLElement | null, model: PlayerRailView<Face>): void;
  setHtml(list: HTMLElement | null, html: string): void;
  escape(value: unknown): string;
  spriteHtml(name: 'arrow' | 'crown', size: number): string;
  avatarHtml(player: Seat, size: number, index: number): string;
  avatarView(player: Seat, size: number, index: number): Face;
  marks: PlayerRailView<Face>['marks'];
}

function lobbyAddSeatHTML(): string {
  return `<button class="player-add-row" type="button" data-add-computer>
    <span class="player-row-avatar" aria-hidden="true">+</span>
    <span class="t-label">Add computer player</span>
  </button>`;
}

function playerDotHTML(online: boolean, eliminated: boolean): string {
  if (eliminated) return `<span class="player-row-dot player-row-dot-spectating"></span>`;
  const background = online ? '#35a653' : '#3a382a';
  const boxShadow = online ? '0 0 5px rgb(53 166 83 / 60%)' : 'none';
  return `<span class="player-row-dot" style="background:${background};box-shadow:${boxShadow}"></span>`;
}

function playerStatusLabel(player: Seat, spectating: boolean): string {
  if (spectating) return 'SPECTATING';
  if (player.bankrupt) return 'BANKRUPT';
  if (!player.online) return 'AFK';
  if (player.id === 'p1') return 'YOU';
  if (player.bot) return `COMPUTER · ${(player.botBrain || 'ai').toUpperCase()} · ${(player.botDifficulty || 'table').toUpperCase()}`;
  return 'ONLINE';
}

export function createPlayerRailRenderer<Face>(state: RailState, hooks: RailHooks<Face>): () => void {
  function hasHostSeat(player: Seat | undefined): boolean {
    return Boolean(player && (player.isHost || (player.serverId && player.serverId === state.hostId)));
  }

  function roleFor(player: Seat): Role | null {
    if (state.phase === 'playing') return null;
    if (hasHostSeat(player)) return 'host';
    if (player.bot) return 'computer';
    return state.phase === 'lobby' && player.online ? (player.ready ? 'ready' : 'waiting') : null;
  }

  function row(player: Seat, index: number) {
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

  function playerRowHTML(player: Seat, index: number, serverNow: number): string {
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

  return function renderPlayers(): void {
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
    if (addSeat) rows.push(lobbyAddSeatHTML());
    hooks.setHtml(list, rows.join(''));
  };
}
