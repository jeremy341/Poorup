// The left rail shares one typed projection; this adapter supplies existing art and DOM hosts.
// Generated from client-ts/clientPlayerRail.ts. Do not edit directly.
import { $, esc, setHtml } from "./clientDom.js";
import { state } from "./clientState.js";
import { spriteHTML, avatarHTML, avatarFaceView } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { PLAYER_RAIL_MARKS } from "./playerRailMarks.js";
import { createPlayerRailRenderer } from "./typed-client/gameplay/playerRail.js";
let render;
export function configurePlayerRail({ currentServerTime }) {
    render = createPlayerRailRenderer(state, {
        currentServerTime,
        getList: () => $("#player-list"),
        hasRenderer: () => hasClientRenderer("players"),
        renderModel: (list, model) => renderClientSlot("players", list, model),
        setHtml,
        escape: esc,
        spriteHtml: spriteHTML,
        avatarHtml: avatarHTML,
        avatarView: avatarFaceView,
        marks: PLAYER_RAIL_MARKS,
    });
}
export function renderPlayers() {
    return render();
}
