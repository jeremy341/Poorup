import { isHeaderPage, isHomeTab, isViewName } from './pages.js';
function headerEntries(document) {
    return [...document.querySelectorAll('header[data-page-header]')].flatMap(node => {
        const page = node.dataset.pageHeader;
        return isHeaderPage(page) ? [[node, page]] : [];
    });
}
/** Prepare before binding the app. A failed mount leaves the original SSR controls in place. */
export function mountDesktopHeaders(document, renderers) {
    const staged = headerEntries(document).map(([element, page]) => {
        const target = element.cloneNode(false);
        renderers.pageHeader(target, {
            page,
            activeHomeTab: page === 'home' ? 'play' : isHomeTab(page) ? page : undefined,
            activeSurface: page,
        });
        return [element, target];
    });
    const room = document.querySelector('#view-game .topnav-group');
    if (room) {
        const target = room.cloneNode(false);
        renderers.gameRoomHeader(target, {
            publicRoom: false, room: '----', copyLabel: 'Room code unavailable', lobby: 'AFTER HOURS ----', online: 'CONNECTING…',
        });
        staged.push([room, target]);
    }
    for (const [original, target] of staged)
        original.replaceWith(target);
}
export function createHeaderNavigation(host) {
    function forEachHeader(update) {
        if (!host.isRendered())
            return false;
        for (const [node, page] of headerEntries(host.getDocument()))
            host.paintHeader(node, { page, ...update(node) });
        return true;
    }
    return {
        updateDesktopNavigation(surface, homeTab) {
            if (!isViewName(surface))
                return false;
            const active = surface === 'home' ? homeTab : surface;
            return forEachHeader(() => ({ activeHomeTab: isHomeTab(active) ? active : undefined, activeSurface: surface }));
        },
        updateDesktopHomeTab(homeTab) {
            if (!isHomeTab(homeTab))
                return false;
            // Changing the destination under the room sheet does not reset the
            // current top-level page or replace the surrounding control nodes.
            return forEachHeader(node => {
                const surface = node.querySelector('[data-global-nav] [data-top-surface][aria-current="page"]')?.dataset.topSurface;
                return { activeHomeTab: homeTab, activeSurface: isViewName(surface) ? surface : undefined };
            });
        },
    };
}
