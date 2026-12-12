// Collateral checks are pure and shared by game authority and contract guards.
export interface CollateralContract {
  id?: string | number | null; kind: string; status: string; toPlayerId?: string | number | null;
  propertyIndex?: unknown; collateralTileIndices?: unknown[] | null; collateralTileIndex?: unknown;
  equityShare?: unknown; conversionShare?: unknown;
}
export interface CollateralPlayer { id: string | number | null }
export interface CollateralTile { index?: unknown }
function activeCollateralContract(contract: CollateralContract): boolean {
  const supportedKind = ['loan', 'hybrid'].includes(contract.kind);
  const activeStatus = ['active', 'due'].includes(contract.status);
  return supportedKind && activeStatus;
}
function contractCollateralIndices(contract: CollateralContract): unknown[] {
  const indices = contract.collateralTileIndices;
  if (Array.isArray(indices) && indices.length) return indices;
  return [contract.collateralTileIndex];
}
export function contractPledgesTile(contract: CollateralContract, player: CollateralPlayer, tile: CollateralTile): boolean {
  if (!activeCollateralContract(contract)) return false;
  if (contract.toPlayerId !== player.id) return false;
  if (contract.kind === 'hybrid' && Number(contract.propertyIndex) === Number(tile.index)) return true;
  return contractCollateralIndices(contract).some(index => index != null && Number(index) === Number(tile.index));
}
