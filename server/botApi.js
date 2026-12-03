// Runtime compatibility: supply the existing strategy and domain collaborators to the strict bot mixin.
import { settlementDiscount } from './loanLogic.js';
import { marketExpansionCandidatesFor } from './botMarketCandidates.js';
import { JAIL_FINE } from './gameData.js';
import { unmortgageCostFor } from './propertyRules.js';
import { developmentStage, groupGainToThree } from './botDevelopmentForecast.js';
import { coalitionAgainst } from './botTableMind.js';
import { tableBrain } from './botTableBrain.js';
import { seatOf } from './botStrategicContext.js';
import { contractReserve } from './botContractPolicy.js';
import { buildDecisionTraceRecord } from './botDecisionTrace.js';
import { BOT_TRADE_ASK_DEFAULT, canOfferTrade, collectGroupTradeCandidates, richTradeCandidate, tradePartners, tradeTiles } from './botTradeCandidates.js';
import { canProposeContracts, collectContractCandidates, contractTargets } from './botContractOffers.js';
import { engineTableObligationPending, marketBuyCandidates, marketSellCandidates, marketTradingOpen } from './botMarketOrders.js';
import { createBotApi } from './typed/botApi.js';

export const { botApi, jailStayBeatsExit } = createBotApi({
  settlementDiscount, marketExpansionCandidatesFor, JAIL_FINE, unmortgageCostFor, developmentStage,
  groupGainToThree, coalitionAgainst, tableBrain, seatOf, contractReserve,
  buildDecisionTraceRecord, BOT_TRADE_ASK_DEFAULT, canOfferTrade, collectGroupTradeCandidates, richTradeCandidate,
  tradePartners, tradeTiles, canProposeContracts, collectContractCandidates, contractTargets,
  engineTableObligationPending, marketBuyCandidates, marketSellCandidates, marketTradingOpen,
});
