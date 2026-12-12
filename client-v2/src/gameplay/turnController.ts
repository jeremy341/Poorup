// Shared by the plain and React clients. DOM and the existing socket remain
// with the production host; no additional transport, game rules, or timers
// beyond the existing ACK timeout are introduced here.
import { canActForStage, finishTurnRequest, primaryIntent } from './turnState.js';
import type { TurnKind, TurnState } from './turnState.js';

interface GameReply { readonly success?: boolean }
type Reply = GameReply | null | undefined;
type Ack = (reply: Reply) => void;
type EmptyPayload = Readonly<Record<string, never>>;
interface TurnTransport {
  (event: 'roll-dice' | 'end-turn', payload: { readonly requestId: string }, callback: Ack): void;
  (event: 'start-game', payload: EmptyPayload, callback: Ack): void;
}
interface PurchaseCallbacks {
  onResponse: Ack;
  onTimeout: () => void;
}
export interface GameActionsHost<Status> {
  emitServer: TurnTransport;
  emitWithChatError(event: 'start-game', payload: EmptyPayload, message: string): void;
  emitPurchase(tileIndex: number, callbacks: PurchaseCallbacks): void;
  createRequestId(kind: TurnKind): string;
  captureActionStatusNode(): Status;
  announceActionStatus(message: string, node: Status): void;
  reportChatError(response: Reply, message: string, node: Status): void;
  renderHud(): void;
  renderAll(): void;
  playRollSound(): void;
  reopenAuction(): void;
  showPurchase(tileIndex: number): void;
  dismissPurchase(): void;
  closePopup(): void;
}

interface Clock {
  after(callback: () => void, delayMs: number): number;
  cancel(handle: number): void;
}

const browserClock: Clock = {
  after: (callback, delayMs) => window.setTimeout(callback, delayMs),
  cancel: handle => window.clearTimeout(handle),
};
const TURN_TIMEOUT_MS = 8_000;
const turns = {
  roll: {
    event: 'roll-dice', stage: 'roll',
    error: 'The roll could not be completed.',
    timeout: 'Roll could not be confirmed. Try again.',
  },
  'end-turn': {
    event: 'end-turn', stage: 'end',
    error: 'The turn could not be ended.',
    timeout: 'The turn could not be confirmed. Try again.',
  },
} as const;

export function createGameActions<Status>(state: TurnState, host: GameActionsHost<Status>, clock: Clock = browserClock) {
  function createTurnRequest(kind: TurnKind): string {
    const requestId = host.createRequestId(kind);
    state.pendingAction = { kind, requestId };
    return requestId;
  }

  function executeTurn(seat: number, kind: TurnKind): void {
    const action = turns[kind];
    if (!canActForStage(state, seat, action.stage)) return;
    state.busy = true;
    if (kind === 'roll') {
      state.rolling = true;
      host.playRollSound();
    }

    const requestId = createTurnRequest(kind);
    const statusNode = host.captureActionStatusNode();
    host.renderHud();
    let settled = false;
    const finish = (): boolean => {
      if (settled) return false;
      settled = true;
      finishTurnRequest(state, kind, requestId);
      return true;
    };

    const timer = clock.after(() => {
      if (!finish()) return;
      host.announceActionStatus(action.timeout, statusNode);
      host.renderAll();
    }, TURN_TIMEOUT_MS);
    host.emitServer(action.event, { requestId }, response => {
      if (!finish()) return;
      clock.cancel(timer);
      host.reportChatError(response, action.error, statusNode);
      host.renderAll();
    });
  }

  async function runTurn(seat: number): Promise<void> { executeTurn(seat, 'roll'); }

  return {
    createTurnRequest,
    runTurn,
    endTurn(seat: number) { executeTurn(seat, 'end-turn'); },
    primaryTurnAction(): void {
      const intent = primaryIntent(state);
      switch (intent.kind) {
        case 'auction': host.reopenAuction(); return;
        case 'purchase': host.showPurchase(intent.tileIndex); return;
        case 'end-turn': executeTurn(0, 'end-turn'); return;
        case 'roll': void runTurn(0); return;
        case 'none': return;
      }
    },
    startGame(): void {
      host.emitWithChatError('start-game', {}, 'Only the host can start the game.');
    },
    startRound(onResult?: Ack | null): void {
      host.emitServer('start-game', {}, response => onResult?.(response));
    },
    buyTile(tile: { readonly i?: number | null } | null | undefined, submittedStatusNode?: Status, onSuccess?: (() => void) | null): void {
      if (tile?.i == null) return;
      const statusNode = submittedStatusNode || host.captureActionStatusNode();
      host.emitPurchase(tile.i, {
        onResponse(response) {
          host.reportChatError(response, 'That deed is no longer available.', statusNode);
          if (response?.success === false) return;
          if (onSuccess) onSuccess();
          else {
            state.pendingBuyTile = null;
            host.dismissPurchase();
          }
          host.closePopup();
        },
        onTimeout() {
          host.announceActionStatus('The purchase could not be confirmed. Try again.', statusNode);
        },
      });
    },
  };
}
