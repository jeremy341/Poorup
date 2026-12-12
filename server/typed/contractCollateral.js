function activeCollateralContract(contract) {
    const supportedKind = ['loan', 'hybrid'].includes(contract.kind);
    const activeStatus = ['active', 'due'].includes(contract.status);
    return supportedKind && activeStatus;
}
function contractCollateralIndices(contract) {
    const indices = contract.collateralTileIndices;
    if (Array.isArray(indices) && indices.length)
        return indices;
    return [contract.collateralTileIndex];
}
export function contractPledgesTile(contract, player, tile) {
    if (!activeCollateralContract(contract))
        return false;
    if (contract.toPlayerId !== player.id)
        return false;
    if (contract.kind === 'hybrid' && Number(contract.propertyIndex) === Number(tile.index))
        return true;
    return contractCollateralIndices(contract).some(index => index != null && Number(index) === Number(tile.index));
}
