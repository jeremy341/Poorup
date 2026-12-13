// Round-by-round contract processing: loan due dates and defaults (with collateral seizure), hybrid conversion, equity expiry,
// and the rent-share payouts equity holders receive.
import { usesCollateralCredit } from './collateralSettlement.js';
import { isRentShareContract } from './rentShareRules.js';
import { announceLoanDue, canRecordDefaultClaim, equitySharePayable, handlePlayerLoanDefault } from './bankruptcyLogic.js';
import { equityCapReached, isEquityEligibleProperty, settleRecipientParkedDebt } from './contractGuards.js';
function equityContractExpired(game, contract) {
    if (contract.kind !== 'equity')
        return false;
    if (contract.status !== 'active')
        return false;
    if (!contract.expiresRound)
        return false;
    return game.roundNumber >= contract.expiresRound;
}
export function expireEquityContract(game, contract) {
    if (!equityContractExpired(game, contract))
        return false;
    const property = game.getTile(contract.propertyIndex);
    if (property) {
        const shares = Array.isArray(property.equityShares) ? property.equityShares : [];
        const entry = shares.find(item => item.contractId === contract.id);
        // A carried unpaidRentShare is real money the holder earned but the owner
        // could not pay. On expiry the share is stripped, so settle it explicitly
        // as a written-off line item: silently dropping it would strand the
        // balance with no record.
        const carried = Math.max(0, Math.floor(Number(contract.unpaidRentShare) || 0));
        if (carried > 0) {
            const holder = entry ? game.getPlayerById(entry.holderId) : null;
            game.feedMessage(`${holder ? holder.nickname : 'A shareholder'}'s rent share on ${property.name || 'a property'} expired with $${carried} unpaid — written off.`);
            contract.unpaidRentShare = 0;
        }
        property.equityShares = shares.filter(item => item.contractId !== contract.id);
    }
    contract.status = 'expired';
    return true;
}
function handleDueLoanContract(game, contract) {
    if (game.roundNumber <= contract.cureRound)
        return;
    defaultPlayerLoanWithBasket(game, contract);
}
function defaultPlayerLoanWithBasket(game, contract, options = {}) {
    if (usesCollateralCredit(contract)) {
        handlePlayerLoanDefault(game, contract, options);
        return;
    }
    // A default without a recovery claim would seize collateral and close the loan with nothing for the lender to collect. When the
    // claim ledger is full, change nothing and leave the contract due; the next round retries once a slot frees up.
    if (!canRecordDefaultClaim(game, contract))
        return;
    const borrower = game.getPlayerById(contract.toPlayerId);
    const lender = game.getPlayerById(contract.fromPlayerId);
    const indices = defaultCollateralIndices(contract);
    defaultPlayerLoanBalance(game, contract, options);
    seizeDefaultCollateral(game, borrower, lender, indices);
    recordCollateralLoss(borrower, indices);
    recordDefaultClaimCollateral(game, contract, indices);
}
export function defaultCollateralIndices(contract) {
    if (Array.isArray(contract.collateralTileIndices) && contract.collateralTileIndices.length)
        return contract.collateralTileIndices;
    if (contract.collateralTileIndex == null)
        return [];
    return [contract.collateralTileIndex];
}
function defaultPlayerLoanBalance(game, contract, options) {
    const first = contract.collateralTileIndex;
    contract.collateralTileIndex = null;
    handlePlayerLoanDefault(game, contract, options);
    contract.collateralTileIndex = first;
}
function seizeDefaultCollateral(game, borrower, lender, indices) {
    if (!borrower)
        return;
    if (borrower.bankrupt)
        return;
    if (!lender)
        return;
    for (const index of indices) {
        const deed = game.getTile(Number(index));
        if (deed?.ownerId === borrower.id)
            game.applyPropertyOwnershipChange(borrower, lender, deed);
    }
}
function recordCollateralLoss(borrower, indices) {
    if (!borrower)
        return;
    if (!indices.length)
        return;
    borrower.collateralLost = true;
}
function recordDefaultClaimCollateral(game, contract, indices) {
    contract.collateralTileIndices = indices.slice();
    contract.unsecuredDefault = indices.length === 0;
    const claim = (game.defaultClaims || []).find(entry => entry.contractId === contract.id);
    if (!claim)
        return;
    claim.collateralTileIndex = indices[0] ?? null;
    claim.collateralTileIndices = indices.slice();
}
function handleActiveLoanContract(game, contract) {
    if (game.roundNumber < contract.dueRound)
        return;
    contract.status = 'due';
    const borrower = game.getPlayerById(contract.toPlayerId);
    if (borrower)
        announceLoanDue(game, contract, borrower);
}
function advanceLoanContract(game, contract) {
    if (contract.kind !== 'loan')
        return;
    if (contract.status === 'active') {
        handleActiveLoanContract(game, contract);
        return;
    }
    if (contract.status === 'due')
        handleDueLoanContract(game, contract);
}
function hybridConversionEligible(game, contract) {
    const borrower = game.getPlayerById(contract.toPlayerId);
    if (!borrower)
        return false;
    const property = game.getTile(contract.propertyIndex);
    if (!property || !isEquityEligibleProperty(game, property, borrower.id, contract.id))
        return false;
    return !equityCapReached(property, contract.conversionShare, game, contract.id);
}
function recordHybridConversion(game, contract, lender) {
    // The synchronous eligibility check confirmed this conversion deed.
    const property = game.getTile(contract.propertyIndex);
    const holders = Array.isArray(property.equityShares) ? property.equityShares : [];
    property.equityShares = [...holders, {
            holderId: lender.id,
            share: contract.conversionShare,
            contractId: contract.id,
            control: 'passive'
        }];
}
// A hybrid note converts instead of seizing: past the cure turn the lender takes the agreed equity share and interest stops.
// If the conversion target is gone (sold, mortgaged, built on, or full), the note falls back to the plain loan-default path.
function convertHybridContract(game, contract) {
    if (!hybridConversionEligible(game, contract)) {
        defaultPlayerLoanWithBasket(game, contract, { reason: 'conversion-unavailable' });
        return;
    }
    const lender = game.getPlayerById(contract.fromPlayerId);
    if (!lender) {
        defaultPlayerLoanWithBasket(game, contract, { reason: 'conversion-lender-unavailable' });
        return;
    }
    const borrower = game.getPlayerById(contract.toPlayerId);
    recordHybridConversion(game, contract, lender);
    contract.status = 'converted';
    contract.convertedRound = game.roundNumber;
    game.feedMessage((lender?.nickname || 'PLAYER') + ' converted a hybrid note into ' + contract.conversionShare + '% equity from ' + (borrower?.nickname || 'PLAYER') + '.');
}
function handleDueHybridContract(game, contract) {
    if (game.roundNumber <= contract.cureRound)
        return;
    convertHybridContract(game, contract);
}
function advanceHybridContract(game, contract) {
    if (contract.status === 'active') {
        handleActiveLoanContract(game, contract);
        return;
    }
    if (contract.status === 'due')
        handleDueHybridContract(game, contract);
}
function processContract(game, contract) {
    if (expireEquityContract(game, contract))
        return;
    if (contract.kind === 'hybrid') {
        advanceHybridContract(game, contract);
        return;
    }
    advanceLoanContract(game, contract);
}
export function processContracts(game) {
    game.playerContracts.forEach(contract => processContract(game, contract));
}
function expireRentShareContractsOnTile(game, tile) {
    for (const contract of game.playerContracts || []) {
        if (isRentShareContract(contract) && Number(contract.propertyIndex) === Number(tile?.index))
            expireEquityContract(game, contract);
    }
}
function settleEquityShareEntries(game, owner, shares, amountPaid, payer) {
    let unallocated = 100;
    const paid = [];
    for (const share of shares) {
        const payable = equitySharePayable(game, share);
        if (!payable)
            continue;
        const sharePct = Math.min(payable.sharePct, Math.max(0, unallocated));
        if (sharePct <= 0)
            continue;
        unallocated -= sharePct;
        const holder = settleEquityPayout({ game, owner, share, amountPaid, payer, effectiveSharePct: sharePct });
        if (holder)
            paid.push(holder);
    }
    return paid;
}
export function settleEquityShares(game, tile, owner, amountPaid, payer = null) {
    // Expiry takes effect at the recorded round even before the round sweep runs.
    expireRentShareContractsOnTile(game, tile);
    if (!Array.isArray(tile?.equityShares) || !tile.equityShares.length)
        return;
    if (!owner || owner.bankrupt || amountPaid <= 0)
        return;
    // The shares of one deed can never add up to more than 100% of its rent: a stale or hand-edited tile would otherwise pay out
    // more than was collected. Each entry is paid from the rent still unallocated, so one deed's payouts never exceed its rent.
    const paid = settleEquityShareEntries(game, owner, tile.equityShares, amountPaid, payer);
    // The parked-debt retry waits until the loop is over: settling it from
    // inside the loop would re-enter settlePendingEquityShares and pay the
    // same shares twice for one rent.
    paid.forEach(holder => settleRecipientParkedDebt(game, holder));
}
function creditEquityPayout(game, owner, holder, payer, payout) {
    if (payer && typeof game.creditRentTo === 'function') {
        game.creditRentTo(holder, payer, payout);
    }
    else {
        // No identified payer (a direct internal settle): still book the rent so
        // the holder is not scored at zero, just without the payer bookkeeping.
        holder.cash += payout;
        holder.rentCollected = (holder.rentCollected || 0) + payout;
    }
    owner.rentCollected = Math.max(0, (owner.rentCollected || 0) - payout);
}
function updateEquityPayoutCarry(contract, owed, payout) {
    const stillOwed = owed - payout;
    if (stillOwed > 0)
        contract.unpaidRentShare = stillOwed;
    else if (contract.unpaidRentShare)
        contract.unpaidRentShare = 0;
}
function settleEquityPayout({ game, owner, share, amountPaid, payer, effectiveSharePct = null }) {
    const payable = equitySharePayable(game, share);
    if (!payable)
        return null;
    const sharePct = effectiveSharePct == null ? payable.sharePct : effectiveSharePct;
    const carried = Math.max(0, Math.floor(Number(payable.contract.unpaidRentShare) || 0));
    const earned = Math.max(0, Math.floor(amountPaid * (sharePct / 100)));
    const owed = carried + earned;
    const payout = Math.min(Math.max(0, owner.cash), owed);
    if (payout > 0) {
        owner.cash -= payout;
        creditEquityPayout(game, owner, payable.holder, payer, payout);
        payable.contract.rentCollected = (payable.contract.rentCollected || 0) + payout;
    }
    updateEquityPayoutCarry(payable.contract, owed, payout);
    return payout > 0 ? payable.holder : null;
}
