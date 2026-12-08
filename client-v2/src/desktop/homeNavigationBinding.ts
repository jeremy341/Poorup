// Keeps the shared Home/Rules router's one-time browser composition explicit.
import { createHomeNavigation } from "./navigation.js";

type HomeNavigation = ReturnType<typeof createHomeNavigation>;
type NavigationHost = Parameters<typeof createHomeNavigation>[0];
type NavigationHooks = Pick<NavigationHost, "showView"> & { homeProfileEditTarget(): string | null };
type NavigationDependencies = Omit<NavigationHost,
  "isHome" | "showView" | "replaceHomeUrl" | "openHomeProfile" | "toggleRulesIndex" | "collapseRulesIndex" | "focusOnNextFrame"> & {
  readonly state: { rulesIndexExpanded?: boolean; phase?: string };
  getHistory(): Pick<History, "replaceState">;
  nextFrame(run: () => void): void;
  openProfileEditor(from: "home", profileId: string | null): void;
};

export function createHomeNavigationBinding(getDependencies: () => NavigationDependencies) {
  let controller: HomeNavigation | undefined;
  const getController = () => controller!;

  function configureHomeNavigation({ showView, homeProfileEditTarget }: NavigationHooks) {
    if (controller) return;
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
    onTopSurfaceClick: (button: HTMLElement) => getController().onTopSurfaceClick(button),
    onTopBackClick: (button: HTMLElement) => getController().onTopBackClick(button),
    openPlayNow: () => getController().openPlayNow(),
    onHomeTabClick: (button: HTMLElement) => getController().onHomeTabClick(button),
    bindHomeNavigation: () => getController().bindHomeNavigation(),
    bindRulesPage: () => getController().bindRulesPage(),
  };
}
