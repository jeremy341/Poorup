import type { createTableSocketEffects } from './socketEffects.js';

type Fields = Readonly<Record<string, unknown>>;
type TableEffects = ReturnType<typeof createTableSocketEffects>;
type Contract = Fields & { readonly id?: string };

interface TradeWire extends Fields {
  readonly id?: string;
  readonly from?: string;
  readonly to?: string;
  readonly fromPlayerId?: string;
  readonly toPlayerId?: string;
  readonly giveDeeds?: readonly number[];
  readonly wantDeeds?: readonly number[];
  readonly givePropertyIndexes?: readonly number[];
  readonly requestPropertyIndexes?: readonly number[];
  readonly giveCash?: unknown;
  readonly wantCash?: unknown;
  readonly requestCash?: unknown;
}

// Current wire fields and the older receipt aliases are equivalent at the
// view boundary. Keep all other offer metadata on the original payload.
function tradeCash(trade: TradeWire) {
  const giveCash = Number(trade.giveCash) || 0;
  const wantCash = Number(trade.wantCash ?? trade.requestCash) || 0;
  return { giveCash, wantCash, requestCash: Number(trade.requestCash ?? wantCash) || 0 };
}

export function normalizeTradeOffer<Trade extends TradeWire>(trade: Trade) {
  const from = trade.from || trade.fromPlayerId;
  const to = trade.to || trade.toPlayerId;
  const giveDeeds = trade.giveDeeds || trade.givePropertyIndexes || [];
  const wantDeeds = trade.wantDeeds || trade.requestPropertyIndexes || [];
  return {
    ...trade, from, to, fromPlayerId: from, toPlayerId: to,
    giveDeeds, wantDeeds, ...tradeCash(trade),
    givePropertyIndexes: trade.givePropertyIndexes || giveDeeds,
    requestPropertyIndexes: trade.requestPropertyIndexes || wantDeeds,
  };
}

type IncomingTrade = ReturnType<typeof normalizeTradeOffer> & { readonly receivedAt: number };
type ProviderState = 'healthy' | 'unconfigured' | 'quota-exhausted' | 'cooldown';
type ProviderReason = 'credits-exhausted' | 'missing-credentials' | 'provider-cooldown' | null;
interface BotProviderStatus {
  readonly state: ProviderState;
  readonly revision: number;
  readonly reason: ProviderReason;
}

const providerReason: Readonly<Record<ProviderState, ProviderReason>> = {
  healthy: null, unconfigured: 'missing-credentials',
  'quota-exhausted': 'credits-exhausted', cooldown: 'provider-cooldown',
};

function providerState(value: unknown): ProviderState {
  return value === 'healthy' || value === 'quota-exhausted' || value === 'cooldown' ? value : 'unconfigured';
}

export function projectBotProviderStatus(packet?: { readonly state?: unknown; readonly revision?: unknown } | null): BotProviderStatus {
  const state = providerState(packet?.state);
  const revision = Number(packet?.revision);
  return { state, revision: Number.isFinite(revision) ? Math.max(0, Math.floor(revision)) : 0, reason: providerReason[state] };
}

interface GameplaySocketState {
  readonly clientId?: string | null;
  readonly roomCode?: string | null;
  readonly suppressRoomUpdates?: boolean;
  readonly players: readonly { readonly bot?: boolean; readonly botBrain?: string }[];
  readonly settings?: { readonly bots?: number; readonly botBrain?: string } | null;
  offers: readonly ({ readonly id?: string } | null)[];
  playerContractOffer: Contract | null;
  playerContracts?: (Fields & { readonly active?: readonly Contract[] }) | null;
  botProviderStatus: BotProviderStatus | null;
}

function usesAiBots({ players, settings }: GameplaySocketState) {
  if (players.some(player => player.bot && player.botBrain === "ai")) return true;
  return Number(settings?.bots) > 0 && settings?.botBrain === "ai";
}

function updateProviderBanner(document: Document | null | undefined, state: GameplaySocketState, next: BotProviderStatus) {
  const banner = document?.querySelector<HTMLElement>("#bot-provider-banner");
  if (!banner) return;
  const show = next.state === "quota-exhausted" && usesAiBots(state);
  banner.hidden = !show;
  banner.setAttribute("aria-hidden", String(!show));
  if (show) banner.textContent = "AI CREDITS EXHAUSTED · BOT IS NOW USING NO-AI MODE";
}

