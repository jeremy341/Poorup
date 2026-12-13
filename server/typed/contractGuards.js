// Guards shared by the contract proposal, lifecycle and summary modules: live statuses, parked-debt retry, and equity eligibility.
import { contractPledgesTile } from './contractCollateral.js';
export const ACTIVE_CONTRACT_STATUSES = ['active', 'due'];
// A cash inflow can be the missing piece of the recipient's own parked debt: the seat was gated on a claim it could not cover,
// and the incoming cash may cover it now. Every contract cash inflow (transfer price, loan repayment, equity rent share)
// retries that claim here, as the rent, trade and bankruptcy paths do.
export function settleRecipientParkedDebt(game, recipient) {
    if (!recipient)
        return;
    if (game.pendingPayment?.playerId !== recipient.id)
        return;
    if (typeof game.settleCreditorParkedDebt === 'function') {
        game.settleCreditorParkedDebt(recipient);
        return;
    }
    if (typeof game.trySettlePendingPayment === 'function')
        game.trySettlePendingPayment();
}
function pledgedInBasket(contract, property) {
    const basket = Array.isArray(contract.collateralTileIndices) && contract.collateralTileIndices.length
        ? contract.collateralTileIndices
        : [contract.collateralTileIndex];
    return basket.some(index => index != null && Number(index) === Number(property.index));
}
function isConversionTarget(contract, property) {
    return contract.kind === 'hybrid' && contract.status === 'active' && Number(contract.propertyIndex) === Number(property.index);
}
// A deed pledged as live bank-loan or contract collateral is encumbered, whatever its raw fields say. Both checks share
// propertyRules.tileEncumbered with the trade and mortgage surface. ignoredContractId excludes a contract's pledge of its own conversion target:
// a due hybrid encumbers the tile it converts into, while an active one stays open to equity proposals until the 100% capacity rule applies.
export function pledgeBlocksEquityEligibility(contract, owner, property) {
    if (!contractPledgesTile(contract, owner, property))
        return false;
    if (isConversionTarget(contract, property)) {
        // Only the conversion target is exempt. A deed the same note also pledges in
        // its collateral basket is encumbered like any other pledged deed.
        return pledgedInBasket(contract, property);
    }
    return true;
}
function ownsAvailableDeed(property, ownerId) {
    return property.type === 'property' && property.ownerId === ownerId && !property.mortgaged;
}
export function isEquityEligibleProperty(game, property, ownerId, ignoredContractId = null) {
    if (!property || !ownsAvailableDeed(property, ownerId))
        return false;
    const owner = game.getPlayerById(ownerId);
    if (game.isLoanCollateral(owner, property))
        return false;
    const pledgedElsewhere = (game.playerContracts || []).some(contract => contract.id !== ignoredContractId && pledgeBlocksEquityEligibility(contract, owner, property));
    if (pledgedElsewhere)
        return false;
    return !(property.houseCount > 0);
}
function recordedShare(entry) {
    const value = Number(entry?.share);
    return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
}
function shareOnDeed(contract, property) {
    if (Number(contract.propertyIndex) !== Number(property.index))
        return 0;
    if (!['equity', 'hybrid'].includes(contract.kind))
        return 0;
    return Number(contract.equityShare || contract.conversionShare) || 0;
}
function materializedEquityShareTotals(property) {
    const shares = Array.isArray(property.equityShares) ? property.equityShares : [];
    const ids = new Set(shares.map(entry => entry?.contractId).filter((id) => Boolean(id)));
    const total = shares.reduce((sum, entry) => sum + recordedShare(entry), 0);
    return { ids, total };
}
function pendingEquityShare(game, property, ignoredContractId) {
    const pending = game?.pendingPlayerContract;
    if (!pending)
        return 0;
    if (pending.id === ignoredContractId)
        return 0;
    return shareOnDeed(pending, property);
}
function unmaterializedContractEquityShare(game, property, ignoredContractId, materializedIds) {
    return (game?.playerContracts || []).reduce((sum, contract) => {
        if (contract.id === ignoredContractId || (contract.id != null && materializedIds.has(contract.id)))
            return sum;
        if (!['active', 'due', 'converted'].includes(contract.status))
            return sum;
        return sum + shareOnDeed(contract, property);
    }, 0);
}
export function equityCapReached(property, share, game = null, ignoredContractId = null) {
    const materialized = materializedEquityShareTotals(property);
    const pending = pendingEquityShare(game, property, ignoredContractId);
    const contracts = unmaterializedContractEquityShare(game, property, ignoredContractId, materialized.ids);
    return materialized.total + pending + contracts + share > 100;
}
