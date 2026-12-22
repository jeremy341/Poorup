import { Close } from './FinanceControls';
export interface ContractAction {action:string;label:string;primary?:boolean;reason?:string}
export interface PlayerContractOfferModel { title:string;status:string;terms:readonly string[];notice:string;disclosure:string;actions:readonly ContractAction[];onAction:(action:string,el:HTMLButtonElement)=>void;onClose:()=>void}
export function DealActions({actions,onAction}:Pick<PlayerContractOfferModel,'actions'|'onAction'>) {
  return <div className="deal-detail-actions">{actions.map(b=><button key={b.action} className={b.primary?'cta-red':'btn-dark'} type="button" data-deal-action={b.action} disabled={Boolean(b.reason)} aria-describedby={b.reason?'deal-unavailable-reason':undefined} title={b.reason||undefined} onClick={e=>onAction(b.action,e.currentTarget)}><span className={b.primary?'cta-text cta-text-sm':'t-label f11'}>{b.label}</span></button>)}</div>;
}
export function PlayerContractOffer(m:PlayerContractOfferModel) {
  return <div className="deal-detail-body"><div className="deal-detail-head"><div className="deal-detail-title-wrap"><img className="deal-detail-mark" src="/assets/negotiation.svg" alt="" aria-hidden="true"/><div><span className="t-micro g400">{m.status}</span><h2 className="t-section g100" id="deal-detail-title">{m.title}</h2></div></div><Close id="deal-detail-close" label="Close deal details" onClick={m.onClose}/></div><div className="deal-detail-terms">{m.terms.map((t,i)=><span className="deal-term t-label f11 g100" key={i}>{t}</span>)}</div><p className="t-body ink-2 deal-detail-copy"><span id="deal-unavailable-reason">{m.notice}</span>{' '+m.disclosure+' No cash moves until acceptance.'}</p><DealActions actions={m.actions} onAction={m.onAction}/></div>;
}
