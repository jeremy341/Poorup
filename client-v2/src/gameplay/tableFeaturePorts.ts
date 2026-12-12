// Subsystems continue to render and send commands through their own clients.
// This checked bootstrap seam supplies the table-specific feature intents.
type Fields = Readonly<Record<string, unknown>>;
interface EconomySnapshot extends Fields {
  readonly casino?: Fields | null;
  readonly market?: Fields | null;
}
type EconomyReply = { readonly success?: boolean; readonly economy?: EconomySnapshot | null } | null | undefined;
interface FeatureSeat<Offer> {
  readonly id: string;
  readonly bankLoanOffer?: Offer;
  readonly bankrupt?: boolean;
  readonly spectating?: boolean;
  readonly online?: boolean;
}
interface FeatureState<Offer> {
  readonly players: readonly FeatureSeat<Offer>[];
  economy: EconomySnapshot;
  economySnapshotStatus: string;
  tab: string;
}
interface FeatureHooks {
  emit(event: "get-economy-snapshot", payload: Readonly<Record<string, never>>, ack: (reply: EconomyReply) => void): void;
  renderRightRail(): void;
  openTradeModal(playerId: string): void;
  openFinancingModal(kind: "loan"): void;
  notice(title: "TRADE", message: string, severity: "warning"): void;
}

export function createTableFeaturePorts<Offer>(state: FeatureState<Offer>, hooks: FeatureHooks) {
  function refreshEconomySnapshot(): void {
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

  function openHoldings(): void {
    state.tab = "holdings";
    hooks.renderRightRail();
  }

  function openTradeForDebt(): void {
    const partner = state.players.find(player => player.id !== "p1" && !player.bankrupt && !player.spectating && player.online !== false);
    if (partner) hooks.openTradeModal(partner.id);
    else hooks.notice("TRADE", "No active trade partner is available.", "warning");
  }

  return {
    refreshEconomySnapshot, openHoldings, openTradeForDebt,
    getBankLoanOffer: (): Offer | undefined => state.players[0]?.bankLoanOffer,
    openFinancingForDebt: () => hooks.openFinancingModal("loan"),
  };
}
