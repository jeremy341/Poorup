// Generated from client-v2/src/gameplay; do not edit.
export function createTableSocketEffects(env) {
    const { state } = env;
    const botTimers = new WeakMap();
    const botLabel = () => env.document()?.querySelector('#hud-bot-status');
    function onBotStatus(status) {
        state.botStatus = status || null;
        const label = botLabel();
        if (!label || !status?.nickname)
            return;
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
    function clearBotStatus() {
        state.botStatus = null;
        const label = botLabel();
        if (!label)
            return;
        clearTimeout(botTimers.get(label));
        botTimers.delete(label);
        label.classList.add('is-hidden');
        label.classList.remove('is-thinking');
        label.textContent = '';
    }
    function findChatSender(nickname, senderId) {
        const byServerId = senderId != null ? state.players.find(player => player.serverId === senderId) : null;
        return byServerId || state.players.find(player => player.name === String(nickname).toUpperCase());
    }
    function onChatMessage({ nickname, text, senderId }) {
        // Match old snapshots by label only when the server id cannot resolve.
        // The server id wins even if two seats share a nickname.
        const host = env.host();
        const sender = findChatSender(nickname, senderId);
        host.say(text, sender || { name: nickname, textColor: '#a79d7d' });
        host.renderChat();
    }
    function routeActivityNotice(text) {
        const host = env.host();
        host.addActivityNotice(text);
    }
    function onSystemMessage({ text }) {
        if (text)
            routeActivityNotice(text);
        env.host().renderAll();
    }
    function purchaseView(base, tileIndex, serverTile, offer) {
        return {
            ...base,
            i: tileIndex,
            name: serverTile?.name || offer?.name || base.name,
            price: serverTile?.price ?? offer?.price ?? base.price,
            canAfford: offer?.canAfford,
            canSeekSponsorship: offer?.canSeekSponsorship !== false,
        };
    }
    function onPurchaseOffer(offer) {
        const tileIndex = Number(offer?.tileIndex);
        const tiles = env.tiles();
        const base = tiles[tileIndex % env.tileCount()] || tiles[0];
        if (!base)
            return;
        const serverTile = env.serverTileFor(offer?.tileIndex);
        state.pendingBuyTile = tileIndex;
        const surface = purchaseView(base, tileIndex, serverTile, offer);
        void env.afterPieceMovement(() => {
            if (state.pendingBuyTile !== tileIndex)
                return;
            env.host().openChoiceModal(surface);
        });
    }
    function onCardReveal(reveal) {
        const tile = env.tiles()[Number(reveal?.tileIndex) % env.tileCount()];
        if (!tile || !reveal)
            return;
        if (tile.kind !== 'chance' && tile.kind !== 'chest')
            return;
        const event = { text: reveal.text || 'Card resolved.', action: reveal.action, cash: Number(reveal.cash) || 0 };
        const roomCode = state.roomCode;
        void env.afterPieceMovement(() => {
            if (state.roomCode !== roomCode)
                return;
            env.host().openCardReveal(tile, event);
        });
    }
    return { onBotStatus, clearBotStatus, onChatMessage, onSystemMessage, onPurchaseOffer, onCardReveal };
}
