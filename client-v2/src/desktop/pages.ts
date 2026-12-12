export const HEADER_PAGES = ['home', 'profile', 'rankings', 'social', 'rules', 'about'] as const;
export type HeaderPage = (typeof HEADER_PAGES)[number];
export type ViewName = HeaderPage | 'game' | 'analytics';

export const HOME_TABS = ['play', 'rooms', 'profile'] as const;
export type HomeTab = (typeof HOME_TABS)[number];
export const TOP_SURFACES = ['rankings', 'social', 'rules'] as const;
export type TopSurface = (typeof TOP_SURFACES)[number];

export function isHeaderPage(value: unknown): value is HeaderPage {
  return HEADER_PAGES.some(page => value === page);
}

export function isViewName(value: unknown): value is ViewName {
  return isHeaderPage(value) || value === 'game' || value === 'analytics';
}

export function isHomeTab(value: unknown): value is HomeTab {
  return HOME_TABS.some(tab => value === tab);
}

export function isTopSurface(value: unknown): value is TopSurface {
  return TOP_SURFACES.some(surface => value === surface);
}

export function showDesktopView(host: HTMLElement, view: ViewName): void {
  const id = 'view-' + (view === 'analytics' ? 'admin-analytics' : view);
  host.querySelectorAll<HTMLElement>('.view[id^="view-"]').forEach(node => node.classList.toggle('is-hidden', node.id !== id));
}

type InitialRoute = { readonly kind: 'about' | 'home' | 'analytics' } | { readonly kind: 'rules'; readonly chapter: string };

export function resolveInitialRoute({ pathname, hash }: Pick<Location, 'pathname' | 'hash'>): InitialRoute {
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

interface InitialPageHost {
  readonly location: Pick<Location, 'pathname' | 'hash'>;
  readonly setDocumentMeta: (input: { readonly view: 'analytics' | 'home' }) => void;
  readonly renderAll: () => void;
  readonly initAnalytics: () => boolean;
  readonly initAdminAiProvider: () => void;
  readonly openAboutSurface: (input: { readonly history: false }) => void;
  readonly openRulesSurface: (chapter: string) => void;
  readonly showView: (view: ViewName) => void;
  readonly openCardPreviewFromUrl: () => void;
  readonly openSurfaceFromUrl: () => void;
}

export function startInitialPage(host: InitialPageHost): void {
  const route = resolveInitialRoute(host.location);
  host.setDocumentMeta({ view: route.kind === 'analytics' ? 'analytics' : 'home' });
  host.renderAll();
  // Preserve the existing permission checks and the no-socket-analytics route.
  if (host.initAnalytics()) {
    host.initAdminAiProvider();
    return;
  }
  if (route.kind === 'about') host.openAboutSurface({ history: false });
  else if (route.kind === 'rules') host.openRulesSurface(route.chapter);
  else {
    host.showView('home');
    host.openCardPreviewFromUrl();
    host.openSurfaceFromUrl();
  }
}

interface ViewTransitionHost {
  readonly clearProfileSubject: () => void;
  readonly closeHeaderMenus: () => void;
  readonly isNightShiftActive: () => boolean;
  readonly stopNightShift: () => void;
  readonly closePanelMenu: (options: { readonly restore: false }) => void;
  readonly paintView: (view: ViewName) => void;
  readonly syncGlobalNavigation: (view: ViewName) => void;
  readonly syncAboutNavigation: (view: ViewName) => void;
  readonly setViewMeta: (view: ViewName) => void;
  readonly scrollToTop: () => void;
  readonly syncSurfaceA11y: () => void;
  readonly startHomeClock: () => void;
  readonly scheduleHomeHelicopter: () => void;
  readonly stopHomeClock: () => void;
  readonly stopHomeHelicopter: () => void;
  readonly syncHomeMusic: () => void;
  readonly syncRoomPresenceUi: () => void;
}

export function createViewRouter(host: ViewTransitionHost): (name: unknown) => boolean {
  return name => {
    if (!isViewName(name)) return false;
    if (name !== 'profile') host.clearProfileSubject();
    host.closeHeaderMenus();
    if (name !== 'home' && host.isNightShiftActive()) host.stopNightShift();
    if (name !== 'game') host.closePanelMenu({ restore: false });
    host.paintView(name);
    host.syncGlobalNavigation(name);
    host.syncAboutNavigation(name);
    host.setViewMeta(name);
    host.scrollToTop();
    host.syncSurfaceA11y();
    if (name === 'home') {
      host.startHomeClock();
      host.scheduleHomeHelicopter();
    } else {
      host.stopHomeClock();
      host.stopHomeHelicopter();
    }
    host.syncHomeMusic();
    host.syncRoomPresenceUi();
    return true;
  };
}
