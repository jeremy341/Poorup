// Browser dependencies for the private room code copy flow.
import { $ } from "./clientDom.js";
import { announceSystemLine } from "./clientAnnouncer.js";
import { state } from "./clientState.js";
import { createRoomShare } from "./typed-client/desktop/roomShare.js";

export const copyRoomCode = createRoomShare({
  state,
  getDocument: () => document,
  getClipboard: () => navigator.clipboard,
  getBadge: () => $("#topnav-room-copy"),
  announceSystemLine,
  schedule: (run, delay) => window.setTimeout(run, delay),
});
