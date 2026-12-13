// Presentation models only. The existing controllers still validate, price and submit every intent.
import {state} from './clientState.js';
import {playerFinanceEnabled, contractLabel, isRentShare, rentShareDisclosure} from './clientFinanceRules.js';
import {financingMyServerId} from './clientDealHost.js';
import {
  financingState as session, financingLoanErrors, financingAmountError, financingPropertyMissing,
  financingPropertyRequired, financingEquityDurationRounds, financingRecipientId, financingRecipients,
  financingPropertyOptions, financingRecipientCollateralDeeds, financingEligibleCollateralIndices,
  financingHasEligibleProperty, financingCollateralDeedEligible, financingSelectedContract, financingActiveContracts,
  financingContractRedacted, financingCureLine, financingRepayableContract, financingRepayProgress, financingContractDeed,
  financingOwnershipDeed, financingSharedDeeds, baseRentOf, financingHolderMeta, financingOwnerMeta, otherPlayers,
} from './clientFinancingState.js';
import {financingPreviewKicker, financingPreviewCopy, financingSendDisabled} from './clientFinancingPreview.js';
import {currentNegotiationContract, equityTransferShareLimit, negotiationOwnedPropertyOptions, negotiationSlip, negotiationValidationCopy} from './clientFinancingNegotiation.js';
import {financingActiveRights, financingActiveTermRows, financingDealTermRows, financingContractTitle, financingContractCopy,
  financingContractPartyName, financingDealShowsProgress, financingDealCapShares, financingOwnershipBuildingRights,
  financingOwnershipDurations} from './clientFinancingDeal.js';


import type { BuilderModel, NegotiationModel } from "../client-v2/src/FinancingBuilder";
import type { Pair } from "../client-v2/src/FinanceControls";
import type { LedgerModel, MissingModel, Ownership, Transfer } from "../client-v2/src/FinancingLedger";
import type { FinancePanelModel } from "../client-v2/src/FinancingPanel";
import type { FinanceContract, FinanceDeed, PendingFinanceContract } from "./clientFinanceTypes.js";

function builder(): BuilderModel {
  const d=session.previewDraft, mode=session.previewMode, errors=financingLoanErrors(), kicker=financingPreviewKicker();
  const slip=financingPropertyMissing() ? {kicker,title:'NO TERMS TO PREVIEW',copy:'The counterparty owns no eligible deeds. Pick another player to shape a deal.'}
    : mode==='loan' && Object.values(errors).some(Boolean) ? {copy:'Enter valid loan terms to preview the contract.'}
    : {kicker,...financingPreviewCopy()};
  return {mode: mode as BuilderModel["mode"], amount:d.amount, amountError:financingAmountError(), rate:d.loanRate, rateError:errors['finance-loan-rate'],
    duration:d.loanDuration, durationError:errors['finance-loan-duration'], share:d.equityShare, equityDuration:financingEquityDurationRounds(),
    recipient:{id:'finance-recipient',label:'Counterparty',value:financingRecipientId(),options:financingRecipients()},
    property:financingPropertyRequired()?{id:'finance-property',label:'Property (their deed)',value:d.propertyIndex,options:financingPropertyOptions()}:null,
    hasProperty:financingHasEligibleProperty(),deeds:financingRecipientCollateralDeeds() , selected:financingEligibleCollateralIndices(),slip,blocked:financingSendDisabled()};
}
function negotiation(c: PendingFinanceContract): NegotiationModel {
  const d=session.negotiationDraft, adjusting=session.negotiationAction==='adjust';
  const preview=negotiationSlip(c);
  const validation=negotiationValidationCopy(c);
  const deeds=negotiationOwnedPropertyOptions(c) ;
  const transfer=c.kind==='equity-transfer';
  return {adjusting,kind:c.kind,label:transfer?'Equity transfer':contractLabel(c),amount:d.amount,duration:d.durationRounds,rate:d.premiumRate,share:d.equityShare,
    transferShare:d.transferSharePct,transferPrice:d.transferPrice,transferMaxShare:transfer?equityTransferShareLimit(c):0,
    property:d.propertyIndex,deeds, collateral:deeds.filter(financingCollateralDeedEligible),selected:d.collateralTileIndices||[],disclosure:rentShareDisclosure(),
    blocked:Boolean(validation),slip:preview?{kicker:'COUNTER PREVIEW · TO '+((adjusting?c.toPlayerName:c.fromPlayerName)||'PLAYER'),title:preview.title,focal:preview.focal,
      metrics:preview.rows,copy:(preview.risk?preview.risk+' ':'')+'No cash moves until they accept.',note:'Negotiation is capped at two counters.'}:{copy:validation}};
}
function ownershipHolders(shares: ReturnType<typeof financingDealCapShares>): Ownership['holders'] {
  return shares.map(e=>{
    const h=financingHolderMeta(e.holderId);
    return {id:String(e.holderId),name:h.name,pct:Number(e.share||0),color:h.color,right:String(e.control||'passive').toUpperCase()+' · RENT + SALE SHARE'};
  });
}
function ownershipTransfersForShare(
  e: ReturnType<typeof financingDealCapShares>[number], tile: FinanceDeed, self: string,
  buyers: Transfer['buyers'], activeContracts: ReturnType<typeof financingActiveContracts>,
): Transfer[] {
  if (!e.contractId) return [];
  if (String(self)!==String(e.holderId)) return [];
  if (Number(e.rentShareVersion)===1) return [];
  if (isRentShare(activeContracts.find(c=>c.id===e.contractId))) return [];
  const available=Math.floor(Number(e.share)||0);
  if (available<5) return [];
  return [{id:e.contractId,available,name:tile.name,tile:tile.i,buyers}];
}
function ownershipTransfers(tile: FinanceDeed, shares: ReturnType<typeof financingDealCapShares>): readonly Transfer[] {
  const buyers=otherPlayers().map(p=>({value:p.serverId||p.id,label:p.name}));
  const self=financingMyServerId();
  const activeContracts=financingActiveContracts();
  if(!self)return [];
  if(!buyers.length)return [];
  if(!playerFinanceEnabled(state.settings))return [];
  return shares.flatMap(e=>ownershipTransfersForShare(e,tile,self,buyers,activeContracts));
}
function ownership(tile: FinanceDeed | null): Ownership | null {
  const shares=financingDealCapShares(tile);
  if(!tile || !shares.length)return null;
  const own=financingOwnerMeta(tile),pct=Math.max(0,100-shares.reduce((sum,e)=>sum+Number(e.share||0),0));
  const holders=ownershipHolders(shares);
  const owner={id:'owner',name:own.name,pct,color:own.color,right:'CONTROL + RENT'};
  const transfers=ownershipTransfers(tile,shares);
  return {owner,holders,transfers,rent:baseRentOf(tile),control:financingOwnershipBuildingRights(shares),
    split:[owner,...holders].map(s=>s.pct+'%').join(' / '),duration:financingOwnershipDurations(shares),
    deeds:financingSharedDeeds().map(d=>({value:d.i,label:d.name}))};
}
function ledgerFigure(c: FinanceContract, equity: boolean) {
  return equity?Number(c.equityShare||0)+'%':'$'+Number(c.remaining||0).toLocaleString();
}
const LEDGER_FIGURE_LABELS = {
  loan: { active: 'Balance remaining', nonActive: 'BALANCE LEFT' },
  legacyEquity: { active: 'Legacy economic share', nonActive: 'LEGACY EQUITY SHARE' },
  rentShare: { active: 'Rent share', nonActive: 'RENT SHARE' },
} as const;

