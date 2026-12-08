import { hudPrimaryState, isLocalTurn, needsAcquisitionDecision } from './turnState.js';
import type { TurnState } from './turnState.js';

export interface HudPlayer {
  readonly id: string;
  readonly clientId?: string;
  readonly name: string;
  readonly textColor?: string;
  readonly cash: number;
  readonly visualCash?: number;
  readonly jailFree?: number;
  readonly isHost?: boolean;
  readonly bankrupt?: boolean;
  readonly spectating?: boolean;
}

export interface HudState extends TurnState {
  readonly clientId: string;
  readonly players: readonly HudPlayer[];
  readonly dice: readonly number[];
  readonly settings: { readonly startingCash: number };
  readonly jail: Readonly<Record<string, number>>;
  readonly flights?: { readonly options?: readonly unknown[] } | null;
  readonly pool: number;
}

export interface HudControls {
  onPrimary(): void;
  onPayFine(): void;
  onUseCard(): void;
  onFlight(anchor: HTMLButtonElement): void;
}

export interface HudActionView {
  readonly primary: { readonly label: string; readonly disabled: boolean };
  readonly jailFine: boolean;
  readonly jailCard: boolean;
  readonly flight: boolean;
  readonly otherDisabled: boolean;
}

export type HudActionsModel = HudActionView & HudControls;

export function localHudPlayer(state: HudState): HudPlayer | null {
  return (state.clientId && state.players.find(player => player.clientId === state.clientId))
    || state.players.find(player => player.id === 'p1')
    || state.players[0]
    || null;
}

function primaryActionView(state: HudState): HudActionView['primary'] {
  // The host starts the round from the rules rail. Other seats wait for the host.
  if (state.phase === 'lobby') {
    return { disabled:true, label:state.players[0]?.isHost ? 'Press Start Round' : 'Host Starts Round' };
  }
  return hudPrimaryState(state, state.phase !== 'playing');
}

function currentJailPlayer(state: HudState, current: HudPlayer | null, ready: boolean): HudPlayer | null {
  if (!ready || current === null) return null;
  return (state.jail[current.id] || 0) > 0 ? current : null;
}

function showFlightAction(state: HudState, ready: boolean): boolean {
  // Only the server can offer authoritative routes; this is a display rule.
  return ready && !needsAcquisitionDecision(state) && (state.flights?.options?.length || 0) > 0;
}

export function hudActionView(state: HudState, current: HudPlayer | null): HudActionView {
  const ready = isLocalTurn(state) && state.turnStage === 'roll';
  const jailed = currentJailPlayer(state, current, ready);
  return {
    primary: primaryActionView(state),
    jailFine: jailed !== null && jailed.cash >= 50,
    jailCard: jailed !== null && (jailed.jailFree || 0) > 0,
    flight: showFlightAction(state, ready),
    otherDisabled: Boolean(state.busy || state.presentationBusy),
  };
}

type Pip = readonly [number, number];
type DiceFace = 1 | 2 | 3 | 4 | 5 | 6;
export const DIE_PIPS: Readonly<Record<DiceFace, readonly Pip[]>> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
export const DICE_FACE_TICK_MS = 80;

export interface HudDiceModel {
  readonly faces: readonly [number, number];
  readonly pips: Readonly<Record<number, readonly Pip[]>>;
  readonly waiting: boolean;
  readonly animateFaces: boolean;
}

// These faces are cosmetic. The final faces come only from the room snapshot.
export function nextRollingFace(previous: number): number {
  return ((previous + Math.floor(Math.random() * 5)) % 6) + 1;
}

export function normalizeDieFace(value: number | undefined): DiceFace {
  return value === 2 || value === 3 || value === 4 || value === 5 || value === 6 ? value : 1;
}

export function isDiePip(cells: readonly Pip[], index: number): boolean {
  return cells.some(([x, y]) => x === index % 3 && y === Math.floor(index / 3));
}
