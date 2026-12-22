// Globals the specs install in the page under test.
import type { FixtureState } from './clientState.js';
import type { TestGameSummary } from './server.js';

interface Emission {
  event: string;
  payload: Record<string, unknown>;
  ack: (response: unknown) => void;
  respond: (response: unknown) => void;
}

interface FixtureSocket {
  id: string;
  connected: boolean;
  on(event: string, handler: (...args: never[]) => void): void;
  once(event: string, handler: () => void): void;
  off(event: string, handler: (...args: never[]) => void): void;
  emit(event: string, payload: unknown, ack?: (response: unknown) => void): void;
  connect(): void;
  disconnect(): void;
}

interface AccountSeed extends Record<string, unknown> {
  id: string;
}

declare global {
  /** A socket acknowledgement the specs hold on to and fire later. */
  type Ack = (response?: unknown) => void;

  interface Window {
    io: (options?: { autoConnect?: boolean; reconnection?: boolean }) => FixtureSocket;

    statusMutations: number;
    seenRollWithPendingTrade: boolean;
    financeOffers: Pick<Emission, 'event' | 'payload'>[];
    counterAck: {
      requests: Emission[];
      railUpdates: boolean[];
      open: (id: string) => void;
      builder: () => void;
      state: FixtureState;
    };
    repayAck: {
      requests: Emission[];
      railUpdates: boolean[];
      open: (id: string) => void;
      state: FixtureState;
      oldInput: Element | null;
    };
    financeAcknowledgements: { requests: Emission[]; notices: string[]; railUpdates: boolean[]; open: () => void };

    __aboutDocument: string;
    __aboutSocket: FixtureSocket;
    __accountA: AccountSeed;
    __accountB: AccountSeed;
    __accountAVisibleBeforeLogout: boolean;
    __accountEvents: string[];
    __accountReadyReconnects: number;
    __ack: (response: unknown) => void;
    __beginAuthTransition: () => void;
    __bets: unknown[];
    __casino: typeof import('../../public/clientCasinoUi.js');
    __deedAcknowledgements: { requests: Emission[]; announcements: string[] };
    __deedRequests: { event: string; payload: unknown }[];
    __deedTruthAction: (event: string, payload: unknown) => Promise<{ response: unknown; snapshot: unknown }>;
    __deedTruthHarness: {
      state: FixtureState;
      sync: typeof import('../../public/clientStateSync.js');
      deeds: typeof import('../../public/clientDeedDetailUi.js');
      trades: typeof import('../../public/clientTradeUi.js');
      renderAll: () => void;
      syncHost: object;
    };
    __exchangeStatus: number | null;
    __feeEmits: { event: string; payload: unknown }[];
    __feeRequests: { event: string; payload: unknown }[];
    __financeEntry: { trade: typeof import('../../public/clientTradeUi.js'); state: FixtureState };
    __flightEmits: { event: string; payload: unknown }[];
    __fundingTerms: { event: string; payload: Record<string, unknown> }[];
    __installIpadModalCapture: () => Promise<void>;
    __ipadModalCapture: {
      state: FixtureState;
      board: typeof import('../../public/clientBoardData.js');
      popup: typeof import('../../public/clientPopupUi.js');
      surfaces: typeof import('../../public/clientSurfaces.js');
      trade: Omit<typeof import('../../public/clientTradeUi.js'), 'openFinancingModal'> & { openFinancingModal(kind: string, propertyIndex?: number): void };
      deed: typeof import('../../public/clientDeedDetailUi.js');
      sponsorship: typeof import('../../public/clientSponsorshipUi.js');
      social: typeof import('../../public/clientSocialSurfaces.js');
      openDeed: (index: number) => void;
    };
    __legacyEmissions: { event: string; payload: unknown }[];
    __legacyState: FixtureState;
    __legacyToken: string;
    __legacyTrade: typeof import('../../public/clientTradeUi.js');
    __loginCookieAccountB: () => void;
    __logoutPromise: Promise<unknown>;
    __logoutSessionHeader: string;
    __logoutTimedOutAccount: () => void;
    __manageBankSale: (event: string, payload: unknown) => Promise<{ response: { success: boolean }; cash: number; summary: TestGameSummary }>;
    __ownedDeedNavigation: { state: FixtureState; board: typeof import('../../public/clientBoardRender.js') };
    __owner: { account: { sessionToken: string; account: Record<string, unknown> } };
    __probeSocket: FixtureSocket;
    __reconnectRequested: boolean;
    __rentProposal: (payload: object) => Promise<unknown>;
    __replyAccountRegister: boolean;
    __resolveLateSession: (response: unknown) => void;
    __sent: { event: string; payload: unknown }[];
    __sessionAbortCount: number;
    __sessionFetchHadSignal: boolean;
    __solFriendCalls: Emission[];
    __startLoginB: () => void;
    __startLogout: () => void;
    __switchToB: () => void;
    __updateAccount: typeof import('../../public/clientAccountIdentity.js').updateAccountFromResponse;
  }
}
