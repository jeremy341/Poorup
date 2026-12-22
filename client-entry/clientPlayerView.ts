// Browser composition for both checked Player Card renderers.
import { $, esc } from "./clientDom.js";
import { avatarFaceView, avatarHTML } from "../client-ts/clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "../client-ts/clientRenderer.js";
import { state } from "./clientState.js";
import { formatHistoryDate } from "./clientHistoryFormat.js";
import { closeButtonHTML } from "../client-ts/clientCloseButton.js";
import { createPlayerView } from "../client-v2/src/desktop/playerView.js";

type PlayerViewHost = Parameters<typeof createPlayerView>[0];
type CardSeat = Parameters<PlayerViewHost["avatarHTML"]>[0];
type SpriteSubject = NonNullable<Parameters<typeof avatarHTML>[0]>;

export const { publicPlayerAck, renderPlayerSurface, playerHistoryHTML } = createPlayerView({
  state,
  findCard: () => $("#player-card") as HTMLElement | null,
  escape: esc,
  // The seat also carries the optional sprite fields outside the card projection.
  avatarHTML: avatarHTML as (seat: CardSeat & SpriteSubject, size: number, index: number) => string,
  avatarFaceView: avatarFaceView as (seat: CardSeat & SpriteSubject, size: number, index: number) => ReturnType<typeof avatarFaceView>,
  hasCardRenderer: () => hasClientRenderer("playerCard"),
  renderCard: (card, model) => renderClientSlot("playerCard", card, model),
  formatHistoryDate,
  closeButtonHTML,
});
