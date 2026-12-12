import { isHeaderPage, isHomeTab, isViewName } from './pages.js';
import type { HeaderPage, HomeTab, ViewName } from './pages.js';

export interface PageHeaderModel {
  readonly page: HeaderPage;
  readonly activeHomeTab?: HomeTab;
  readonly activeSurface?: ViewName;
}

export interface GameRoomHeaderModel {
  readonly publicRoom: boolean;
  readonly room: string;
  readonly copyLabel: string;
  readonly lobby: string;
  readonly online: string;
}

export interface DesktopHeaderRenderers {
  readonly pageHeader: (node: HTMLElement, model: PageHeaderModel) => void;
  readonly gameRoomHeader: (node: HTMLElement, model: GameRoomHeaderModel) => void;
}

function headerEntries(document: Document): ReadonlyArray<readonly [HTMLElement, HeaderPage]> {
  return [...document.querySelectorAll<HTMLElement>('header[data-page-header]')].flatMap(node => {
    const page = node.dataset.pageHeader;
    return isHeaderPage(page) ? [[node, page] as const] : [];
  });
}

/** Prepare before binding the app. A failed mount leaves the original SSR controls in place. */
export function mountDesktopHeaders(document: Document, renderers: DesktopHeaderRenderers): void {
  const staged = headerEntries(document).map(([element, page]) => {
    const target = element.cloneNode(false) as HTMLElement;
    renderers.pageHeader(target, {
      page,
      activeHomeTab: page === 'home' ? 'play' : isHomeTab(page) ? page : undefined,
      activeSurface: page,
    });
    return [element, target] as const;
  });
  const room = document.querySelector<HTMLElement>('#view-game .topnav-group');
  if (room) {
    const target = room.cloneNode(false) as HTMLElement;
    renderers.gameRoomHeader(target, {
      publicRoom: false, room: '----', copyLabel: 'Room code unavailable', lobby: 'AFTER HOURS ----', online: 'CONNECTING…',
    });
    staged.push([room, target]);
  }
  for (const [original, target] of staged) original.replaceWith(target);
}

interface HeaderUpdateHost {
  readonly getDocument: () => Document;
  readonly isRendered: () => boolean;
  readonly paintHeader: DesktopHeaderRenderers['pageHeader'];
}

export function createHeaderNavigation(host: HeaderUpdateHost) {
  function forEachHeader(update: (node: HTMLElement) => Omit<PageHeaderModel, 'page'>): boolean {
    if (!host.isRendered()) return false;
    for (const [node, page] of headerEntries(host.getDocument())) host.paintHeader(node, { page, ...update(node) });
    return true;
  }

  return {
    updateDesktopNavigation(surface: unknown, homeTab: unknown): boolean {
      if (!isViewName(surface)) return false;
      const active = surface === 'home' ? homeTab : surface;
      return forEachHeader(() => ({ activeHomeTab: isHomeTab(active) ? active : undefined, activeSurface: surface }));
    },
    updateDesktopHomeTab(homeTab: unknown): boolean {
      if (!isHomeTab(homeTab)) return false;
      // Changing the destination under the room sheet does not reset the
      // current top-level page or replace the surrounding control nodes.
      return forEachHeader(node => {
        const surface = node.querySelector<HTMLElement>('[data-global-nav] [data-top-surface][aria-current="page"]')?.dataset.topSurface;
        return { activeHomeTab: homeTab, activeSurface: isViewName(surface) ? surface : undefined };
      });
    },
  };
}
