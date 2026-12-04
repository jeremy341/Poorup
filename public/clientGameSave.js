// Generated from client-entry/clientGameSave.ts. Run npm run build:typed-clients.
// Keep the shared browser entry and existing startup hooks. The checked
// controller owns the local marker format and server restore acknowledgements.
import { state } from "./clientState.js";
import { applyProfileToHomeUI } from "./clientProfileRender.js";
import { parlorNotice } from "./clientSocialSurfaces.js";
import { createTableSession } from "./typed-client/gameplay/tableSession.js";
function noop() { }
let host = { emitServer: noop, setConnectionStatus: noop, showView: noop, renderAll: noop };
export function configureGameSave(hooks) {
    host = { ...host, ...hooks };
}
export const { saveGame, loadSavedGame, clearSave, handleRestoreSessionResponse, resumeGame, refreshRoomSession } = createTableSession(state, {
    host: () => host,
    storage: () => localStorage,
    notice: parlorNotice,
    renderHomeProfile: applyProfileToHomeUI,
});
