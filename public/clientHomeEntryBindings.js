// Generated from client-entry/clientHomeEntryBindings.ts. Run npm run build:typed-clients.
import { hasClientRenderer } from "./clientRenderer.js";
import { configureRoomJoinView, updateRoomJoinView } from "./clientRoomJoinView.js";
import { state } from "./clientState.js";
import { saveGuestAlias } from "./clientSanitize.js";
import { applyProfileToHomeUI, renderGuestAliasField } from "./clientProfileRender.js";
import { bindHomeEntry as bindTypedHomeEntry } from "./typed-client/desktop/homeEntry.js";
export function bindHomeEntry({ enterParlor }) {
    bindTypedHomeEntry({
        document,
        getAccount: () => state.account?.account,
        setAlias: alias => { state.alias = alias; },
        saveGuestAlias,
        renderGuestAliasField,
        applyProfileToHomeUI,
        isJoinRendered: () => hasClientRenderer("roomJoin"),
        updateJoinView: updateRoomJoinView,
        configureJoinView: configureRoomJoinView,
        enterParlor,
    });
}
