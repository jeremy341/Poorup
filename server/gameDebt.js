// The GameState debt mixin composes the typed bank-loan and pending-payment authorities.
import { bankLoanApi } from './typed/loanLogic.js';
import { pendingPaymentApi } from './typed/pendingPaymentApi.js';

export const gameDebtApi = { ...bankLoanApi, ...pendingPaymentApi };
