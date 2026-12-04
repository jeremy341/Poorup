
// GameState entry points for player-to-player contracts (loans and rent shares): thin wrappers over contractLogic.js,
// plus the collateral questions ("is this deed pledged?") that property and bankruptcy rules ask. Rules live in contractLogic.js.
import { playerContractSummary, processContracts, proposeContract, proposeEquityShareTransfer, counterContract, adjustContract, expireStaleContract, repayContract, respondContract, settleEquityShares } from './contractLogic.js';

import { contractPledgesTile } from './contractCollateral.js';
export { contractPledgesTile } from './contractCollateral.js';


import type { CollateralPlayer, CollateralTile } from './contractCollateral.js';
import type { BankLoan, LoanPlayer } from './loanLogic.js';

type ProposalGame = Parameters<typeof proposeContract>[0];
type LifecycleGame = Parameters<typeof processContracts>[0];
type SummaryGame = Parameters<typeof playerContractSummary>[0];
type ContractRecord = ProposalGame['playerContracts'][number];
type ContractTile = NonNullable<ReturnType<ProposalGame['getTile']>>;
type MaybeTile = ContractTile | null | undefined;
type LoanHolder = { bankLoan?: Pick<BankLoan, 'status' | 'collateralTileIndex'> | null };
type PropertyHolder = CollateralPlayer & Partial<Pick<LoanPlayer, 'properties'>>;
type Forward<T> = T extends (game: infer _Game, ...args: infer Args) => infer Result ? (...args: Args) => Result : never;

interface ContractMethods {
  playerContractById(contractId: unknown): ContractRecord | null;
  playerContractSummary: Forward<typeof playerContractSummary>;
  proposePlayerContract: Forward<typeof proposeContract>;
  proposeEquityShareTransfer: Forward<typeof proposeEquityShareTransfer>;
  counterPlayerContract: Forward<typeof counterContract>;
  adjustPlayerContract: Forward<typeof adjustContract>;
  respondPlayerContract: Forward<typeof respondContract>;
  expireStaleContract: Forward<typeof expireStaleContract>;
  repayPlayerContract: Forward<typeof repayContract>;
  processPlayerContracts: Forward<typeof processContracts>;
  settleEquityShares: Forward<typeof settleEquityShares>;
  isLoanCollateral(player: LoanHolder | null | undefined, tile: CollateralTile | null | undefined): boolean;
  isPlayerContractCollateral(player: CollateralPlayer | null | undefined, tile: CollateralTile | null | undefined): boolean;
  highestCollateralProperty(player: PropertyHolder | null | undefined): ContractTile | null;
  collateralEligibleTile(player: CollateralPlayer, tile: MaybeTile): tile is ContractTile;
}
type Game = ProposalGame & LifecycleGame & SummaryGame & ContractMethods;

export const gameContractApi: ContractMethods & ThisType<Game> = {
  playerContractById(contractId) {
    return this.playerContracts.find(contract => contract.id === contractId) || null;
  },

  playerContractSummary(viewerPlayerId = null) {
    return playerContractSummary(this, viewerPlayerId);
  },

  proposePlayerContract(socketId, offer = {}) {
    return proposeContract(this, socketId, offer);
  },

  proposeEquityShareTransfer(socketId, offer = {}) {
    return proposeEquityShareTransfer(this, socketId, offer);
  },

  counterPlayerContract(socketId, offer = {}) {
    return counterContract(this, socketId, offer);
  },

  adjustPlayerContract(socketId, offer = {}) {
    return adjustContract(this, socketId, offer);
  },

  respondPlayerContract(socketId, accept, requestId = null, contractId = null) {
    return respondContract(this, socketId, accept, requestId, contractId);
  },

  expireStaleContract(nowMs, ttlMs) {
    return expireStaleContract(this, nowMs, ttlMs);
  },

  repayPlayerContract(socketId, payload = {}) {
    return repayContract(this, socketId, payload);
  },

  processPlayerContracts() {
    processContracts(this);
  },

  settleEquityShares(tile, owner, amountPaid, payer = null) {
    settleEquityShares(this, tile, owner, amountPaid, payer);
  },

  // True when the tile backs the player's open bank loan.
  isLoanCollateral(player, tile) {
    const loanOpen = player?.bankLoan?.status === 'active' || player?.bankLoan?.status === 'due';
    return loanOpen && Number(player.bankLoan!.collateralTileIndex) === Number(tile?.index);
  },

  // True when the tile backs a loan or hybrid contract the player took out from another player.
  isPlayerContractCollateral(player, tile) {
    if (!player || !tile) return false;
    return this.playerContracts?.some(contract => contractPledgesTile(contract, player, tile)) || false;
  },

  // The most expensive deed the player could pledge for a bank loan.
  highestCollateralProperty(player) {
    if (!player?.properties) return null;
    const eligible = player.properties
      .map(index => this.getTile(index))
      .filter(tile => this.collateralEligibleTile(player, tile));
    return eligible.sort((a, b) => (b.price || 0) - (a.price || 0))[0] || null;
  },

  collateralEligibleTile(player, tile): tile is ContractTile {
    if (!tile) return false;
    if (tile.type !== 'property') return false;
    if (tile.mortgaged) return false;
    if (tile.houseCount > 0) return false;
    if (tile.equityShares?.length) return false;
    return !this.isPlayerContractCollateral(player, tile);
  }
};
