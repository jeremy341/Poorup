// One existing Socket.IO transport. Every retry reuses the same payload and
// request ID; a trusted room snapshot can cancel the outstanding attempt.
import type { RoomVisibility } from "./rooms.js";

export type RoomEntryEvent = "create-room" | "join-room";
export interface RoomEntryPayload {
  readonly roomCode?: string;
  readonly roomId?: string;
  readonly roomName?: string;
  readonly boardVariant?: string;
  readonly visibility?: RoomVisibility;
  readonly nickname?: string;
  readonly color?: string;
  readonly avatarGrid?: readonly (readonly (number | string | null)[])[] | null;
  readonly requestId?: string;
}
export interface RoomEntryAck {
  readonly success?: boolean;
  readonly error?: string;
  readonly created?: boolean;
  readonly roomCode?: string | null;
  readonly visibility?: RoomVisibility;
  readonly hostId?: string | null;
  readonly playerId?: string | null;
  readonly bots?: number;
}
type Reply = RoomEntryAck | null | undefined;
type Ack = (reply: Reply) => void;
export type TimerId = ReturnType<typeof setTimeout>;
interface RoomEntryOptions {
  emit(event: RoomEntryEvent, payload: RoomEntryPayload, receive: Ack): void;
  event: RoomEntryEvent;
  payload: RoomEntryPayload;
  onResponse: Ack;
  onTimeout: () => void;
  timeoutMs?: number;
  maxRetries?: number;
  schedule?: (run: () => void, delayMs: number) => TimerId;
  cancel?: (timer: TimerId) => void;
}
export interface RoomEntryAttempt {
  cancel(): void;
}
interface RoomPlayer {
  readonly clientId?: string;
  readonly id?: string | null;
  readonly roomPlayerId?: string | null;
  readonly isBot?: boolean;
}
type SnapshotPlayers = readonly (RoomPlayer | null | undefined)[];
export interface RoomSnapshot {
  readonly room?: {
    readonly roomCode?: string | null;
    readonly visibility?: RoomVisibility;
    readonly hostId?: string | null;
    readonly players?: SnapshotPlayers | null;
  } | null;
  readonly game?: { readonly players?: SnapshotPlayers | null } | null;
}
interface DirectoryEntry {
  readonly roomId?: unknown;
  readonly state?: unknown;
  readonly visibility?: unknown;
  readonly cap?: unknown;
  readonly seats?: unknown;
}

const ROOM_ENTRY_ACK_TIMEOUT_MS = 4000;
const ROOM_ENTRY_ACK_RETRIES = 2;

export function sendRoomEntryWithRetries({
  emit,
  event,
  payload,
  onResponse,
  onTimeout,
  timeoutMs = ROOM_ENTRY_ACK_TIMEOUT_MS,
  maxRetries = ROOM_ENTRY_ACK_RETRIES,
  schedule = setTimeout,
  cancel = clearTimeout,
}: RoomEntryOptions): RoomEntryAttempt {
  let active = true;
  let retries = 0;
  let timer: TimerId | null = null;

  const stopTimer = () => {
    if (timer !== null) cancel(timer);
    timer = null;
  };
  const finish: Ack = (response) => {
    if (!active) return;
    active = false;
    stopTimer();
    onResponse(response);
  };
  const send = () => {
    timer = schedule(() => {
      if (!active) return;
      timer = null;
      if (retries < maxRetries) {
        retries += 1;
        send();
        return;
      }
      active = false;
      onTimeout();
    }, timeoutMs);
    emit(event, payload, finish);
  };

  send();
  return {
    cancel() {
      if (!active) return;
      active = false;
      stopTimer();
    },
  };
}

export function roomEntryAckFromSnapshot(snapshot: RoomSnapshot | null | undefined, clientId: string): RoomEntryAck | null {
  const room = snapshot?.room;
  const players = snapshotPlayers(snapshot);
  const player = players.find(candidate => candidate?.clientId === clientId);
  if (!room || !player) return null;
  return {
    success: true,
    created: true,
    roomCode: Object.prototype.hasOwnProperty.call(room, "roomCode") ? room.roomCode : null,
    visibility: room.visibility === "public" ? "public" : "private",
    hostId: room.hostId || null,
    playerId: player.id || player.roomPlayerId || null,
    bots: players.filter(candidate => candidate?.isBot).length,
  };
}

function snapshotPlayers(snapshot: RoomSnapshot | null | undefined): SnapshotPlayers {
  const gamePlayers = snapshot?.game?.players;
  if (Array.isArray(gamePlayers)) return gamePlayers;
  return Array.isArray(snapshot?.room?.players) ? snapshot.room.players : [];
}

function isOpenQuickTableRoom(room: DirectoryEntry | null | undefined): room is DirectoryEntry {
  const seats = Number(room?.seats);
  const cap = Number(room?.cap);
  const surface = `${room?.visibility || ""}:${room?.state || ""}`;
  return surface === "public:open" && Boolean(room?.roomId) && Number.isFinite(seats) && Number.isFinite(cap) && seats < cap;
}

/**
 * Prefer the nearest-full public table. The authoritative server still checks
 * each join. Tie breaks are stable across different directory response order.
 */
export function chooseQuickTableRoom(rooms: unknown = []): DirectoryEntry[] {
  const candidates: readonly (DirectoryEntry | null | undefined)[] = Array.isArray(rooms) ? rooms : [];
  return candidates.filter(isOpenQuickTableRoom).sort((a, b) => {
    const openA = Number(a.cap) - Number(a.seats);
    const openB = Number(b.cap) - Number(b.seats);
    return openA - openB || String(a.roomId).localeCompare(String(b.roomId));
  });
}
