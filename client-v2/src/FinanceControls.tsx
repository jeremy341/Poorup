import type {ReactNode} from 'react';
export type Pair = readonly [string,string];
export type Scalar = string | number;
export interface Option {readonly value:Scalar; readonly label:string}
export interface Picker {readonly id:string; readonly label:string; readonly value:Scalar | null; readonly options:readonly Option[]}
export interface Deed {readonly i:number; readonly name:string; readonly price:number}
export interface Slip {readonly kicker?:string; readonly title?:string; readonly focal?:Pair; readonly metrics?:readonly Pair[]; readonly copy?:string; readonly note?:string}

export function FinanceIcon({type}:{type:'note'|'chest'}) {
  const note=type==='note';
  const art=note?['1111111111','1..2222..1','1.2.22.2.1','1..2222..1','1111111111']:['.11111.','1222221','1233321','1222221','1222221','1111111'];
  const colors:Record<string,string>=note?{'1':'var(--green-status,#35a653)','2':'var(--theme-icon-secondary,#f0d9ac)'}:{'1':'var(--theme-chest-frame,#5c5033)','2':'var(--theme-icon-primary,#cfa75f)','3':'var(--theme-icon-secondary,#f0d9ac)'};
  const width=art[0]!.length;
  return <svg width={width*5} height={art.length*5} viewBox={'0 0 '+width+' '+art.length} shapeRendering="crispEdges" aria-hidden="true">{art.flatMap((row,y)=>Array.from(row,(c,x)=>colors[c]?<rect key={x+':'+y} x={x} y={y} width="1" height="1" fill={colors[c]}/>:null))}</svg>;
}
export function Close({id,label,extra='',onClick}:{id:string;label:string;extra?:string;onClick?:()=>void}) {
  return <button className={['btn-dark surface-close',extra].filter(Boolean).join(' ')} id={id} type="button" aria-label={label} title={label} onClick={onClick}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close"/></svg></button>;
}
export function Dropdown({id,label,value,options}:Picker) {
  const selected=options.find(o=>String(o.value)===String(value)) || options[0];
  return <div className="parlor-dropdown " data-dropdown={id}><span className="t-label f11 g-muted">{label}</span>
    <button className="parlor-dropdown-trigger field" id={id+'-trigger'} type="button" aria-label={label} aria-haspopup="listbox" aria-expanded="false" aria-controls={id+'-menu'}><span data-dropdown-value="">{selected?.label || 'SELECT'}</span><span className="parlor-dropdown-caret" aria-hidden="true">▾</span></button>
    <div className="parlor-dropdown-menu" id={id+'-menu'} role="listbox" tabIndex={-1} hidden>{options.map(o=><button key={o.value} className="parlor-dropdown-option" type="button" role="option" aria-selected={String(o.value)===String(selected?.value)} data-dropdown-value-option={o.value}>{o.label}</button>)}</div>
  </div>;
}
export function Collateral({id,deeds,selected}:{id:'finance-collateral'|'negotiation-collateral';deeds:readonly Deed[];selected:readonly number[]}) {
  const chosen=deeds.filter(d=>selected.includes(d.i));
  const label=chosen.length?chosen.length+' SELECTED · '+chosen.map(x=>x.name).join(', '):'SELECT DEEDS…';
  return <div className="financing-collateral-picker" data-collateral-root=""><label className="t-label f11 g-muted" htmlFor={id+'-trigger'}>COLLATERAL · OPTIONAL</label>
    <input className="field financing-collateral-trigger" type="text" id={id+'-trigger'} data-collateral-trigger="" readOnly aria-readonly="true" aria-label={'Choose collateral deeds. '+label} aria-expanded="false" aria-controls={id+'-panel'} placeholder={label}/>
    <div className="financing-collateral-panel" id={id+'-panel'} data-collateral-panel="" hidden><fieldset className="financing-collateral-options" id={id+'-options'}><legend className="t-micro g400">ELIGIBLE DEEDS · SELECT ANY</legend>
      {deeds.length?deeds.map(d=><label key={d.i} className="financing-collateral-option" data-collateral-option=""><input type="checkbox" data-finance-collateral={id==='finance-collateral'?'':undefined} data-negotiation-field={id==='negotiation-collateral'?id:undefined} value={d.i} defaultChecked={selected.includes(d.i)}/><span className="t-label f11 g100" data-collateral-name="">{d.name}</span><span className="t-micro ink-3">{'$'+d.price.toLocaleString()}</span></label>):<span className="t-micro ink-3">NO ELIGIBLE DEEDS</span>}
    </fieldset></div></div>;
}
export function SlipContent({kicker,title,focal,metrics,copy,note}:Slip) {
  return <>{title&&<div className="financing-preview-head"><span className="t-micro g400">{kicker}</span><span className="t-label f12 g100">{title}</span></div>}
    {focal&&<div className="financing-focal"><span className="t-micro ink-3">{focal[0]}</span><strong className="slip-amount g050">{focal[1]}</strong></div>}
    {metrics&&<div className="financing-metrics">{metrics.map(([k,v])=><div key={k}><span className="t-micro ink-3">{k}</span><strong className="t-label f13 g100">{v}</strong></div>)}</div>}
    {copy&&<p className="t-body ink-2 financing-preview-copy">{copy}</p>}{note&&<p className="t-micro ink-3 financing-preview-note">{note}</p>}</>;
}
export function FinanceShell({view,title,children}:{view:'builder'|'negotiate'|'deal';title:string;children:ReactNode}) {
  const deal=view==='deal',negotiate=view==='negotiate';
  return <><div className="slip-rail slip-rail-gold"/><div className={'financing-body'+(deal?' financing-body-contract':'')} tabIndex={deal?0:undefined} role={deal?'region':undefined} aria-label={deal?'Active contract terms and repayment':undefined}>
    <div className={'financing-head'+(deal?' financing-head-contract':'')}>{deal?<h2 className="t-section g100" id="financing-card-title">{title}</h2>:<div className="slip-head"><span className="slip-icon" aria-hidden="true"><FinanceIcon type="note"/></span><div><div className="t-micro g400">{negotiate?'DEAL NEGOTIATION · COUNTER TERMS':'PARLOR DEAL BUILDER · LIVE TERMS'}</div><h2 className="t-section g100" id="financing-card-title">{title}</h2></div></div>}{negotiate&&<span className="t-micro financing-badge">COUNTEROFFER</span>}<Close id="financing-close" label="Close financing dialog" extra="financing-close"/></div>
    {negotiate&&<p className="t-body ink-2 financing-description" id="financing-card-description">No cash moves until the original proposer accepts your revised terms.</p>}{children}</div></>;
}
