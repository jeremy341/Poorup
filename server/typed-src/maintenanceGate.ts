// The maintenance lockout as the socket layer sees it: the current state, who may bypass it, the per-socket state broadcast, and the
// refusal answered to a blocked create, join or start.
import { isAdminAccount } from './analyticsApi.js';

import type { createDrainController } from './drainController.js';
import type { createMaintenanceAccess } from './maintenanceAccess.js';
import type { MaintenanceJoin, MaintenanceSnapshot } from './maintenanceState.js';
import type { createSocialApi } from './socketSocialApi.js';

type GateCheck = 'canCreateRoom' | 'canStartRound' | 'canJoinRoom';
type SocketState = MaintenanceSnapshot & { bypass: boolean };
type SocialSocket = Parameters<ReturnType<typeof createSocialApi>['accountForSocket']>[0];
type Socket = {
  data?: SocialSocket['data'] & { maintenanceAccess?: unknown };
  emit?(event: 'maintenance-state', state: SocketState): unknown;
};
type Account = { id?: unknown };
type MaybeAccount = Account | null | undefined;
type GateOptions<S extends Socket> = {
  io?: {
    sockets?: { sockets?: { forEach?(visit: (socket: S) => void): unknown } | null } | null;
  } | null;
  maintenance?: Partial<Pick<ReturnType<typeof createDrainController>, GateCheck | 'snapshot'>> | null;
  maintenanceAccess?: Partial<Pick<ReturnType<typeof createMaintenanceAccess>, 'isGrantActive'>> | null;
  social?: { accountForSocket?(socket: S, payload: Readonly<Record<string, unknown>>): MaybeAccount } | null;
  getAdminIds(): unknown;
};
type GateRefusal = {
  success: false;
  error: string;
  code: 'MAINTENANCE_LOCKOUT' | 'MAINTENANCE_DRAINING';
  maintenance: SocketState;
};

export function createMaintenanceGate<S extends Socket>({ io, maintenance, maintenanceAccess, social, getAdminIds }: GateOptions<S>) {
  function maintenanceSnapshot(): MaintenanceSnapshot {
    return maintenance?.snapshot?.() || {
      mode: 'normal',
      lockout: false,
      message: '',
      releaseId: '',
      drainDeadline: null,
      activeRounds: 0,
    };
  }

  // A socket passes the lockout with a live operator cookie grant (read at the
  // handshake, see server.js) or as an admin account. account undefined means
  // "resolve it from the socket"; null means "known anonymous".
  function maintenanceBypass(socket: S | null | undefined, account?: MaybeAccount) {
    if (maintenanceAccess?.isGrantActive?.(socket?.data?.maintenanceAccess)) return true;
    let resolved = account;
    if (resolved === undefined) {
      try { resolved = social?.accountForSocket?.(socket!, {}) || null; } catch { resolved = null; }
    }
    return isAdminAccount(resolved?.id, getAdminIds());
  }

  // The bypass is only worked out when the plain gate says no, so normal play
  // never pays for the account lookup.
  function gate(check: GateCheck, socket: S | null | undefined, account: MaybeAccount, options: MaintenanceJoin = {}) {
    if (typeof maintenance?.[check] !== 'function') return true;
    if (maintenance[check](options)) return true;
    return maintenance[check]({ ...options, bypass: maintenanceBypass(socket, account) });
  }

  const canCreateRoom = (socket: S | null | undefined, account?: MaybeAccount) => gate('canCreateRoom', socket, account);
  const canStartRound = (socket: S | null | undefined, account?: MaybeAccount) => gate('canStartRound', socket, account);
  const canJoinRoom = (socket: S | null | undefined, account?: MaybeAccount, { reconnecting = false }: { reconnecting?: boolean } = {}) => gate('canJoinRoom', socket, account, { reconnecting });

  // Per-socket copy of the state: bypass tells this client whether to hide the
  // lockout panel. It is never broadcast as one shared value.
  function maintenanceStateFor(socket: S | null | undefined, snapshot = maintenanceSnapshot()): SocketState {
    return { ...snapshot, bypass: maintenanceBypass(socket) };
  }

  function emitMaintenanceState(socket: S | null | undefined, snapshot?: MaintenanceSnapshot) {
    socket?.emit?.('maintenance-state', maintenanceStateFor(socket, snapshot));
  }

  function broadcastMaintenanceState(snapshot = maintenanceSnapshot()) {
    io?.sockets?.sockets?.forEach?.(socket => emitMaintenanceState(socket, snapshot));
  }

  // Refusal for a lockout gate, or for the older drain/maintenance pause.
  function lockoutRefusal(socket: S | null | undefined, pausedError = 'New rooms are paused for maintenance.'): GateRefusal {
    const snapshot = maintenanceSnapshot();
    return snapshot.lockout
      ? { success: false, error: 'The site is closed for maintenance.', code: 'MAINTENANCE_LOCKOUT', maintenance: maintenanceStateFor(socket, snapshot) }
      : { success: false, error: pausedError, code: 'MAINTENANCE_DRAINING', maintenance: maintenanceStateFor(socket, snapshot) };
  }

  return { maintenanceSnapshot, maintenanceBypass, canCreateRoom, canStartRound, canJoinRoom, maintenanceStateFor, emitMaintenanceState, broadcastMaintenanceState, lockoutRefusal };
}
