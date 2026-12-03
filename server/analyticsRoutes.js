// Compatibility entry for typed admin analytics route registration.
import { buildAnalyticsBalance, buildAnalyticsDrilldown, buildAnalyticsSummary, setAnalyticsNoStoreHeaders } from './analyticsApi.js';
import { registerAnalyticsRoutes as registerTypedAnalyticsRoutes } from './typed/analyticsRoutes.js';

export function registerAnalyticsRoutes(app, dependencies) {
  return registerTypedAnalyticsRoutes(app, {
    ...dependencies, buildAnalyticsBalance, buildAnalyticsDrilldown, buildAnalyticsSummary, setAnalyticsNoStoreHeaders,
  });
}
