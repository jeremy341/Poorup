// Keeps the shared Home/Rules router's one-time browser composition explicit.
import { createHomeNavigation } from "./navigation.js";
export function createHomeNavigationBinding(getDependencies) {
    let controller;
    const getController = () => controller;
    function configureHomeNavigation({ showView, homeProfileEditTarget }) {
        if (controller)
            return;
        const { state, getHistory, nextFrame, openProfileEditor, ...dependencies } = getDependencies();
        controller = createHomeNavigation({
            ...dependencies,
            showView,
            isHome: () => state.phase === "home",
            replaceHomeUrl: () => getHistory().replaceState(null, "", "/"),
            openHomeProfile: () => openProfileEditor("home", homeProfileEditTarget()),
            toggleRulesIndex: () => { state.rulesIndexExpanded = !state.rulesIndexExpanded; },
            collapseRulesIndex: () => { state.rulesIndexExpanded = false; },
            focusOnNextFrame: resolve => nextFrame(() => resolve()?.focus({ preventScroll: true })),
        });
    }
    return {
        configureHomeNavigation,
        onTopSurfaceClick: (button) => getController().onTopSurfaceClick(button),
        onTopBackClick: (button) => getController().onTopBackClick(button),
        openPlayNow: () => getController().openPlayNow(),
        onHomeTabClick: (button) => getController().onHomeTabClick(button),
        bindHomeNavigation: () => getController().bindHomeNavigation(),
        bindRulesPage: () => getController().bindRulesPage(),
    };
}
