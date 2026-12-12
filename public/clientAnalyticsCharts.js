// Generated from client-entry/clientAnalyticsCharts.ts. Run npm run build:typed-clients.
import { STANDARD_TILES, METRO_TILES } from "./clientBoardData.js";
import { createAnalyticsCharts } from "./typed-client/desktop/analyticsCharts.js";
export { CHART_COLORS } from "./typed-client/desktop/analyticsCharts.js";
export const { renderAnalyticsChart, renderBoardMetricMap, disposeAnalyticsChart } = createAnalyticsCharts({
    boardTiles: variant => variant === 'metro-52' ? METRO_TILES : STANDARD_TILES,
});
