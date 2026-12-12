// Supply the existing strategy policies to the strictly typed candidate implementation.
import { tradePairKey, tradePairCoolingOff } from './botTableMind.js';
import { contractReserve, tableObligationOpen } from './botContractPolicy.js';
import { BOT_TRADE_ASK_DEFAULT, createBotTradeCandidates } from './typed/botTradeCandidates.js';

export { BOT_TRADE_ASK_DEFAULT };
export const { canOfferTrade, tradeTiles, tradePartners, isDealPartner, collectGroupTradeCandidates, richTradeCandidate } =
  createBotTradeCandidates({ tradePairKey, tradePairCoolingOff, contractReserve, tableObligationOpen });
