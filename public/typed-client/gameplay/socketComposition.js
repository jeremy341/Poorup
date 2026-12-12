// Generated from client-v2/src/gameplay; do not edit.
// Current wire fields and the older receipt aliases are equivalent at the
// view boundary. Keep all other offer metadata on the original payload.
function tradeCash(trade) {
    const giveCash = Number(trade.giveCash) || 0;
    const wantCash = Number(trade.wantCash ?? trade.requestCash) || 0;
    return { giveCash, wantCash, requestCash: Number(trade.requestCash ?? wantCash) || 0 };
}
export function normalizeTradeOffer(trade) {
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
const providerReason = {
    healthy: null, unconfigured: 'missing-credentials',
    'quota-exhausted': 'credits-exhausted', cooldown: 'provider-cooldown',
};
function providerState(value) {
    return value === 'healthy' || value === 'quota-exhausted' || value === 'cooldown' ? value : 'unconfigured';
}
export function projectBotProviderStatus(packet) {
    const state = providerState(packet?.state);
    const revision = Number(packet?.revision);
    return { state, revision: Number.isFinite(revision) ? Math.max(0, Math.floor(revision)) : 0, reason: providerReason[state] };
}
function usesAiBots({ players, settings }) {
    if (players.some(player => player.bot && player.botBrain === "ai"))
        return true;
    return Number(settings?.bots) > 0 && settings?.botBrain === "ai";
}
function updateProviderBanner(document, state, next) {
    const banner = document?.querySelector("#bot-provider-banner");
    if (!banner)
        return;
    const show = next.state === "quota-exhausted" && usesAiBots(state);
    banner.hidden = !show;
    banner.setAttribute("aria-hidden", String(!show));
    if (show)
        banner.textContent = "AI CREDITS EXHAUSTED · BOT IS NOW USING NO-AI MODE";
}
function newQuotaNotice(previous, next) {
    if (next.state !== "quota-exhausted")
        return false;
    return !previous || previous.state !== next.state || previous.revision !== next.revision;
}
export function createGameplaySocketBinder(state, hooks) {
    const now = hooks.now ?? (() => Date.now());
    function onConnect() {
        hooks.host().setConnectionStatus("online", true);
        hooks.onConnectedAccount();
        hooks.host().emitServer("restore-session", {}, response => hooks.host().handleRestoreSessionResponse(response, false));
    }
    function onBotProviderUpdate(packet) {
        const next = projectBotProviderStatus(packet);
        const previous = state.botProviderStatus;
        if (previous && next.revision < Number(previous.revision || 0))
            return;
        state.botProviderStatus = next;
        hooks.publishBotProviderStatus(next);
        const document = hooks.document();
        updateProviderBanner(document, state, next);
        if (newQuotaNotice(previous, next)) {
            // This is informational; do not make an assertive error or a chat line.
            const announcer = document?.querySelector("#status-announcer");
            if (announcer)
                announcer.textContent = "AI credits are exhausted. Bots are now using No-AI mode.";
        }
        hooks.host().renderAll();
    }
    function onTradeOffer({ trade }) {
        if (!trade)
            return;
        const normalized = { ...normalizeTradeOffer(trade), receivedAt: now() };
        state.offers = [normalized, ...(state.offers || []).filter(offer => offer?.id !== normalized.id)];
        hooks.host().renderAll();
        if (!hooks.isTradeOfferDismissed(state.roomCode, normalized.id))
            hooks.host().openOfferModal(normalized);
    }
    function onContractOffer({ contract }) {
        state.playerContractOffer = contract || null;
        hooks.markContractOfferAnnounced(contract);
        hooks.announceSocialNotification({ title: "CONTRACT OFFER", body: "A player contract is waiting in Finance." });
        hooks.renderRightRail();
        if (contract?.id)
            hooks.host().openDealDetails("contract", contract.id);
    }
    function onContractUpdate({ contract }) {
        state.playerContractOffer = null;
        if (contract) {
            state.playerContracts = {
                ...(state.playerContracts || {}),
                active: [...(state.playerContracts?.active || []).filter(entry => entry.id !== contract.id), contract],
            };
        }
        hooks.renderRightRail();
    }
    return function bindGameplaySocket(socket) {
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
                if (!state.suppressRoomUpdates)
                    hooks.host().notice("TABLE SYNC", "A table update could not be read. Wait for the next update, or reload this tab to reconnect.", "warning");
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
