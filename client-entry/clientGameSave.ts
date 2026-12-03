// Keep the shared browser entry and existing startup hooks. The checked
// controller owns the local marker format and server restore acknowledgements.
import { state } from "./clientState.js";
import { applyProfileToHomeUI } from "./clientProfileRender.js";
import { parlorNotice } from "../public/clientSocialSurfaces.js";
import { createTableSession } from "../client-v2/src/gameplay/tableSession.js";

type SessionPorts = Parameters<typeof createTableSession>[1];
type SaveHost = ReturnType<SessionPorts["host"]>;

function noop() {}
let host: SaveHost = { emitServer: noop, setConnectionStatus: noop, showView: noop, renderAll: noop };

export function configureGameSave(hooks?: Partial<SaveHost> | null): void {
  host = { ...host, ...hooks };
}

export const { saveGame, loadSavedGame, clearSave, handleRestoreSessionResponse, resumeGame, refreshRoomSession } = createTableSession(state, {
  host: () => host,
  storage: () => localStorage,
  notice: parlorNotice,
  renderHomeProfile: applyProfileToHomeUI,
});
