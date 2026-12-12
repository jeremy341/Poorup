import { renderClientSlot } from '../public/clientRenderer.js';
import { state } from './clientState.js';
import { renderAnalyticsChart, disposeAnalyticsChart } from './clientAnalyticsCharts.js';
import { createAdminOpsController } from '../client-ts/clientAdminConsole.js';
import { analyticsElement, createAnalyticsReportView } from '../client-v2/src/desktop/analyticsReportView.js';
import { createAnalyticsReportController } from '../client-v2/src/desktop/analyticsReportController.js';
import { isAnalyticsPath } from '../client-v2/src/desktop/analyticsViewModel.js';

export { normalizeAnalyticsQuery, normalizeAnalyticsSnapshot, metricValue, isAnalyticsPath, MIN_COHORT, ALLOWED_METRICS, METRIC_LABELS } from '../client-v2/src/desktop/analyticsViewModel.js';
export { ANALYTICS_TABS } from '../client-v2/src/desktop/analyticsCatalog.js';
export { ANALYTICS_PANEL_DESCRIPTORS } from '../client-v2/src/desktop/analyticsReportView.js';

const view = createAnalyticsReportView({ renderChart: renderAnalyticsChart, disposeChart: disposeAnalyticsChart });
export const renderAnalyticsSnapshot = view.renderSnapshot;

export function createAnalyticsController(options?: Parameters<typeof createAnalyticsReportController>[1]) {
  return createAnalyticsReportController({
    view,
    createAdminOps: createAdminOpsController,
    getSessionToken: () => state.account?.sessionToken,
  }, options);
}

let analyticsController: ReturnType<typeof createAnalyticsController> | null = null;
export function initAnalytics() {
  if (!isAnalyticsPath(globalThis.window?.location?.pathname)) return false;
  const view = analyticsElement('#view-admin-analytics'); if (!view) return false;
  if (!renderClientSlot('desktopView', document.body, 'analytics')) {
    document.querySelectorAll?.('.view').forEach(candidate => candidate.classList.toggle('is-hidden', candidate !== view));
    view.classList.remove('is-hidden');
  }
  analyticsController?.destroy(); analyticsController = createAnalyticsController();
  analyticsController.activate(); return true;
}
