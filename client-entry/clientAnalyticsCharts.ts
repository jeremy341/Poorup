import { STANDARD_TILES, METRO_TILES } from '../public/clientBoardData.js';
import { createAnalyticsCharts } from '../client-v2/src/desktop/analyticsCharts.js';

export { CHART_COLORS } from '../client-v2/src/desktop/analyticsCharts.js';

export const { renderAnalyticsChart, renderBoardMetricMap, disposeAnalyticsChart } = createAnalyticsCharts({
  boardTiles: variant => variant === 'metro-52' ? METRO_TILES : STANDARD_TILES,
});
