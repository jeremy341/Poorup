// HEADER NAVIGATION MENU. On narrow screens the shared page header keeps only the wordmark, profile and audio controls in
// one compact row; every destination (Play, Rooms, Profile, Rankings, Social, Rules) moves behind one disclosure button so no
// link is ever clipped. Wide screens show the same nav inline and ignore the toggle. The toggle is a plain disclosure:
// Enter/Space opens, focus moves to the current destination, Escape closes and returns focus to the button.
const TOGGLE = "[data-nav-toggle]";
const NARROW_QUERY = "(max-width: 960px)";

function navFor(toggle) {
  const id = toggle.getAttribute("aria-controls");
  return id ? document.getElementById(id) : null;
}

function setOpen(toggle, open) {
  const nav = navFor(toggle);
  toggle.setAttribute("aria-expanded", String(open));
  nav?.classList.toggle("is-open", open);
}

function openToggles() {
  return [...document.querySelectorAll(`${TOGGLE}[aria-expanded="true"]`)];
}

export function closeHeaderMenus({ restoreFocus = false } = {}) {
  const open = openToggles();
  open.forEach((toggle) => setOpen(toggle, false));
  if (restoreFocus && open[0] && open[0].getClientRects().length) open[0].focus({ preventScroll: true });
  return open.length > 0;
}

function openMenu(toggle) {
  closeHeaderMenus();
  setOpen(toggle, true);
  const nav = navFor(toggle);
  const first = nav?.querySelector('[aria-current="page"]') || nav?.querySelector(".home-nav-tab");
  first?.focus({ preventScroll: true });
}

function onClick(event) {
  const toggle = event.target.closest?.(TOGGLE);
  if (toggle) {
    if (toggle.getAttribute("aria-expanded") === "true") closeHeaderMenus();
    else openMenu(toggle);
    return;
  }
  if (!openToggles().length) return;
  // Choosing a destination, or tapping anywhere outside the open menu, closes it.
  if (event.target.closest?.("[data-global-nav] .home-nav-tab") || !event.target.closest?.("[data-global-nav]")) closeHeaderMenus();
}

function onKeyDown(event) {
  if (event.key !== "Escape" || !openToggles().length) return;
  event.preventDefault();
  event.stopPropagation();
  closeHeaderMenus({ restoreFocus: true });
}

export function bindHomeMenu() {
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKeyDown);
  // Growing past the narrow breakpoint shows the nav inline, so a stale open state must not linger.
  window.matchMedia?.(NARROW_QUERY)?.addEventListener?.("change", () => closeHeaderMenus());
}
