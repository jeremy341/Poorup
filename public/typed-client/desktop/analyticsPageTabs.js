import { ANALYTICS_TABS, isCatalogMember, resolveTab } from './analyticsCatalog.js';
// A tablist is a DOM contract: roving tabindex, aria-selected, panel visibility and arrow-key
// movement. Only that is owned here. The console runs two of them (the four surfaces and the
// three analytics views). Data loading and the URL belong to the console controller.
export const ANALYTICS_PAGES = ANALYTICS_TABS;
export function normalizeAnalyticsPage(page) { return resolveTab(page); }
function indexIn(pages, page) { return Math.max(0, pages.findIndex(value => value === page)); }
export function nextAnalyticsPage(page, pages = ANALYTICS_PAGES) {
    return pages[(indexIn(pages, page) + 1) % pages.length];
}
export function previousAnalyticsPage(page, pages = ANALYTICS_PAGES) {
    return pages[(indexIn(pages, page) - 1 + pages.length) % pages.length];
}
// A horizontal strip answers to Left/Right; Up/Down are accepted too so no arrow key is dead.
export function pageForKey(key, page, pages = ANALYTICS_PAGES) {
    if (key === 'Home')
        return pages[0];
    if (key === 'End')
        return pages.at(-1);
    if (key === 'ArrowDown' || key === 'ArrowRight')
        return nextAnalyticsPage(page, pages);
    if (key === 'ArrowUp' || key === 'ArrowLeft')
        return previousAnalyticsPage(page, pages);
    return null;
}
function all(root, selector) {
    return [...(root?.querySelectorAll?.(selector) || [])];
}
function applyTabSelection(tab, active) {
    tab.setAttribute?.('role', 'tab');
    tab.setAttribute?.('aria-selected', String(active));
    tab.setAttribute?.('tabindex', active ? '0' : '-1');
    tab.classList?.toggle('is-active', active);
}
function applyPanelVisibility(panel, active) {
    panel.classList?.toggle('is-hidden', !active);
    if ('hidden' in panel)
        panel.hidden = !active;
    panel.setAttribute?.('role', 'tabpanel');
}
export function createAnalyticsPageController(options = {}) {
    const { pages, ...settings } = options;
    return createAnalyticsTabStrip(pages ?? ANALYTICS_PAGES, settings);
}
export function createAnalyticsTabStrip(pages, { root = globalThis.document?.querySelector?.('#admin-analytics-main'), tabAttr = 'data-analytics-tab', panelAttr = 'data-analytics-panel', initialPage = pages[0], onPageChange = () => { }, announce = () => { }, } = {}) {
    // Own-property list match first, then the legacy aliases (overview, match-health), else the first page.
    const normalize = (value) => {
        const key = String(value ?? '').trim().toLowerCase();
        if (isCatalogMember(pages, key))
            return key;
        const mapped = resolveTab(key);
        return isCatalogMember(pages, mapped) ? mapped : pages[0];
    };
    let page = normalize(initialPage);
    let destroyed = false;
    const listeners = [];
    function listen(element, event, handler) {
        element?.addEventListener?.(event, handler);
        if (element?.removeEventListener)
            listeners.push(() => element.removeEventListener(event, handler));
    }
    const tabs = () => all(root, `[${tabAttr}]`);
    const tabFor = (id) => tabs().find(tab => tab.getAttribute?.(tabAttr) === id) || null;
    function syncPanel(panel) {
        const id = panel.getAttribute?.(panelAttr);
        applyPanelVisibility(panel, id === page);
        const tab = tabFor(id);
        if (tab?.id)
            panel.setAttribute?.('aria-labelledby', tab.id);
    }
    function sync() {
        tabs().forEach(tab => applyTabSelection(tab, tab.getAttribute?.(tabAttr) === page));
        all(root, `[${panelAttr}]`).forEach(syncPanel);
    }
    function setPage(nextPage, { focus = false, announceChange = true } = {}) {
        if (destroyed)
            return page;
        const next = normalize(nextPage);
        const changed = next !== page;
        page = next;
        sync();
        if (focus)
            tabFor(page)?.focus?.();
        if (changed) {
            onPageChange(page);
            if (announceChange)
                announce(page);
        }
        return page;
    }
    function onKeydown(event) {
        const current = event.currentTarget;
        const target = pageForKey(event.key, current?.getAttribute?.(tabAttr), pages);
        if (!target)
            return;
        if (event.altKey)
            return;
        if (event.ctrlKey)
            return;
        if (event.metaKey)
            return;
        event.preventDefault();
        setPage(target, { focus: true });
    }
    tabs().forEach(tab => {
        listen(tab, 'click', () => setPage(tab.getAttribute?.(tabAttr)));
        listen(tab, 'keydown', onKeydown);
    });
    sync();
    return Object.freeze({
        pages,
        destroy() { destroyed = true; listeners.splice(0).forEach(remove => remove()); },
        nextPage: (options) => setPage(nextAnalyticsPage(page, pages), options),
        previousPage: (options) => setPage(previousAnalyticsPage(page, pages), options),
        setPage,
        get page() { return page; },
    });
}
