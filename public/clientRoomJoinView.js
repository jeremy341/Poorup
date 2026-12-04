import { $ } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { createRoomJoinSurface } from "./typed-client/desktop/homeEntry.js";

const join = createRoomJoinSurface({
  isRendered: () => hasClientRenderer("roomJoin"),
  render: model => renderClientSlot("roomJoin", $("#rooms-panel-join"), model),
});

export const {
  configure: configureRoomJoinView,
  paint: paintReactJoinPanel,
  update: updateRoomJoinView,
} = join;
