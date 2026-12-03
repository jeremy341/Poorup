import { hasClientRenderer } from "../public/clientRenderer.js";
import { configureRoomJoinView, updateRoomJoinView } from "../public/clientRoomJoinView.js";
import { state } from "./clientState.js";
import { saveGuestAlias } from "./clientSanitize.js";
import { applyProfileToHomeUI, renderGuestAliasField } from "./clientProfileRender.js";
import { bindHomeEntry as bindTypedHomeEntry } from "../client-v2/src/desktop/homeEntry.js";

type HomeEntryBinding = Pick<Parameters<typeof bindTypedHomeEntry>[0], "enterParlor">;

export function bindHomeEntry({ enterParlor }: HomeEntryBinding): void {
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
