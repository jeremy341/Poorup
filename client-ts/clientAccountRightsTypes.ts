export type RightsState = 'guest' | 'pending' | 'active';
export type RightsFormKind = 'delete' | 'cancel' | 'recovery';

export interface OwnerRightsAccount {
  readonly username?: string;
  readonly isAdmin?: boolean;
  accountDeactivated?: boolean;
  deletionDueAt?: string | null;
  deletionRequestedAt?: string | null;
  deletionRequestId?: string | null;
}

// Older callers supply the account directly. The live room state uses the
// account/session wrapper and may retain its legacy bearer during migration.
export interface OwnerRightsSession extends OwnerRightsAccount {
  readonly account?: OwnerRightsAccount | null;
  readonly sessionToken?: string;
}

export interface RightsProjection {
  readonly state: RightsState;
  readonly dueAt: string | null;
  readonly requestedAt: string | null;
}

export interface RightsMarkupInput extends OwnerRightsSession {
  readonly state?: RightsState;
  readonly dueAt?: string | null;
  readonly requestedAt?: string | null;
}

export interface OwnerRightsState {
  account: OwnerRightsSession | null;
  profiles?: unknown;
  achievementRecords?: unknown;
  unlockedAchievements?: unknown;
  social?: unknown;
}

export type AccountLifecycleState = 'deletion-pending' | 'deletion-cancelled' | 'deleted' | 'signed-out';
export interface AccountLifecycleEvent {
  readonly state: AccountLifecycleState;
  readonly dueAt?: string | null;
  readonly requestedAt?: string | null;
  readonly requestId?: string | null;
}

export type RightsBroadcastEvent = AccountLifecycleEvent | { readonly state: 'recovery-email-pending' };

export interface SessionFields { readonly sessionToken?: string }
interface PasswordFields extends SessionFields { readonly currentPassword: string }

export interface RightsRequests {
  readonly 'account-export': SessionFields;
  readonly 'account-revoke-sessions': SessionFields;
  readonly 'account-delete-request': PasswordFields & { readonly typedPhrase: string; readonly requestId: string };
  readonly 'account-delete-cancel': PasswordFields & { readonly requestId: string };
  readonly 'account-recovery-email-request': PasswordFields & { readonly email: string };
}

export interface RightsReply {
  readonly success?: boolean;
  readonly error?: string;
  readonly dueAt?: string | null;
  readonly requestId?: string | null;
  readonly document?: unknown;
  readonly contentType?: string;
  readonly filename?: string;
}

export type RightsAck = RightsReply | null | undefined;

export interface AccountRightsHooks {
  readonly state?: OwnerRightsState | null;
  readonly emitServer?: <Event extends keyof RightsRequests>(
    event: Event, payload: RightsRequests[Event], ack: (response?: RightsReply | null) => void,
  ) => void;
  readonly announce?: (message: string) => void;
  readonly refresh?: () => void;
  readonly setSurfaceReturnFocus?: (trigger: HTMLElement) => void;
}