function newQuotaNotice(previous: BotProviderStatus | null, next: BotProviderStatus) {
  if (next.state !== "quota-exhausted") return false;
  return !previous || previous.state !== next.state || previous.revision !== next.revision;
}

interface IncomingPackets<Snapshot> {
  connect: [];
  connect_error: [error?: unknown];
  'update-state': [snapshot: Snapshot];
  'rooms-updated': [snapshot: unknown];
  'maintenance-state': [snapshot: unknown];
  'social-update': [social: unknown];
  'social-notification': [notification: unknown];
  'mythical-achievement': [notification: unknown];
  'achievement-unlocked': [notification: unknown];
  'bot-status': Parameters<TableEffects['onBotStatus']>;
  'bot-provider-status': Parameters<typeof projectBotProviderStatus>;
  'account-sync': [snapshot?: unknown];
  'account-lifecycle': [event: unknown];
  'player-contract-offer': [payload: { readonly contract?: Contract | null }];
  'player-contract-update': [payload: { readonly contract?: Contract | null }];
  'sponsorship-update': [payload?: { readonly sponsorship?: unknown }];
  'system-message': Parameters<TableEffects['onSystemMessage']>;
  'chat-message': Parameters<TableEffects['onChatMessage']>;
  'purchase-offer': Parameters<TableEffects['onPurchaseOffer']>;
  'card-reveal': Parameters<TableEffects['onCardReveal']>;
  'trade-offer': [payload: { readonly trade?: TradeWire | null }];
  disconnect: [reason?: unknown];
}

interface TableSocket<Snapshot> {
  on<Event extends keyof IncomingPackets<Snapshot>>(event: Event, receive: (...args: IncomingPackets<Snapshot>[Event]) => void): unknown;
}

interface RoomConsumers<Snapshot,Core> {
  viewerClientId(): string | null | undefined;
  apply(snapshot: Snapshot, core?: Core): void;
  reconcile(snapshot: Snapshot): void;
  warn(fault: unknown): void;
}

interface TableSocketHost<Snapshot,SyncHost> {
  serverSyncHost: SyncHost;
  setConnectionStatus(status: 'online' | 'offline' | 'reconnecting', announce: true): void;
  emitServer(event: 'restore-session', payload: Readonly<Record<string, never>>, callback: (response: unknown) => void): void;
  handleRestoreSessionResponse(response: unknown, fromManualResume: false): void;
  reconcileParlorEntrySnapshot(snapshot: Snapshot): void;
  renderDealDetailsIfOpen(): void;
  notice(title: string, text: string, severity: 'warning'): void;
  applyMaintenanceState(snapshot: unknown): void;
  renderAll(): void;
  openOfferModal(trade: IncomingTrade): void;
  openDealDetails(kind: 'contract', id: string): void;
}

interface GameplaySocketHooks<Snapshot, Core, SyncHost> {
  host(): TableSocketHost<Snapshot, SyncHost>;
  effects: TableEffects;
  applyServerState(snapshot: Snapshot, host: SyncHost, core?: Core): void;
  bindBoard(socket: TableSocket<Snapshot>, consumers: RoomConsumers<Snapshot, Core>): void;
  applyRoomsUpdated(snapshot: unknown): void;
  onConnectedAccount(): void;
  onSocialUpdate(social: unknown): void;
  onSocialNotification(notification: unknown): void;
  onMythicalAchievement(notification: unknown): void;
  onAchievementUnlocked(notification: unknown): void;
  onAccountSync(snapshot?: unknown): void;
  onAccountLifecycle(event: unknown): void;
  onSponsorshipUpdate(sponsorship: unknown): void;
  isTradeOfferDismissed(roomCode: string | null | undefined, tradeId: string | undefined): boolean;
  markContractOfferAnnounced(offer: Contract | null | undefined): void;
  announceSocialNotification(notification: { readonly title: string; readonly body: string }): void;
  renderRightRail(): void;
  document(): Document | undefined;
  publishBotProviderStatus(status: BotProviderStatus): void;
  now?: () => number;
}

