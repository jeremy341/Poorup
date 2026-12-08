// Display and local intent-lock policy. The server alone can settle game actions.
type Stage = 'roll' | 'end';
export type TurnKind = 'roll' | 'end-turn';
export interface PendingTurn { readonly kind: TurnKind; readonly requestId: string }
export interface TurnLock {
  pendingAction: PendingTurn | null;
  busy: boolean;
  readonly presentationBusy: boolean;
  rolling: boolean;
}
interface SeatStatus { readonly bankrupt?: boolean; readonly spectating?: boolean }
export interface TurnState extends TurnLock {
  readonly phase: 'home' | 'setup' | 'lobby' | 'playing';
  readonly turnIndex: number;
  readonly turnStage: Stage;
  readonly players: readonly SeatStatus[];
  pendingBuyTile: number | null;
  readonly sponsorship: unknown;
  readonly auction: unknown;
}

function localSeatPlayable(state: TurnState): boolean {
  const local = state.players[0];
  return !local?.bankrupt && !local?.spectating;
}

export function isLocalTurn(state: TurnState): boolean {
  return state.phase === 'playing' && state.turnIndex === 0 && localSeatPlayable(state);
}

export function needsAcquisitionDecision(state: TurnState): boolean {
  return Boolean(state.auction || state.pendingBuyTile != null || state.sponsorship);
}

export function canActForStage(state: TurnState, seat: number, stage: Stage): boolean {
  return state.phase === 'playing' && localSeatPlayable(state) && state.turnIndex === seat
    && !state.busy && !state.presentationBusy && state.turnStage === stage;
}

type PrimaryIntent =
  | { kind: 'auction' | 'roll' | 'end-turn' | 'none' }
  | { kind: 'purchase'; tileIndex: number };

export function primaryIntent(state: TurnState): PrimaryIntent {
  if (state.auction && state.phase === 'playing' && localSeatPlayable(state)) return { kind: 'auction' };
  if (!isLocalTurn(state) || state.busy || state.presentationBusy) return { kind: 'none' };
  if (state.pendingBuyTile != null) return { kind: 'purchase', tileIndex: state.pendingBuyTile };
  if (needsAcquisitionDecision(state)) return { kind: 'none' };
  return { kind: state.turnStage === 'end' ? 'end-turn' : 'roll' };
}

function readyHudStage(state: TurnState): Stage | null {
  const locked = needsAcquisitionDecision(state);
  if (!isLocalTurn(state) || locked || state.busy || state.presentationBusy) return null;
  const stage = state.turnStage;
  return stage === 'roll' || stage === 'end' ? stage : null;
}

function hudPrimaryLabel(state: TurnState, waiting: boolean, readyStage: Stage | null): string {
  if (waiting) return 'Join First';
  if (state.rolling) return 'Rolling…';
  if (state.pendingBuyTile != null) return 'Resolve Purchase';
  if (state.sponsorship) return 'Resolve Sponsorship';
  if (state.auction) return 'Resolve Auction';
  if (readyStage === 'end') return 'End Turn';
  return readyStage === 'roll' ? 'Roll Dice' : 'Waiting…';
}

export function hudPrimaryState(state: TurnState, waiting: boolean): { label: string; disabled: boolean } {
  const readyStage = readyHudStage(state);
  // The same button reopens dismissed cards. Auction participation is not
  // restricted to the active seat, unlike other primary actions.
  const reopensAuction = Boolean(state.auction) && localSeatPlayable(state);
  const disabled = state.presentationBusy || (!(state.pendingBuyTile != null || reopensAuction) && readyStage === null);
  return { label: hudPrimaryLabel(state, waiting, readyStage), disabled };
}

function clearLocalLock(state: TurnLock, clearRolling: boolean): void {
  state.busy = false;
  if (clearRolling && !state.presentationBusy) state.rolling = false;
}

export function reconcileTurnLock(state: TurnLock): void {
  // Snapshots may precede the ACK and must not unlock an unacknowledged turn.
  if (!state.pendingAction) clearLocalLock(state, true);
}

export function finishTurnRequest(state: TurnLock, kind: TurnKind, requestId: string): void {
  // An old ACK cannot clear the lock of a subsequent turn or table.
  if (state.pendingAction?.requestId !== requestId) return;
  state.pendingAction = null;
  clearLocalLock(state, kind === 'roll');
}
