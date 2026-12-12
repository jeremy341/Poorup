import { FinanceShell } from './FinanceControls';
import { Builder, Negotiation } from './FinancingBuilder';
import type {BuilderModel,NegotiationModel} from './FinancingBuilder';
import {Ledger,Missing} from './FinancingLedger';
import type {LedgerModel,MissingModel} from './FinancingLedger';
export type FinancePanelModel = {revision:number; title:string; shell:'builder'|'negotiate'|'deal'} & (
  {kind:'builder';data:BuilderModel}|{kind:'negotiate';data:NegotiationModel}|{kind:'ledger';data:LedgerModel}|{kind:'missing';data:MissingModel});
export function FinancePanel(m:FinancePanelModel) {
  return <FinanceShell title={m.title} view={m.shell}>{m.kind==='builder'?<Builder {...m.data}/>:m.kind==='negotiate'?<Negotiation {...m.data}/>:m.kind==='ledger'?<Ledger {...m.data}/>:<Missing {...m.data}/>}</FinanceShell>;
}
