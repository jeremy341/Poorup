export type MaintenanceMode = 'normal' | 'draining' | 'maintenance';
export type OperatorAvailability = 'unknown' | 'available' | 'unavailable';
export type OperatorTone = '' | 'error' | 'ok';

export interface MaintenanceSnapshot {
  readonly mode: MaintenanceMode;
  readonly lockout: boolean;
  readonly message: string;
  readonly releaseId: string;
  readonly drainDeadline: string | null;
  readonly activeRounds: number;
  // This is a read-only disposition from the server for this connection.
  readonly bypass: boolean;
}

export type OperatorUrl = '/maintenance/unlock' | '/maintenance/logout';
export interface OperatorHttpResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly headers?: Pick<Headers, 'get'>;
  json(): unknown | Promise<unknown>;
}

export type OperatorFetch = (url: OperatorUrl, options: RequestInit) => Promise<OperatorHttpResponse>;

export interface OperatorRequestOptions {
  readonly fetcher?: OperatorFetch;
}

export interface OperatorAvailabilityResult {
  readonly availability: OperatorAvailability;
  readonly bypass: boolean;
}

export type OperatorSignInResult =
  | { readonly kind: 'limited'; readonly retryAfterSeconds: number }
  | { readonly kind: 'ok' | 'wrong' | 'unavailable' | 'error' | 'network' };

export interface MaintenanceUiHooks {
  readonly emitServer?: (
    event: 'get-maintenance-state',
    payload: Readonly<Record<string, never>>,
    ack: (response: unknown) => void,
  ) => void;
  readonly reconnectSocket?: () => void;
  readonly openAdminSignIn?: (trigger: HTMLElement) => void;
  readonly fetcher?: OperatorFetch | null;
}
