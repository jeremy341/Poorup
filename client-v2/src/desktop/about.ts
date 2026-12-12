import { isViewName } from './pages.js';
import type { ViewName } from './pages.js';

interface AboutNavigationHost {
  readonly getWindow: () => Window;
  readonly getDocument: () => Document;
  readonly showView: (view: ViewName) => void;
  readonly openPlayNow: () => void;
  readonly openHomeTab: (entry: HTMLElement) => void;
  readonly openTopSurface: (entry: HTMLElement) => void;
  readonly closeHeaderMenus: () => void;
  readonly renderAboutContent: () => string;
  readonly hydrateSprites: () => void;
}

interface AboutHistoryMarker {
  readonly view?: unknown;
  readonly returnView?: unknown;
  readonly returnUrl?: unknown;
  readonly entered?: boolean;
}

function safeReturnUrl(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/';
}

function historyMarker(value: unknown): AboutHistoryMarker | null {
  if (!value || typeof value !== 'object' || !('poorupAbout' in value)) return null;
  const marker = value.poorupAbout;
  return marker && typeof marker === 'object' ? marker : null;
}

function focusable(element: Element | null | undefined): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false;
  const document = element.ownerDocument;
  return element !== document.body && element !== document.documentElement && element.isConnected
    && element.getClientRects().length > 0 && !element.closest('[inert], .is-hidden');
}

function isPlainPrimaryClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

export function createAboutNavigation(host: AboutNavigationHost) {
  const document = host.getDocument();
  const { location, history } = host.getWindow();
  let returnView: ViewName = 'home';
  let returnUrl = '/';
  let returnFocus: Element | null = null;
  let bound = false;

  function currentView(): ViewName {
    const view = document.querySelector('.view:not(.is-hidden)')?.id.replace('view-', '').replace('admin-', '');
    return isViewName(view) ? view : 'home';
  }

  function historyState(view: ViewName, extra: AboutHistoryMarker = {}) {
    const previous: unknown = history.state;
    return { ...(previous && typeof previous === 'object' ? previous : {}), poorupAbout: { view, ...extra } };
  }

  function renderContent(): void {
    const content = document.getElementById('about-page-content');
    if (content && !content.firstElementChild) content.innerHTML = host.renderAboutContent();
  }

  function openAboutSurface({ history: recordHistory = true } = {}): void {
    if (currentView() !== 'about') {
      returnFocus = document.activeElement;
      returnView = currentView();
      returnUrl = location.pathname === '/about' ? '/' : location.pathname + location.search + location.hash;
    }
    if (recordHistory && location.pathname !== '/about') {
      history.replaceState(historyState(returnView), '', location.href);
      history.pushState(historyState('about', { returnView, returnUrl, entered: true }), '', '/about');
    }
    host.closeHeaderMenus();
    renderContent();
    host.showView('about');
    document.getElementById('about-heading')?.focus({ preventScroll: true });
  }

  function syncAboutNavigation(view: ViewName): void {
    if (view !== 'about' && location.pathname === '/about') {
      history.replaceState(historyState(view), '', view === returnView ? returnUrl : '/');
    }
    document.querySelectorAll('[data-about-link]').forEach(link => {
      if (view === 'about') link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function restoreView(view: ViewName): void {
    host.showView(view);
    const container = document.getElementById(view === 'analytics' ? 'view-admin-analytics' : 'view-' + view);
    const menuTrigger = returnFocus?.closest('#panel-menu') ? document.getElementById('panels-btn')
      : returnFocus?.closest('.home-menu-wrap')?.querySelector('[data-settings-toggle]');
    const fallback = [...(container?.querySelectorAll('main[tabindex], button:not([disabled]), a[href]') ?? [])].find(focusable);
    const target = focusable(returnFocus) ? returnFocus : focusable(menuTrigger) ? menuTrigger : fallback;
    target?.focus({ preventScroll: true });
  }

  function returnToPreviousView(): void {
    if (location.pathname === '/about' && historyMarker(history.state)?.entered) history.back();
    else restoreView(returnView);
  }

  function enterAboutFromHistory(marker: AboutHistoryMarker | null): void {
    returnView = isViewName(marker?.returnView) ? marker.returnView : 'home';
    returnUrl = safeReturnUrl(marker?.returnUrl);
    host.showView('about');
    document.getElementById('about-heading')?.focus({ preventScroll: true });
  }

  function appendAboutLink(nav: Element): void {
    const header = nav.closest('header');
    if (!header || header.hasAttribute('data-page-header')) return;
    const menu = header.querySelector('#home-menu');
    const container = menu || header.querySelector('.hdr-right');
    if (!container || header.closest('#view-about')) return;
    const link = document.createElement('a');
    link.href = '/about';
    link.dataset.aboutLink = '';
    link.setAttribute('aria-label', 'About Poorup');
    link.title = 'About Poorup';
    link.className = menu ? 'btn-dark home-menu-item about-menu-entry' : 'btn-dark audio-toggle about-info-link';
    link.innerHTML = menu ? '<span class="t-label f12">ABOUT POORUP</span>' : '<span data-sprite="help" data-size="3" aria-hidden="true"></span>';
    container.append(link);
  }

  function followAboutAnchor(clicked: Element, event: MouseEvent) {
    const anchor = clicked.closest<HTMLAnchorElement>('#view-about a[href^="#about-"]')?.getAttribute('href');
    if (!anchor) return;
    event.preventDefault();
    const target = document.getElementById(anchor.slice(1));
    target?.scrollIntoView({ block: 'start' });
    target?.focus({ preventScroll: true });
  }

  function handleAboutClick(event: MouseEvent): void {
    if (!(event.target instanceof Element)) return;
    const clicked = event.target;
    const plain = isPlainPrimaryClick(event);
    const link = clicked.closest('a[href="/about"], [data-about-link]');
    if (link && plain) {
      event.preventDefault();
      openAboutSurface();
    } else if (clicked.closest('[data-about-back]')) returnToPreviousView();
    else if (plain) followAboutAnchor(clicked, event);
    if (plain) followHomeAction(clicked, event);
  }

  function followHomeAction(clicked: Element, event: MouseEvent) {
    if (clicked.closest('#about-page-content [data-play-now]')) {
      event.preventDefault();
      host.openPlayNow();
      return;
    }
    const entry = clicked.closest<HTMLElement>('#about-page-content [data-home-tab], #about-page-content [data-top-surface]');
    if (entry) {
      event.preventDefault();
      if (entry.dataset.homeTab) host.openHomeTab(entry);
      else host.openTopSurface(entry);
    }
  }

  function handleAboutPopState(event: PopStateEvent): void {
    const marker = historyMarker(event.state);
    if (location.pathname === '/about') enterAboutFromHistory(marker);
    else if (isViewName(marker?.view)) restoreView(marker.view);
    else if (currentView() === 'about') restoreView(returnView);
  }

  return {
    renderContent,
    openAboutSurface,
    syncAboutNavigation,
    bind() {
      if (bound) return;
      bound = true;
      document.querySelectorAll('[data-global-nav]').forEach(appendAboutLink);
      host.hydrateSprites();
      document.addEventListener('click', handleAboutClick);
      host.getWindow().addEventListener('popstate', handleAboutPopState);
    },
  };
}
