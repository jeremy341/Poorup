// Adapt the existing navigation and connection controller state to the opt-in
// shell. No event is emitted and no second listener or router is installed.
import { hasClientRenderer, renderClientSlot } from './clientRenderer.js';

function forEachHeader(update) {
  if (!hasClientRenderer('pageHeader')) return false;
  document.querySelectorAll('header[data-page-header]').forEach(node => {
    const page = node.dataset.pageHeader;
    renderClientSlot('pageHeader', node, { page, ...update(page, node) });
  });
  return true;
}

export function mountDesktopHeaders() {
  forEachHeader(page => ({
    activeHomeTab: page === 'home' ? 'play' : page,
    activeSurface: page,
  }));
  // The actual copy-room handler binds to this button when main.js boots.
  // Mount it before that binding, then update the same element on snapshots.
  renderClientSlot('gameRoomHeader', document.querySelector('#view-game .topnav-group'), {
    publicRoom: false, room: '----', copyLabel: 'Room code unavailable', lobby: 'AFTER HOURS ----', online: 'CONNECTING…',
  });
}

export function updateDesktopNavigation(surface, homeTab) {
  return forEachHeader(() => ({ activeHomeTab: surface === 'home' ? homeTab : surface, activeSurface: surface }));
}

export function updateDesktopHomeTab(homeTab) {
  // Opening the rooms sheet updates the home destinations without replacing
  // the top-level surface underneath it.
  return forEachHeader((_page, node) => ({
    activeHomeTab: homeTab,
    activeSurface: node.querySelector('[data-global-nav] [data-top-surface][aria-current="page"]')?.dataset.topSurface,
  }));
}
