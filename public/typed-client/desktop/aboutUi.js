import { createAboutNavigation } from "./about.js";
// Browser startup configures the same controller before binding or opening it.
// Later configure calls still render, without replacing the active controller.
export function createAboutUi(host) {
    let about;
    const controller = () => about;
    function configureAboutUi(hooks) {
        about ??= createAboutNavigation({ ...hooks, ...host });
        about.renderContent();
    }
    return {
        configureAboutUi,
        openAboutSurface: (options) => controller().openAboutSurface(options),
        syncAboutNavigation: (view) => controller().syncAboutNavigation(view),
        bindAboutUi: () => controller().bind(),
    };
}
