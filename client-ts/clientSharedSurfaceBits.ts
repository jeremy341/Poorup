// SHARED SURFACE BITS: small DOM helpers and focus/return-bar fragments used by
// the social, rankings and game-opening surface modules.
import { esc } from "./clientDom.js";
import { avatarFaceView, avatarHTML } from "./clientSprites.js";
import { state } from "./clientState.js";

type AvatarInput = NonNullable<Parameters<typeof avatarFaceView>[0]>;
interface SocialRowInput extends AvatarInput {
  readonly id?: unknown;
  readonly accountId?: unknown;
  readonly displayName?: unknown;
  readonly name?: unknown;
  readonly computer?: unknown;
  readonly difficulty?: unknown;
  readonly username?: unknown;
  readonly mutualFriends?: unknown;
}

type SocialRowAction = "VIEW" | "REVISIT" | "BOT";

function query<T extends HTMLElement = HTMLElement>(selector: string) {
  return document.querySelector<T>(selector);
}

export function surfaceCard(target: string, fallback: string) {
  const card = query(target) || query(fallback);
  if (!card) return null;
  return card;
}

function pageFocusCanMove() {
  const active = document.activeElement;
  if (!active || active === document.body) return true;
  const owner = active.closest?.(".view");
  return Boolean(owner?.classList.contains("is-hidden"));
}

function schedulePageFocus(findTarget: () => HTMLElement | null) {
  if (!pageFocusCanMove()) return;
  requestAnimationFrame(() => {
    // Navigation and snapshot painting defer focus; in the meantime the player
    // may have tabbed to a control or left this view.
    if (!pageFocusCanMove()) return;
    const target = findTarget();
    if (target?.closest(".view:not(.is-hidden)")) target.focus({ preventScroll: true });
  });
}

export function focusSocialPage() {
  schedulePageFocus(() =>
    query("#social-page-content [data-social-guest-gate]") || query("#social-page-content .social-feed")
  );
}

export function focusRankingsPage() {
  schedulePageFocus(() => query("#rankings-page-content [data-ranking-stage]"));
}

function socialPlayerRowCopy(player: SocialRowInput) {
  const mutual = Number(player.mutualFriends) || 0;
  return {
    id: String(player.id || player.accountId),
    name: String(player.displayName || player.name || "PLAYER"),
    line: player.computer
      ? `COMPUTER · ${String(player.difficulty || "table").toUpperCase()}`
      : `@${String(player.username || "guest")}${mutual ? ` · ${mutual} MUTUAL` : ""}`,
  };
}

// Extract only what the row already displays, not the underlying account.
export function socialFriendRowView(player: SocialRowInput) {
  return { ...socialPlayerRowCopy(player), face: avatarFaceView(player, 3, 0) };
}

export function socialPlayerRowHTML(player?: SocialRowInput | null, actionLabel: SocialRowAction = "VIEW") {
  if (!player) return "";
  const { id, name, line } = socialPlayerRowCopy(player);
  return `<div class="social-player-row"><div class="social-player-avatar">${avatarHTML(player, 3, 0)}</div><div class="social-player-main"><strong class="t-label f12 g100">${esc(name)}</strong><span class="t-micro ink-3">${esc(line)}</span></div><button class="btn-dark social-player-open" type="button" data-social-player="${esc(id)}"><span class="t-label f11">${actionLabel}</span></button></div>`;
}

// Inside a game, Rankings and Social render the same content as their pages. Only the exit
// differs: pages leave through the site header, while the in-game copy returns to the table.
// Closing it never leaves the room. The seat, connection, turn timer and pending prompt stay put.
export function tableReturnBarHTML(closeId: string, label: string) {
  const room = state.roomCode ? ` · ROOM ${esc(state.roomCode)}` : "";
  return `<div class="table-return-bar"><button class="btn-dark social-close table-return-btn" id="${closeId}" type="button" aria-label="Back to table. Closes ${label}; your seat and the game keep running."><span class="table-return-arrow" aria-hidden="true">‹</span><span class="t-label f11">BACK TO TABLE</span></button><span class="t-micro ink-3 table-return-note">TABLE STAYS LIVE${room} · YOUR SEAT AND TURN ARE UNAFFECTED</span></div>`;
}
