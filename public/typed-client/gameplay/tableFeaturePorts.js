// Generated from client-v2/src/gameplay; do not edit.
export function createTableFeaturePorts(state, hooks) {
    function refreshEconomySnapshot() {
        hooks.emit("get-economy-snapshot", {}, response => {
            if (!response?.success || !response.economy) {
                state.economySnapshotStatus = "stale";
                hooks.renderRightRail();
                return;
            }
            state.economySnapshotStatus = "fresh";
            state.economy = {
                ...state.economy,
                ...response.economy,
                casino: { ...state.economy.casino, ...(response.economy.casino || {}) },
                market: { ...state.economy.market, ...(response.economy.market || {}) },
            };
            hooks.renderRightRail();
        });
    }
    function openHoldings() {
        state.tab = "holdings";
        hooks.renderRightRail();
    }
    function openTradeForDebt() {
        const partner = state.players.find(player => player.id !== "p1" && !player.bankrupt && !player.spectating && player.online !== false);
        if (partner)
            hooks.openTradeModal(partner.id);
        else
            hooks.notice("TRADE", "No active trade partner is available.", "warning");
    }
    return {
        refreshEconomySnapshot, openHoldings, openTradeForDebt,
        getBankLoanOffer: () => state.players[0]?.bankLoanOffer,
        openFinancingForDebt: () => hooks.openFinancingModal("loan"),
    };
}
