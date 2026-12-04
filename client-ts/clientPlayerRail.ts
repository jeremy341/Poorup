// The left rail shares one typed projection; this adapter supplies existing art and DOM hosts.
import { $, esc, setHtml } from "./clientDom.js";
import { state } from "./clientState.js";
import { spriteHTML, avatarHTML, avatarFaceView } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { PLAYER_RAIL_MARKS } from "./playerRailMarks.js";
import { createPlayerRailRenderer } from "./typed-client/gameplay/playerRail.js";
import type { PixelFace } from "../client-v2/src/desktop/lobbySetup.js";
import type { createPlayerRailRenderer as createCheckedRail } from "../client-v2/src/gameplay/playerRail.js";

type RailFactory = typeof createCheckedRail<PixelFace>;
type RailState = Parameters<RailFactory>[0];
type RailHooks = Parameters<RailFactory>[1];
// The projection only needs the seat's label/status fields itself, but
// passes the original seat carrying its optional pixel art to both hooks.
type AvatarSeat = Parameters<RailHooks["avatarView"]>[0] & NonNullable<Parameters<typeof avatarFaceView>[0]>;
type PaintAvatar<Output> = (seat: AvatarSeat, size: number, index: number) => Output;
let render: ReturnType<RailFactory>;

export function configurePlayerRail({ currentServerTime }: Pick<RailHooks, "currentServerTime">) {
  render = (createPlayerRailRenderer as RailFactory)(state as unknown as RailState, {
    currentServerTime,
    getList: () => $("#player-list") as HTMLElement | null,
    hasRenderer: () => hasClientRenderer("players"),
    renderModel: (list, model) => renderClientSlot("players", list, model),
    setHtml,
    escape: esc,
    spriteHtml: spriteHTML,
    avatarHtml: avatarHTML as PaintAvatar<string>,
    avatarView: avatarFaceView as PaintAvatar<PixelFace>,
    marks: PLAYER_RAIL_MARKS,
  } satisfies RailHooks);
}

export function renderPlayers() {
  return render();
}
