import type { createBotTradeCandidates } from './typed-src/botTradeCandidates.js';
export { BOT_TRADE_ASK_DEFAULT } from './typed-src/botTradeCandidates.js';
type Candidates = ReturnType<typeof createBotTradeCandidates>;
export const canOfferTrade: Candidates['canOfferTrade'];
export const tradeTiles: Candidates['tradeTiles'];
export const tradePartners: Candidates['tradePartners'];
export const isDealPartner: Candidates['isDealPartner'];
export const collectGroupTradeCandidates: Candidates['collectGroupTradeCandidates'];
export const richTradeCandidate: Candidates['richTradeCandidate'];
