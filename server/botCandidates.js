// Supply the existing auction and contract policies to the strictly typed candidate implementation.
import { groupTiles, ownedCount } from './botAuctionPolicy.js';
import {
  BORROW_MAX_PREMIUM_PERCENT, BORROW_MIN_ROUNDS, LEND_MAX_PRINCIPAL, LEND_MAX_ROUNDS,
  LEND_MIN_PREMIUM_PERCENT, borrowerAcceptsContract, contractReserve, lenderAcceptsCounter, tableObligationOpen,
} from './botContractPolicy.js';
import { createBotCandidates } from './typed/botCandidates.js';

export { contractResponderId } from './contractLogic.js';
export { auctionWillingness } from './botAuctionPolicy.js';

export const {
  findPendingCounterpart, declineForCheapAuction, debtMortgageCandidates, debtSellCandidates,
  tradeCounterBlocked, counterTradeOfferOutcome, counterTradeOffer, counterContractOffer,
} = createBotCandidates({
  groupTiles, ownedCount, BORROW_MAX_PREMIUM_PERCENT, BORROW_MIN_ROUNDS, LEND_MAX_PRINCIPAL,
  LEND_MAX_ROUNDS, LEND_MIN_PREMIUM_PERCENT, borrowerAcceptsContract, contractReserve,
  lenderAcceptsCounter, tableObligationOpen,
});