export function createGameplaySocketBinder<Snapshot, Core, SyncHost>(state: GameplaySocketState, hooks: GameplaySocketHooks<Snapshot, Core, SyncHost>) {
  const now = hooks.now ?? (() => Date.now());

  function onConnect(): void {
    hooks.host().setConnectionStatus("online", true);
    hooks.onConnectedAccount();
    hooks.host().emitServer("restore-session", {}, response => hooks.host().handleRestoreSessionResponse(response, false));
  }

  function onBotProviderUpdate(packet?: { readonly state?: unknown; readonly revision?: unknown } | null): void {
    const next = projectBotProviderStatus(packet);
    const previous = state.botProviderStatus;
    if (previous && next.revision < Number(previous.revision || 0)) return;
    state.botProviderStatus = next;
    hooks.publishBotProviderStatus(next);
    const document = hooks.document();
    updateProviderBanner(document, state, next);
    if (newQuotaNotice(previous, next)) {
      // This is informational; do not make an assertive error or a chat line.
      const announcer = document?.querySelector("#status-announcer");
      if (announcer) announcer.textContent = "AI credits are exhausted. Bots are now using No-AI mode.";
    }
    hooks.host().renderAll();
  }

  function onTradeOffer({ trade }: IncomingPackets<Snapshot>['trade-offer'][0]): void {
    if (!trade) return;
    const normalized = { ...normalizeTradeOffer(trade), receivedAt: now() };
    state.offers = [normalized, ...(state.offers || []).filter(offer => offer?.id !== normalized.id)];
    hooks.host().renderAll();
    if (!hooks.isTradeOfferDismissed(state.roomCode, normalized.id)) hooks.host().openOfferModal(normalized);
  }

  function onContractOffer({ contract }: IncomingPackets<Snapshot>['player-contract-offer'][0]): void {
    state.playerContractOffer = contract || null;
    hooks.markContractOfferAnnounced(contract);
    hooks.announceSocialNotification({ title: "CONTRACT OFFER", body: "A player contract is waiting in Finance." });
    hooks.renderRightRail();
    if (contract?.id) hooks.host().openDealDetails("contract", contract.id);
  }

  function onContractUpdate({ contract }: IncomingPackets<Snapshot>['player-contract-update'][0]): void {
    state.playerContractOffer = null;
    if (contract) {
      state.playerContracts = {
        ...(state.playerContracts || {}),
        active: [...(state.playerContracts?.active || []).filter(entry => entry.id !== contract.id), contract],
      };
    }
    hooks.renderRightRail();
  }

  return function bindGameplaySocket(socket: TableSocket<Snapshot>): void {
    const { onBotStatus, clearBotStatus, onChatMessage, onSystemMessage, onPurchaseOffer, onCardReveal } = hooks.effects;
    socket.on("connect", onConnect);
    socket.on("connect_error", () => hooks.host().setConnectionStatus("offline", true));
    hooks.bindBoard(socket, {
      viewerClientId: () => state.clientId,
      apply(snapshot, core) {
        hooks.applyServerState(snapshot, hooks.host().serverSyncHost, core);
        hooks.host().renderDealDetailsIfOpen();
      },
      reconcile: snapshot => hooks.host().reconcileParlorEntrySnapshot(snapshot),
      // The next good packet can recover. Do not clear the save, force a
      // reload, or send an extra command from a rejected projection.
      warn() {
        if (!state.suppressRoomUpdates) hooks.host().notice("TABLE SYNC", "A table update could not be read. Wait for the next update, or reload this tab to reconnect.", "warning");
      },
    });
    socket.on("rooms-updated", hooks.applyRoomsUpdated);
    socket.on("maintenance-state", snapshot => hooks.host().applyMaintenanceState(snapshot));
    socket.on("social-update", hooks.onSocialUpdate);
    socket.on("social-notification", hooks.onSocialNotification);
    socket.on("mythical-achievement", hooks.onMythicalAchievement);
    socket.on("achievement-unlocked", hooks.onAchievementUnlocked);
    socket.on("bot-status", onBotStatus);
    socket.on("bot-provider-status", onBotProviderUpdate);
    socket.on("account-sync", hooks.onAccountSync);
    socket.on("account-lifecycle", hooks.onAccountLifecycle);
    socket.on("player-contract-offer", onContractOffer);
    socket.on("player-contract-update", onContractUpdate);
    socket.on("sponsorship-update", ({ sponsorship } = {}) => hooks.onSponsorshipUpdate(sponsorship));
    socket.on("system-message", onSystemMessage);
    socket.on("chat-message", onChatMessage);
    socket.on("purchase-offer", onPurchaseOffer);
    socket.on("card-reveal", onCardReveal);
    socket.on("trade-offer", onTradeOffer);
    // Keep disconnect last, as in the original entry registration.
    socket.on("disconnect", () => {
      clearBotStatus();
      hooks.host().setConnectionStatus("reconnecting", true);
    });
  };
}
