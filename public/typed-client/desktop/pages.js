export const HEADER_PAGES = ['home', 'profile', 'rankings', 'social', 'rules', 'about'];
export const HOME_TABS = ['play', 'rooms', 'profile'];
export const TOP_SURFACES = ['rankings', 'social', 'rules'];
export function isHeaderPage(value) {
    return HEADER_PAGES.some(page => value === page);
}
export function isViewName(value) {
    return isHeaderPage(value) || value === 'game' || value === 'analytics';
}
export function isHomeTab(value) {
    return HOME_TABS.some(tab => value === tab);
}
export function isTopSurface(value) {
    return TOP_SURFACES.some(surface => value === surface);
}
export function showDesktopView(host, view) {
    const id = 'view-' + (view === 'analytics' ? 'admin-analytics' : view);
    host.querySelectorAll('.view[id^="view-"]').forEach(node => node.classList.toggle('is-hidden', node.id !== id));
}
export function resolveInitialRoute({ pathname, hash }) {
    switch (pathname) {
        case '/admin/legacy':
        case '/admin/legacy/':
        case '/admin/analytics/':
        case '/admin/analytics': return { kind: 'analytics' };
        case '/about': return { kind: 'about' };
        case '/rules':
            return { kind: 'rules', chapter: (hash.startsWith('#rules-') ? hash.slice('#rules-'.length) : '') || 'start-here' };
        default: return { kind: 'home' };
    }
}
export function startInitialPage(host) {
    const route = resolveInitialRoute(host.location);
    host.setDocumentMeta({ view: route.kind === 'analytics' ? 'analytics' : 'home' });
    host.renderAll();
    // Preserve the existing permission checks and the no-socket-analytics route.
    if (host.initAnalytics()) {
        host.initAdminAiProvider();
        return;
    }
    if (route.kind === 'about')
        host.openAboutSurface({ history: false });
    else if (route.kind === 'rules')
        host.openRulesSurface(route.chapter);
    else {
        host.showView('home');
        host.openCardPreviewFromUrl();
        host.openSurfaceFromUrl();
    }
}
export function createViewRouter(host) {
    return name => {
        if (!isViewName(name))
            return false;
        if (name !== 'profile')
            host.clearProfileSubject();
        host.closeHeaderMenus();
        if (name !== 'home' && host.isNightShiftActive())
            host.stopNightShift();
        if (name !== 'game')
            host.closePanelMenu({ restore: false });
        host.paintView(name);
        host.syncGlobalNavigation(name);
        host.syncAboutNavigation(name);
        host.setViewMeta(name);
        host.scrollToTop();
        host.syncSurfaceA11y();
        if (name === 'home') {
            host.startHomeClock();
            host.scheduleHomeHelicopter();
        }
        else {
            host.stopHomeClock();
            host.stopHomeHelicopter();
        }
        host.syncHomeMusic();
        host.syncRoomPresenceUi();
        return true;
    };
}
