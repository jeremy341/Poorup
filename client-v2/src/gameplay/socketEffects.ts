// Table-only broadcast effects. Socket composition binds these callbacks;
// they do not open a connection, acknowledge commands, or change account state.
type Fields = Readonly<Record<string, unknown>>;
interface Sender {
  readonly name: string;
  readonly textColor: string;
  readonly serverId?: string;
}
interface Tile {
  readonly i: number;
  readonly kind: string;
  readonly name: string;
  readonly price?: number | null;
}
interface BoardOffer {
  readonly tileIndex?: number;
  readonly name?: string;
  readonly price?: number | null;
  readonly canAfford?: boolean;
  readonly canSeekSponsorship?: boolean;
}
interface PurchaseView extends Tile {
  readonly canAfford?: boolean;
  readonly canSeekSponsorship: boolean;
}
interface CardReveal {
  readonly tileIndex?: number;
  readonly text?: string;
  readonly action?: string;
  readonly cash?: number;
}
interface CardResult {
  readonly text: string;
  readonly action?: string;
  readonly cash: number;
}
interface BotStatus extends Fields {
  readonly nickname?: string;
  readonly state?: string;
  readonly brain?: string;
  readonly fallback?: boolean;
  readonly effectiveBrain?: string;
  readonly actionId?: string;
}
interface TableSocketState {
  readonly roomCode: string;
  readonly players: readonly Sender[];
  pendingBuyTile: number | null;
  botStatus: BotStatus | null;
}
interface TableEffectsHost {
  say(text: string, sender: Sender): void;
  renderChat(): void;
  renderAll(): void;
  addActivityNotice(text: string): void;
  openChoiceModal(offer: PurchaseView): void;
  openCardReveal(tile: Tile, event: CardResult): void;
}
interface EffectsEnvironment {
  readonly state: TableSocketState;
  document(): Document | undefined;
  host(): TableEffectsHost;
  tiles(): readonly Tile[];
  tileCount(): number;
  serverTileFor(index: number | undefined): { readonly name?: string; readonly price?: number | null } | undefined;
  afterPieceMovement(callback: () => void): Promise<void>;
}

export function createTableSocketEffects(env: EffectsEnvironment) {
  const { state } = env;
  const botTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
  const botLabel = () => env.document()?.querySelector<HTMLElement>('#hud-bot-status');

  function onBotStatus(status?: BotStatus | null): void {
    state.botStatus = status || null;
    const label = botLabel();
    if (!label || !status?.nickname) return;
    clearTimeout(botTimers.get(label));
    botTimers.delete(label);
    label.classList.remove('is-hidden', 'is-thinking');
    if (status.state === 'thinking') {
      label.classList.add('is-thinking');
      label.textContent = `${status.nickname} · COMPUTER THINKING · ${String(status.brain || 'ai').toUpperCase()}`;
      return;
    }
    const brainLabel = status.fallback || status.effectiveBrain === 'no-ai' ? 'NO-AI FALLBACK' : 'AI ADVISOR';
    const actionLabel = status.actionId ? String(status.actionId).toUpperCase() : 'ACTION COMPLETE';
    label.textContent = `${status.nickname} · ${brainLabel} · ${actionLabel}`;
    botTimers.set(label, setTimeout(() => {
      botTimers.delete(label);
      label.classList.add('is-hidden');
    }, 3_200));
  }

  function clearBotStatus(): void {
    state.botStatus = null;
    const label = botLabel();
    if (!label) return;
    clearTimeout(botTimers.get(label));
    botTimers.delete(label);
    label.classList.add('is-hidden');
    label.classList.remove('is-thinking');
    label.textContent = '';
  }

  function findChatSender(nickname: string, senderId?: string | null): Sender | undefined {
    const byServerId = senderId != null ? state.players.find(player => player.serverId === senderId) : null;
    return byServerId || state.players.find(player => player.name === String(nickname).toUpperCase());
  }

  function onChatMessage({ nickname, text, senderId }: { nickname: string; text: string; senderId?: string | null }): void {
    // Match old snapshots by label only when the server id cannot resolve.
    // The server id wins even if two seats share a nickname.
    const host = env.host();
    const sender = findChatSender(nickname, senderId);
    host.say(text, sender || { name:nickname, textColor:'#a79d7d' });
    host.renderChat();
  }

  function routeActivityNotice(text: string): void {
    const host = env.host();
    host.addActivityNotice(text);
  }

  function onSystemMessage({ text }: { readonly text?: string }): void {
    if (text) routeActivityNotice(text);
    env.host().renderAll();
  }

  function purchaseView(base: Tile, tileIndex: number, serverTile: ReturnType<EffectsEnvironment['serverTileFor']>, offer?: BoardOffer | null): PurchaseView {
    return {
      ...base,
      i: tileIndex,
      name: serverTile?.name || offer?.name || base.name,
      price: serverTile?.price ?? offer?.price ?? base.price,
      canAfford: offer?.canAfford,
      canSeekSponsorship: offer?.canSeekSponsorship !== false,
    };
  }

  function onPurchaseOffer(offer?: BoardOffer | null): void {
    const tileIndex = Number(offer?.tileIndex);
    const tiles = env.tiles();
    const base = tiles[tileIndex % env.tileCount()] || tiles[0];
    if (!base) return;
    const serverTile = env.serverTileFor(offer?.tileIndex);
    state.pendingBuyTile = tileIndex;
    const surface = purchaseView(base, tileIndex, serverTile, offer);
    void env.afterPieceMovement(() => {
      if (state.pendingBuyTile !== tileIndex) return;
      env.host().openChoiceModal(surface);
    });
  }

  function onCardReveal(reveal?: CardReveal | null): void {
    const tile = env.tiles()[Number(reveal?.tileIndex) % env.tileCount()];
    if (!tile || !reveal) return;
    if (tile.kind !== 'chance' && tile.kind !== 'chest') return;
    const event: CardResult = { text:reveal.text || 'Card resolved.', action:reveal.action, cash:Number(reveal.cash) || 0 };
    const roomCode = state.roomCode;
    void env.afterPieceMovement(() => {
      if (state.roomCode !== roomCode) return;
      env.host().openCardReveal(tile, event);
    });
  }

  return { onBotStatus, clearBotStatus, onChatMessage, onSystemMessage, onPurchaseOffer, onCardReveal };
}
