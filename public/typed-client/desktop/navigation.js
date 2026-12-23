import { isAnalyticsPath } from "./analyticsViewModel.js";
import { isHomeTab, isTopSurface, isViewName } from './pages.js';
function clickedElement(event) {
    const target = event.target;
    return target instanceof Element ? target : null;
}
export function createHomeNavigation(host) {
    let homeBound = false;
    let rulesBound = false;
    function onTopSurfaceClick(button) {
        const surface = button.dataset.topSurface;
        if (!isTopSurface(surface) || host.openInGameSocialSurface(surface))
            return;
        if (surface === 'rankings')
            host.openRankingsSurface();
        else if (surface === 'social')
            host.openSocialSurface();
        else
            host.openRulesSurface();
    }
    function onTopBackClick(button) {
        const target = button.dataset.topBack || 'home';
        if (target === 'home') {
            if (isAnalyticsPath(host.navigation.pathname))
                host.replaceHomeUrl();
            host.leaveRoomForHome();
        }
        else if (isViewName(target))
            host.showView(target);
    }
    function onHomeTabClick(button) {
        const tab = button.dataset.homeTab;
        if (tab === 'profile')
            host.openHomeProfile();
        else if (tab === 'rooms') {
            host.leaveRoomForHome();
            host.setHomeTab('rooms');
            host.openRoomsModal('browse');
        }
        else if (tab === 'play') {
            host.leaveRoomForHome();
            host.setHomeTab('play');
            host.renderHome();
        }
    }
    // Play Now elsewhere on the site runs the same matchmaking as the home button.
    function openPlayNow() {
        host.leaveRoomForHome();
        if (!host.isHome())
            return;
        host.setHomeTab('play');
        host.renderHome();
        document.getElementById('play-now-btn')?.click();
    }
    function onHomeNavClick(button) {
        const tab = button.dataset.homeTab;
        if (!isHomeTab(tab))
            return;
        host.setHomeTab(tab);
        if (tab === 'rooms')
            host.openRoomsModal('browse');
        else if (tab === 'profile')
            host.openHomeProfile();
    }
    function onHomeSignalClick(signal) {
        switch (signal.dataset.homeSignal) {
            case 'entry':
                host.openHomeProfile();
                break;
            case 'sync':
                host.requestRoomsDirectory();
                break;
            case 'lobbies':
                host.openRoomsModal('browse');
                break;
        }
    }
    function onDocumentClick(event) {
        const clicked = clickedElement(event);
        if (!clicked)
            return;
        const back = clicked.closest('[data-top-back]');
        if (back)
            return onTopBackClick(back);
        // About content has its own existing URL/modified-click controller.
        if (clicked.closest('#about-page-content'))
            return;
        if (clicked.closest('[data-play-now]'))
            return openPlayNow();
        const top = clicked.closest('[data-top-surface]');
        if (top)
            return onTopSurfaceClick(top);
        const home = clicked.closest('[data-home-tab]');
        if (home) {
            if (home.closest('#home-nav'))
                onHomeNavClick(home);
            else
                onHomeTabClick(home);
            return;
        }
        const signal = clicked.closest('#home-signal-line [data-home-signal]');
        if (signal)
            onHomeSignalClick(signal);
    }
    function onRulesSectionClick(event) {
        const clicked = clickedElement(event);
        if (clicked?.closest('[data-rules-chapters-toggle]')) {
            host.toggleRulesIndex();
            host.renderRulesSurface('#rules-page-content');
            host.focusOnNextFrame(() => host.document.querySelector('[data-rules-chapters-toggle]'));
            return;
        }
        const chapter = clicked?.closest('[data-rules-section]')?.dataset.rulesSection;
        if (chapter) {
            host.collapseRulesIndex();
            host.openRulesSurface(chapter);
        }
    }
    return {
        onTopSurfaceClick,
        onTopBackClick,
        onHomeTabClick,
        openPlayNow,
        bindHomeNavigation() {
            if (homeBound)
                return;
            homeBound = true;
            // Delegated links stay wired if a React root remounts its children.
            host.document.addEventListener('click', onDocumentClick);
        },
        bindRulesPage() {
            const root = host.document.querySelector('#rules-page-content');
            if (rulesBound || !root)
                return;
            rulesBound = true;
            root.addEventListener('click', onRulesSectionClick);
        },
    };
}
export function createHomeMenu(getDocument) {
    let bound = false;
    const toggleSelector = '[data-nav-toggle]';
    function navFor(toggle) {
        const id = toggle.getAttribute('aria-controls');
        return id ? getDocument().getElementById(id) : null;
    }
    function setOpen(toggle, open) {
        toggle.setAttribute('aria-expanded', String(open));
        navFor(toggle)?.classList.toggle('is-open', open);
    }
    function openToggles() {
        return [...getDocument().querySelectorAll(`${toggleSelector}[aria-expanded="true"]`)];
    }
    function closeHeaderMenus({ restoreFocus = false } = {}) {
        const open = openToggles();
        open.forEach(toggle => setOpen(toggle, false));
        if (restoreFocus && open[0]?.getClientRects().length)
            open[0].focus({ preventScroll: true });
    }
    function onClick(event) {
        const clicked = clickedElement(event);
        const toggle = clicked?.closest(toggleSelector);
        if (toggle) {
            const wasOpen = toggle.getAttribute('aria-expanded') === 'true';
            closeHeaderMenus();
            if (wasOpen)
                return;
            setOpen(toggle, true);
            const nav = navFor(toggle);
            const active = nav?.querySelector('[aria-current="page"]') ?? nav?.querySelector('.home-nav-tab');
            active?.focus({ preventScroll: true });
            return;
        }
        if (clicked?.closest('[data-global-nav] .home-nav-tab') || !clicked?.closest('[data-global-nav]'))
            closeHeaderMenus();
    }
    function onKeyDown(event) {
        if (event.key !== 'Escape' || !openToggles().length)
            return;
        event.preventDefault();
        event.stopPropagation();
        closeHeaderMenus({ restoreFocus: true });
    }
    return {
        closeHeaderMenus,
        bindHomeMenu() {
            if (bound)
                return;
            bound = true;
            const document = getDocument();
            document.addEventListener('click', onClick);
            document.addEventListener('keydown', onKeyDown);
            document.defaultView?.matchMedia?.('(max-width: 960px)')?.addEventListener?.('change', () => closeHeaderMenus());
        },
    };
}
