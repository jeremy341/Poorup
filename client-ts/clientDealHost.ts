// Shared by the trade and financing screens: the game hooks they call into (configureTradeUi) and
// two small lookups both of them need.
import { state as roomState } from "./clientState.js";
import { TILES } from "./clientBoardData.js";

import type { ClientEmit } from "./economyUiTypes.js";
import type { FinanceNumber, FinanceSnapshot, FinanceTile } from "./clientFinanceTypes.js";

interface ChatSpeaker { readonly name: string; readonly textColor?: string }
export interface DealAck {
  readonly success?: boolean;
  readonly error?: string;
  readonly contract?: { readonly remaining?: FinanceNumber };
}

interface DealHooks {
  readonly emitServer: ClientEmit<string, object, DealAck>;
  readonly say: (text: string, who?: ChatSpeaker) => void;
  readonly record: (text: string) => void;
  readonly recordActivity: (text: string) => void;
  readonly captureActionStatusNode: (control?: EventTarget | null) => HTMLElement | null;
  readonly announceActionStatus: (text: string, target?: HTMLElement | null) => void;
  readonly renderChat: () => void;
  readonly createRequestId: (kind: string) => string | undefined;
  readonly renderRightRail: () => void;
}

// Keep the shared live snapshot. No finance endpoint or copy of authoritative state.
const state = roomState as unknown as FinanceSnapshot;
export let host: DealHooks = { emitServer: noop, say: noop, record: noop, recordActivity: noop, captureActionStatusNode: () => null, announceActionStatus: noop, renderChat: noop, createRequestId: () => undefined, renderRightRail: noop };

function noop() {}

export function configureTradeUi(hooks: Partial<DealHooks>) {
  host = { ...host, ...hooks };
}

// The seat id of the local player in the server snapshot.
export function financingMyServerId() {
  return state.players[0]?.serverId || null;
}

export function tradeBuildingLevel(tileIndex: number | string) {
  const serverTile = state.serverTiles.find(entry => Number(entry.index) === Number(tileIndex));
  const serverLevel = Number(serverTile?.houseCount);
  return Number.isInteger(serverLevel) && serverLevel >= 0 ? serverLevel : (Number(state.houses[tileIndex]) || 0);
}

export function tradeBuildingBlockReason(tile: { readonly i: number | string; readonly group?: string }) {
  if (!tile.group) return "";
  const hasBuildings = TILES.some((candidate: FinanceTile) => candidate.group === tile.group && tradeBuildingLevel(candidate.i) > 0);
  return hasBuildings ? "Sell all buildings in this color set before trading a deed." : "";
}
