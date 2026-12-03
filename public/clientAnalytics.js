// Generated from client-entry/clientAnalytics.ts. Run npm run build:typed-clients.
import { renderClientSlot } from "./clientRenderer.js";
import { state } from "./clientState.js";
import { renderAnalyticsChart, disposeAnalyticsChart } from "./clientAnalyticsCharts.js";
import { createAdminOpsController } from "./clientAdminConsole.js";
import { analyticsElement, createAnalyticsReportView } from "./typed-client/desktop/analyticsReportView.js";
import { createAnalyticsReportController } from "./typed-client/desktop/analyticsReportController.js";
import { isAnalyticsPath } from "./typed-client/desktop/analyticsViewModel.js";
export { normalizeAnalyticsQuery, normalizeAnalyticsSnapshot, metricValue, isAnalyticsPath, MIN_COHORT, ALLOWED_METRICS, METRIC_LABELS } from "./typed-client/desktop/analyticsViewModel.js";
export { ANALYTICS_TABS } from "./typed-client/desktop/analyticsCatalog.js";
export { ANALYTICS_PANEL_DESCRIPTORS } from "./typed-client/desktop/analyticsReportView.js";
const view = createAnalyticsReportView({ renderChart: renderAnalyticsChart, disposeChart: disposeAnalyticsChart });
export const renderAnalyticsSnapshot = view.renderSnapshot;
export function createAnalyticsController(options) {
    return createAnalyticsReportController({
        view,
        createAdminOps: createAdminOpsController,
        getSessionToken: () => state.account?.sessionToken,
    }, options);
}
let analyticsController = null;
export function initAnalytics() {
    if (!isAnalyticsPath(globalThis.window?.location?.pathname))
        return false;
    const view = analyticsElement('#view-admin-analytics');
    if (!view)
        return false;
    if (!renderClientSlot('desktopView', document.body, 'analytics')) {
        document.querySelectorAll?.('.view').forEach(candidate => candidate.classList.toggle('is-hidden', candidate !== view));
        view.classList.remove('is-hidden');
    }
    analyticsController?.destroy();
    analyticsController = createAnalyticsController();
    analyticsController.activate();
    return true;
}