interface LedgerState {
  active: boolean;
  equity: boolean;
  rent: boolean;
}

function ledgerFigureLabel({ active, equity, rent }: LedgerState) {
  const category = !equity ? 'loan' : rent ? 'rentShare' : 'legacyEquity';
  return LEDGER_FIGURE_LABELS[category][active ? 'active' : 'nonActive'];
}
function ledgerTerms(c: FinanceContract, active: boolean): readonly Pair[] {
  return active?financingActiveTermRows(c):financingDealTermRows(c);
}
function ledgerRights(c: FinanceContract, active: boolean): Pair {
  return active?financingActiveRights(c):['',financingContractCopy(c)];
}
function ledgerOwnership(c: FinanceContract, { active, equity, rent }: LedgerState): Ownership | null {
  if(!active)return ownership(financingOwnershipDeed());
  if(equity&&!rent)return ownership(financingContractDeed(c));
  return null;
}
function ledger(c: FinanceContract): LedgerModel {
  const flags = { active: c.status === 'active', equity: c.kind === 'equity', rent: isRentShare(c) };
  const { active, equity } = flags;
  const names: Pair=[financingContractPartyName(c,'from'),financingContractPartyName(c,'to')];
  return {id:c.id,kind:c.kind||'loan',status:c.status||'active',enabled:playerFinanceEnabled(state.settings),title:financingContractTitle(c),
    cure:financingCureLine(c),parties:names,figure:ledgerFigure(c,equity),figLabel:ledgerFigureLabel(flags),
    terms:ledgerTerms(c,active),rights:ledgerRights(c,active),
    canPay:(!active||!equity)&&financingRepayableContract(c), max:Math.max(1,Math.floor(Number(c.remaining)||1)),
    paymentStatus:session.repayStatus?.contractId===c.id?session.repayStatus.text:'',
    progress:financingDealShowsProgress(c)?financingRepayProgress(c):null,
    ownership:ledgerOwnership(c, flags)};
}
function missing(): MissingModel {
  const active=financingActiveContracts();
  return {enabled:playerFinanceEnabled(state.settings),contracts:active.map(c=>({
    value:c.id,label:contractLabel(c).toUpperCase()+' · '+(c.fromPlayerName||'PLAYER')+' → '+(c.toPlayerName||'PLAYER'),
  }))};
}
function negotiationPanel(revision: number, mode: string | undefined): FinancePanelModel {
  const c = currentNegotiationContract();
  return { revision, shell: 'negotiate', title: 'Negotiate a ' + (mode || 'CONTRACT') + ' deal',
    ...(c ? { kind: 'negotiate', data: negotiation(c) } : { kind: 'missing', data: missing() }) };
}

function dealPanel(revision: number): FinancePanelModel {
  const c = financingSelectedContract();
  const title = (c ? contractLabel(c).toUpperCase() : 'CONTRACT') + ' contract';
  return { revision, shell: 'deal', title,
    ...(c && !financingContractRedacted(c) ? { kind: 'ledger', data: ledger(c) } : { kind: 'missing', data: missing() }) };
}

export function financeSurfaceModel(revision: number): FinancePanelModel {
  const mode={loan:'LOAN',equity:'RENT SHARE',hybrid:'LEGACY CONVERTIBLE NOTE','equity-transfer':'EQUITY TRANSFER'}[session.previewMode];
  if (session.view === 'negotiate') return negotiationPanel(revision, mode);
  if (session.view === 'deal') return dealPanel(revision);
  return {revision,shell:'builder',title:'Shape a '+(mode||'LOAN')+' deal',kind:'builder',data:builder()};
}
