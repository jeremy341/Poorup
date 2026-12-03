// Browser composition for both checked Profile → History renderers.
import { esc } from "./clientDom.js";
import { state } from "./clientState.js";
import { hydrateSprites } from "../client-ts/clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "../public/clientRenderer.js";
import { formatHistoryDate, formatHistoryDateTime, formatHistoryMoney, formatSignedMoney } from "../public/clientHistoryFormat.js";
import { sparklineSVG } from "../public/clientChartRender.js";
import { mountChart, disposeChart, isChartMounted } from "../public/clientChartMount.js";
import { createProfileHistory } from "../client-v2/src/desktop/profileHistory.js";

export { ownParticipant } from "../client-v2/src/desktop/profileHistory.js";

export const {
  deedCount, profileHistoryToggleAccessibleName, safeId, ownParticipantResult, matchResult,
  formatDuration, placementLabel, historySummaryFields, historyPlayerRows, historyEconomyFields,
  historyEventList, netWorthRoundLabel, netWorthSeatSeries, profileHistoryRowHTML,
  syncHistoryChart, setProfileHistoryExpanded, selectProfileHistoryDetailTab, restoreOpenHistoryRows,
  profileHistorySummary, filterProfileHistory, profileHistoryCountLabel, historyPanelHTML,
  setProfileHistoryFilter, setAllProfileHistoryRowsExpanded, restoreHistoryFocus, renderProfileHistory,
  historyNetWorthChartSpec, ownerDetailsPanels, historyStat, ownerCashValue, ownerEndingCash,
  boardOf, hasHouseRules, historyChips, bindProfileHistoryControls,
} = createProfileHistory({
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
