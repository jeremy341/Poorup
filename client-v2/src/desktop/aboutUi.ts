import { createAboutNavigation } from "./about.js";
import type { ViewName } from "./pages.js";

type AboutNavigation = ReturnType<typeof createAboutNavigation>;
type AboutNavigationHost = Parameters<typeof createAboutNavigation>[0];
type AboutHooks = Pick<AboutNavigationHost, "showView" | "openPlayNow" | "openHomeTab" | "openTopSurface">;
type AboutHost = Omit<AboutNavigationHost, keyof AboutHooks>;

// Browser startup configures the same controller before binding or opening it.
// Later configure calls still render, without replacing the active controller.
export function createAboutUi(host: AboutHost) {
  let about: AboutNavigation | undefined;
  const controller = () => about!;

  function configureAboutUi(hooks: AboutHooks) {
    about ??= createAboutNavigation({ ...hooks, ...host });
    about.renderContent();
  }

  return {
    configureAboutUi,
    openAboutSurface: (options?: Parameters<AboutNavigation["openAboutSurface"]>[0]) => controller().openAboutSurface(options),
    syncAboutNavigation: (view: ViewName) => controller().syncAboutNavigation(view),
    bindAboutUi: () => controller().bind(),
  };
}
