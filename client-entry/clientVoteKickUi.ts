// Existing live table entry. The shared controller owns both renderer modes.
import { hasClientRenderer, renderClientSlot } from "../public/clientRenderer.js";
import { createRoomVoteController } from "../client-v2/src/gameplay/roomVote.js";
import type { SlotViews } from "../client-v2/src/contracts.js";

type VoteOptions = Parameters<typeof createRoomVoteController>[1];
const renderVoteSlot: (slot: "roomVote", node: HTMLElement, model: SlotViews["roomVote"]) => boolean = renderClientSlot;

export function createVoteKickUi(options?: VoteOptions) {
  return createRoomVoteController({
    hasRenderer: () => hasClientRenderer("roomVote"),
    render: (node, model) => renderVoteSlot("roomVote", node, model),
  }, options);
}
