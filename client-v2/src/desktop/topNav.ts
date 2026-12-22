import type { GameRoomHeaderModel } from './headers.js';

export const CONNECTION_COPY = Object.freeze({
  connecting: 'CONNECTING…',
  online: 'ONLINE',
  reconnecting: 'RECONNECTING…',
  offline: 'OFFLINE',
});

type Connection = keyof typeof CONNECTION_COPY;
type ConnectionView = { readonly status: Connection; readonly copy: (typeof CONNECTION_COPY)[Connection] };

interface BoardHeaderState {
  readonly connectionStatus?: string;
  readonly roomCode?: string | null;
  readonly roomVisibility?: string;
  readonly boardVariant?: string | null;
  readonly settings?: { readonly boardVariant?: string | null };
  readonly players: readonly { readonly name?: string; readonly online?: unknown }[];
  readonly turnIndex: number;
  readonly phase: string;
}

interface TopNavHost {
  readonly getDocument: () => Document;
  readonly getState: () => BoardHeaderState;
  readonly setText: (node: Element | null, text: string) => unknown;
  readonly renderRoomHeader: (node: HTMLElement | null, model: GameRoomHeaderModel) => boolean;
  readonly renderTurnLabel: (node: HTMLElement | null, model: { readonly turn: string }) => boolean;
}

export function connectionView(status: string | undefined): ConnectionView {
  switch (status) {
    case 'connecting': case 'online': case 'reconnecting':
      return { status, copy: CONNECTION_COPY[status] };
    default:
      return { status: 'offline', copy: CONNECTION_COPY.offline };
  }
}

function setDotMode(dot: Element, online: boolean): void {
  dot.classList.toggle('dot-green', online);
  dot.classList.toggle('dot-red', !online);
  dot.classList.toggle('blink', online);
}

function roomCopyLabel(code: string, isPublic: boolean): string {
  if (isPublic) return 'Public room';
  if (code === '----') return 'Room code unavailable';
  return `Copy room code ${code}`;
}

export function boardHeaderModel(state: BoardHeaderState, view: ConnectionView): GameRoomHeaderModel {
  const publicRoom = state.roomVisibility === 'public';
  const code = state.roomCode || '----';
  const board = String(state.boardVariant || state.settings?.boardVariant || 'standard-40').toUpperCase();
  return {
    publicRoom,
    room: publicRoom ? 'PUBLIC' : code,
    copyLabel: roomCopyLabel(code, publicRoom),
    lobby: `${board} · ${publicRoom ? 'PUBLIC' : code}`,
    online: view.status === 'online' ? `${state.players.filter(player => player.online).length} ONLINE` : view.copy,
  };
}

export function boardTurnLabel({ phase, players, turnIndex }: Pick<BoardHeaderState, 'phase' | 'players' | 'turnIndex'>): string {
  if (phase === 'playing') return players[turnIndex]?.name || 'SYNCING';
  return phase === 'lobby' ? 'LOBBY' : 'SETUP';
}

export function createTopNav(host: TopNavHost) {
  function renderConnectionStatus(): void {
    const document = host.getDocument();
    const state = host.getState();
    const view = connectionView(state.connectionStatus);
    const isOnline = view.status === 'online';
    const model = boardHeaderModel(state, view);
    host.setText(document.querySelector('#home-connection-label'), view.copy);
    document.querySelectorAll('[data-global-connection-label]').forEach(label => host.setText(label, view.copy));

    if (!host.renderRoomHeader(document.querySelector('#view-game .topnav-group'), model)) {
      host.setText(document.querySelector('#topnav-online'), model.online);
    }
    document.querySelectorAll('[data-global-online] .dot, #view-home .online .dot, #home-status-note .dot')
      .forEach(dot => setDotMode(dot, isOnline));

    const gameNote = document.querySelector<HTMLElement>('#topnav-connection-note');
    if (gameNote) {
      gameNote.dataset.connection = view.status;
      host.setText(gameNote.querySelector('.t-micro'), view.copy);
      const dot = gameNote.querySelector('.dot');
      if (dot) setDotMode(dot, isOnline);
    }

    const homeNote = document.querySelector<HTMLElement>('#home-status-note');
    if (homeNote) {
      homeNote.dataset.connection = view.status;
      host.setText(homeNote.querySelector('.t-micro'), isOnline
        ? 'LIVE SERVER · CREATE OR JOIN A ROOM · NO ACCOUNT REQUIRED'
        : `${view.copy} · ROOM ACTIONS WILL RETRY AUTOMATICALLY`);
    }
  }

  return {
    renderConnectionStatus,
    turnTagText: () => boardTurnLabel(host.getState()),
    renderTopNav() {
      const document = host.getDocument();
      const state = host.getState();
      const turn = boardTurnLabel(state);
      if (!host.renderTurnLabel(document.querySelector('#view-game .topnav-turn'), { turn })) {
        const model = boardHeaderModel(state, connectionView(state.connectionStatus));
        host.setText(document.querySelector('#topnav-room'), model.room);
        host.setText(document.querySelector('#topnav-lobby'), model.lobby);
        host.setText(document.querySelector('#topnav-online'), model.online);
        const turnLabel = document.querySelector('#topnav-turn-label');
        host.setText(turnLabel, turn);
        turnLabel?.setAttribute('aria-label', 'Current turn: ' + turn);
        const copy = document.querySelector<HTMLButtonElement>('#topnav-room-copy');
        if (copy) {
          copy.classList.toggle('is-public', model.publicRoom);
          copy.disabled = model.publicRoom;
          copy.setAttribute('aria-label', model.copyLabel);
          copy.setAttribute('title', model.copyLabel);
        }
      }
      const invite = boardHeaderModel(state, connectionView(state.connectionStatus));
      host.setText(document.querySelector('#lobby-invite-code'), invite.room);
      document.querySelector('#lobby-invite')?.classList.toggle('is-public', invite.publicRoom);
      renderConnectionStatus();
    },
  };
}
