// Generated from client-v2/src/gameplay; do not edit.
export function createTableRender(state, hooks) {
    let lastAuctionBid = { id: null, bid: 0 };
    function cueAuctionBid() {
        const auction = state.auction;
        if (!auction?.active) {
            lastAuctionBid = { id: null, bid: 0 };
            return;
        }
        if (lastAuctionBid.id === auction.id && auction.bid > lastAuctionBid.bid)
            hooks.playSound('bid');
        lastAuctionBid = { id: auction.id, bid: auction.bid };
    }
    // The original order matters: a new roster exists before its presence sync,
    // and a settled board exists before controls, save and focus reconciliation.
    const steps = [
        ['Auction cue', cueAuctionBid],
        ['Top bar', hooks.renderTopNav],
        ['Players', hooks.renderPlayers],
        ['Room presence', hooks.syncRoomPresenceUi],
        ['Chat', hooks.renderChat],
        ['Event log', hooks.renderLogDrawer, hooks.isLogDrawerOpen],
        ['Board feed', hooks.renderBoardFeed],
        ['Board', hooks.renderBoardState],
        ['Player pieces', hooks.placePieces],
        ['Global event', hooks.renderGlobalEvent],
        ['HUD', hooks.renderHud],
        ['Purchase choice', hooks.renderInlineChoice],
        ['Right rail', hooks.renderRightRail],
        ['Wallet', hooks.renderWalletModalIfOpen],
        ['Flight desk', hooks.renderFlightDeskIfOpen],
        ['Market desk', hooks.renderMarketDeskIfOpen],
        ['Casino desk', hooks.renderCasinoDeskIfOpen],
        ['Panel menu', hooks.renderPanelMenu],
        ['Setup', hooks.renderSetup],
        ['Lobby', hooks.renderLobbyRail],
        ['Deed detail', hooks.renderDeedDetail, () => state.deedDetail != null],
        ['Save game', hooks.saveGame, () => state.phase === 'playing'],
        ['Surface accessibility', hooks.syncSurfaceA11y],
    ];
    return function renderAll() {
        for (const [label, render, available] of steps) {
            if (available && !available())
                continue;
            try {
                render();
            }
            catch (error) {
                hooks.reportError(label, error);
            }
        }
    };
}
