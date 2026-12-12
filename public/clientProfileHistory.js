// Generated from client-entry/clientProfileHistory.ts. Run npm run build:typed-clients.
// Browser composition for both checked Profile → History renderers.
import { esc } from "./clientDom.js";
import { state } from "./clientState.js";
import { hydrateSprites } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { formatHistoryDate, formatHistoryDateTime, formatHistoryMoney, formatSignedMoney } from "./clientHistoryFormat.js";
import { sparklineSVG } from "./clientChartRender.js";
import { mountChart, disposeChart, isChartMounted } from "./clientChartMount.js";
import { createProfileHistory } from "./typed-client/desktop/profileHistory.js";
export { ownParticipant } from "./typed-client/desktop/profileHistory.js";
export const { deedCount, profileHistoryToggleAccessibleName, safeId, ownParticipantResult, matchResult, formatDuration, placementLabel, historySummaryFields, historyPlayerRows, historyEconomyFields, historyEventList, netWorthRoundLabel, netWorthSeatSeries, profileHistoryRowHTML, syncHistoryChart, setProfileHistoryExpanded, selectProfileHistoryDetailTab, restoreOpenHistoryRows, profileHistorySummary, filterProfileHistory, profileHistoryCountLabel, historyPanelHTML, setProfileHistoryFilter, setAllProfileHistoryRowsExpanded, restoreHistoryFocus, renderProfileHistory, historyNetWorthChartSpec, ownerDetailsPanels, historyStat, ownerCashValue, ownerEndingCash, boardOf, hasHouseRules, historyChips, bindProfileHistoryControls, } = createProfileHistory({
    state,
    getDocument: () => document,
    escape: esc,
    hydrateSprites,
    hasClientRenderer,
    renderClientSlot,
    formatHistoryDate,
    formatHistoryDateTime,
    formatHistoryMoney,
    formatSignedMoney,
    sparklineSVG,
    mountChart,
    disposeChart,
    isChartMounted,
});
