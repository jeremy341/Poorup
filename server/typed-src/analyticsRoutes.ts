// Admin analytics JSON endpoints (summary, balance, drilldown). Each answers only to an admin account and is never cached.
import type { HttpRouter, RouteRequest, RouteResponse } from './httpRouteContracts.js';

type AnalyticsRequest = RouteRequest & { sessionCookie?: string };
type Account = { id: string };
type AnalyticsResult = { success: true } | { success: false; status: number };
type ReportInputs<M, R> = {
  rollup: R;
  registry: M;
  accountId: string | undefined;
  adminIds: readonly string[];
  query: Record<string, unknown> | undefined;
};
type Dependencies<M, R> = {
  requestAccount(req: AnalyticsRequest): Account | null;
  accountStore: { sessionAccount(token: string): Account | null };
  metrics: M;
  analyticsRollupStore: R;
  adminIds: readonly string[];
  buildAnalyticsSummary(registry: M, accountId: string | undefined, adminIds: readonly string[], range: unknown): AnalyticsResult;
  buildAnalyticsBalance(input: ReportInputs<M, R> & { includeStale: boolean }): AnalyticsResult;
  buildAnalyticsDrilldown(input: Omit<ReportInputs<M, R>, 'registry'>): AnalyticsResult;
  setAnalyticsNoStoreHeaders(response: RouteResponse): unknown;
};

export function registerAnalyticsRoutes<M, R>(app: HttpRouter<AnalyticsRequest>, {
  requestAccount, accountStore, metrics, analyticsRollupStore, adminIds,
  buildAnalyticsBalance, buildAnalyticsDrilldown, buildAnalyticsSummary, setAnalyticsNoStoreHeaders,
}: Dependencies<M, R>) {
  // An analytics call can be the first to trade a legacy bearer token for a cookie
  // session; the cookie must reach the caller or the token is spent for nothing.
  function analyticsAccount(req: AnalyticsRequest, res: RouteResponse) {
    const account = requestAccount(req) || accountStore.sessionAccount(req.get('x-poorup-session-token') || '');
    if (req.sessionCookie) res.setHeader('Set-Cookie', req.sessionCookie);
    return account;
  }
  app.get('/admin/analytics/summary', (req, res) => {
    const account = analyticsAccount(req, res);
    const result = buildAnalyticsSummary(metrics, account?.id, adminIds, req.query?.range);
    setAnalyticsNoStoreHeaders(res);
    return res.status(result.success ? 200 : result.status).json(result);
  });
  app.get('/admin/analytics/balance', (req, res) => {
    const account = analyticsAccount(req, res);
    const result = buildAnalyticsBalance({
      rollup: analyticsRollupStore,
      registry: metrics,
      accountId: account?.id,
      adminIds: adminIds,
      query: req.query,
      includeStale: req.query?.includeStale === 'true'
    });
    setAnalyticsNoStoreHeaders(res);
    return res.status(result.success ? 200 : result.status).json(result);
  });
  app.get('/admin/analytics/drilldown', (req, res) => {
    const account = analyticsAccount(req, res);
    const result = buildAnalyticsDrilldown({
      rollup: analyticsRollupStore,
      accountId: account?.id,
      adminIds: adminIds,
      query: req.query
    });
    setAnalyticsNoStoreHeaders(res);
    return res.status(result.success ? 200 : result.status).json(result);
  });
}
