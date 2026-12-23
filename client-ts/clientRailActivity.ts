// Activity tab view model: the legacy HTML rail and the React rail both print
// this projection of the server economy snapshot.
import { MARKET_LABELS } from "./clientMarketCatalog.js";
import { formatMoney } from "./clientMoney.js";

import type { ActivityContent, ActivityModel, MarketIndexRow } from "../client-v2/src/railContracts";
import type { CasinoResult } from "./clientCasinoTypes.js";
import type { ActivityMode, MarketInstrument, RailMarket, RailPositions, RailState } from "./clientRailTypes.js";

export function normalizeActivityMode(value?: string): ActivityMode {
  return value === "predictions" || value === "casino" ? value : "indexes";
}

function casinoResultCopy(last?: CasinoResult | null) {
  if (!last) return "NO SPIN YET · THE HOUSE EDGE IS VISIBLE";
  const color = String(last.resultColor || "").toUpperCase();
  const pocket = Number(last.pocket || 0);
  const net = Number(last.net || 0);
  const sign = Number(last.net) >= 0 ? "+" : "";
  return "LAST SPIN · " + color + " " + pocket + " · " + sign + formatMoney(net);
}

function casinoContent(state: RailState): ActivityContent {
  const casino = state.economy?.casino || {};
  if (!casino.enabled) return { kind: "casino-off" };
  return { kind: "casino", result: casinoResultCopy(casino.lastResult) };
}

function marketRow(id: MarketInstrument, market: RailMarket, positions: RailPositions): MarketIndexRow {
  const position = positions[id] || {};
  const pnl = Number(position.realizedPnl || 0);
  const sign = pnl >= 0 ? "+" : "";
  return {
    id,
    label: MARKET_LABELS[id],
    holding: `${Number(position.quantity || 0)} UNITS · ${sign}${formatMoney(pnl)} REALIZED`,
    quote: formatMoney(Number(market.quotes?.[id] || 100)),
  };
}

function shortQuantity(market: RailMarket) {
  return Object.values(market.shorts?.positions || {})
    .reduce((sum, position) => sum + Math.max(0, Math.floor(Number(position?.quantity) || 0)), 0);
}

function marketPositions(state: RailState, market: RailMarket): RailPositions {
  return market.positions || state.players[0]?.marketPositions || {};
}

function complexityFields(market: RailMarket) {
  const complexity = String(market.complexity || "basic").toUpperCase();
  return {
    complexity,
    expansion: complexity === "BASIC"
      ? "No leverage, shorting, or derivatives."
      : `COMPLEXITY ${complexity} · obligations are fully disclosed and collateralized.`,
  };
}

function obligationFields(market: RailMarket) {
  return {
    marginBalance: formatMoney(market.margin?.balance),
    marginMaintenance: formatMoney(market.margin?.maintenance),
    reservedCash: formatMoney(market.shorts?.reservedCash),
    shortQuantity: shortQuantity(market),
    openOptions: (market.options || []).filter(option => option.status === "open").length,
  };
}

function marketContent(state: RailState): ActivityContent {
  const market = state.economy?.market || {};
  if (!market.enabled) return { kind: "market-off" };
  const positions = marketPositions(state, market);
  return {
    kind: "market",
    round: Number(market.round || 0),
    ...complexityFields(market),
    ...obligationFields(market),
    rows: (Object.keys(MARKET_LABELS) as MarketInstrument[]).map(id => marketRow(id, market, positions)),
  };
}

function predictionsContent(state: RailState): ActivityContent {
  const predictions = Array.isArray(state.economy?.predictions) ? state.economy.predictions : [];
  if (!predictions.length) return { kind: "predictions-quiet" };
  return {
    kind: "predictions",
    rows: predictions.slice(0, 20).map(prediction => ({
      title: String(prediction.title || prediction.market || "PREDICTION"),
      detail: `${String(prediction.status || "OPEN").toUpperCase()} · LOCK R${Number(prediction.lockRound || 0)}`,
      stake: `$${Number(prediction.stake || 0).toLocaleString()}`,
    })),
  };
}

const CONTENT: Readonly<Record<ActivityMode, (state: RailState) => ActivityContent>> = {
  indexes: marketContent,
  predictions: predictionsContent,
  casino: casinoContent,
};

function snapshotStatus(value: RailState["economySnapshotStatus"]) {
  return value === "stale" || value === "fresh" ? value : null;
}

export function activityProjection(state: RailState, mode: ActivityMode): ActivityModel {
  return { kind: "activity", mode, status: snapshotStatus(state.economySnapshotStatus), content: CONTENT[mode](state) };
}
