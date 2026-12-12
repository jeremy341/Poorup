import { useState } from 'react';
import type {CSSProperties} from 'react';
import {FinanceIcon} from './FinanceControls';
interface Common {title:string;price:number;onClose:()=>void}
export type SponsorshipModel=Common&({kind:'request'; revision:number; disclosure:string;summary:(mode:'gift'|'equity',share:number,rounds:number)=>string}|{
  kind:'funding';id:string;equity:boolean;share:number;reserved:number;needed:number;percent:number;copy:string;disclosure:string;summary:string;
  contributors:readonly {name:string;amount:number}[];financeEnabled:boolean;buyer:boolean;mine:string|null;locked:boolean;acceptReason:string
});
const dollars=(n:number)=>'$'+n.toLocaleString();
function Header({title,kicker,onClose}:{title:string;kicker:string;onClose:()=>void}) {
  return <div className="sponsorship-head"><div className="slip-head"><span className="slip-icon" aria-hidden="true"><FinanceIcon type="chest"/></span><div><span className="t-micro g400">{kicker}</span><h2 className="t-section g100" id="sponsorship-card-title">{title}</h2></div></div><button className="btn-dark" type="button" id="sponsorship-close" onClick={onClose}><span className="t-label f11">CLOSE</span></button></div>;
}
type RequestModel=Extract<SponsorshipModel,{kind:'request'}>;
function Request(m:RequestModel) {
  const [mode,setMode]=useState<'gift'|'equity'>('gift'),[share,setShare]=useState(10),[duration,setDuration]=useState('3');
  const equity=mode==='equity';
  return <><Header title={m.title} kicker="PURCHASE FUNDING" onClose={m.onClose}/><p className="t-body ink-2">Price <strong>{dollars(m.price)}</strong>. Ask the table to chip in.</p>
    <form className="sponsorship-request-form" data-sponsorship-request-form=""><div className="sponsorship-mode-preview" aria-live="polite"><span className="t-micro ink-3">FUNDING SUMMARY</span><strong className="t-label f12 g100" data-sponsorship-mode-summary="">{m.summary(mode,share,Number(duration))}</strong></div><fieldset className="sponsorship-mode-options"><legend className="t-label f11 g-muted">FUNDING MODE</legend>
    {(['gift','equity'] as const).map(x=><label key={x}><input type="radio" name="mode" value={x} checked={mode===x} onChange={()=>setMode(x)}/><span><strong className="t-label f11 g100">{x==='gift'?'GIFT':'RENT SHARE'}</strong><small className="t-micro ink-3">{x==='gift'?'No ownership or rent share.':'One investor reserves cash for a passive rent share.'}</small></span></label>)}</fieldset>
    <label className="financing-field sponsorship-share-field" data-equity-share-field="" hidden={!equity}><span className="t-label f11 g-muted">Investor share of collected rent <output id="sponsorship-share-output">{share+'%'}</output></span><input className="field" type="range" name="sharePct" min="5" max="100" step="5" value={share} onChange={e=>setShare(Number(e.currentTarget.value))} disabled={!equity}/></label>
    <label className="financing-field sponsorship-share-field" data-equity-duration-field="" hidden={!equity}><span className="t-label f11 g-muted">Duration in rounds</span><input className="field" name="durationRounds" type="number" min="1" max="20" step="1" value={duration} onChange={e=>setDuration(e.currentTarget.value)} disabled={!equity}/></label>
    <p className="t-micro ink-3" data-sponsorship-rent-terms="" hidden={!equity}>{m.disclosure}</p><p className="t-micro ink-3">Cash stays in escrow until you accept. You pay any remainder.</p><div className="sponsorship-actions"><button className="cta-red" type="submit"><span className="cta-text cta-text-sm">REQUEST FUNDING</span></button></div></form></>;
}
type FundingModel=Extract<SponsorshipModel,{kind:'funding'}>;
function Actions(m:FundingModel) {
  if(m.buyer)return <><div className="sponsorship-actions"><button className="btn-dark" type="button" data-sponsorship-action="decline"><span className="t-label f11">CANCEL REQUEST</span></button><button className="cta-red" type="button" data-sponsorship-action="accept" disabled={Boolean(m.acceptReason)} aria-describedby={m.acceptReason?'sponsorship-accept-reason':undefined}><span className="cta-text cta-text-sm">ACCEPT &amp; BUY</span></button></div>{m.acceptReason&&<p className="t-micro ink-3 sponsorship-accept-reason" id="sponsorship-accept-reason">{m.acceptReason}</p>}</>;
  if(m.mine)return <div className="sponsorship-actions"><button className="btn-dark" type="button" data-sponsorship-action="withdraw"><span className="t-label f11">{'WITHDRAW '+m.mine}</span></button></div>;
  if(!m.financeEnabled)return null;
  if(m.locked)return <p className="t-micro ink-3 sponsorship-investor-locked">ONE INVESTOR HAS RESERVED THIS RENT SHARE OFFER.</p>;
  const need=Math.max(1,m.needed);
  return <form className="sponsorship-contribute" data-sponsorship-form=""><label className="t-label f11 g-muted" htmlFor="sponsorship-amount">{m.equity?'INVESTMENT AMOUNT':'CONTRIBUTE'}</label><div className="sponsorship-contribute-row"><input key={need} className="field" id="sponsorship-amount" name="amount" type="number" min="1" max={need} step="1" defaultValue={need} inputMode="numeric"/><button className="cta-red" type="submit"><span className="cta-text cta-text-sm">{m.equity?'RESERVE INVESTMENT':'RESERVE'}</span></button></div></form>;
}
function Funding(m:FundingModel) {
  return <><Header title={m.title} kicker={m.equity?'RENT SHARE PURCHASE · ESCROWED':'COMMUNITY FINANCE · ESCROWED'} onClose={m.onClose}/>
    <div className={'sponsorship-funding-type '+(m.equity?'is-equity':'is-gift')}><span className="t-micro ink-3">FUNDING TYPE</span><strong className="t-label f12 g100">{m.summary}</strong><span className="t-micro ink-3">{m.equity?'ONE INVESTOR · BUYER COVERS ANY REMAINDER':'CONTRIBUTIONS STAY IN ESCROW UNTIL SETTLEMENT'}</span></div>
    <div className="sponsorship-bar" role="img" aria-label={m.percent+'% of the price reserved'} style={{'--fill':m.percent+'%'} as CSSProperties}><span/></div>
    <div className="sponsorship-meter"><div><span className="t-micro ink-3">PURCHASE PRICE</span><strong className="t-money g100">{dollars(m.price)}</strong></div><div><span className="t-micro ink-3">RESERVED</span><strong className="t-money green">{dollars(m.reserved)}</strong></div><div><span className="t-micro ink-3">STILL NEEDED</span><strong className={'t-money '+(m.needed?'red':'green')}>{dollars(m.needed)}</strong></div></div>
    {m.equity&&<div className="sponsorship-equity-terms"><span className="t-micro ink-3">INVESTOR RENT SHARE</span><strong className="t-label f13 g100">{m.share+'%'}</strong><span className="t-micro ink-3">BUYER CONTRIBUTION AT ACCEPTANCE</span><strong className="t-label f13 g100">{dollars(Math.max(0,m.price-m.reserved))}</strong></div>}
    <p className="t-body ink-2 sponsorship-copy">{m.copy}</p>{m.equity&&<p className="t-micro ink-3">{m.disclosure}</p>}<div className="sponsorship-list"><span className="t-micro g400">{m.equity?'INVESTOR RESERVATION':'RESERVATIONS'}</span>{m.contributors.length?m.contributors.map((c,i)=><div key={i} className="sponsorship-row"><span className="t-label f11 g100">{c.name}</span><strong className="t-label f12 green">{dollars(c.amount)}</strong></div>):<p className="t-micro ink-3">NO CONTRIBUTIONS YET.</p>}</div>{!m.financeEnabled&&<p className="t-micro ink-3">Enable Player Finance in the lobby to request new funding.</p>}<Actions {...m}/></>;
}
export function Sponsorship(m:SponsorshipModel){return <><div className="slip-rail slip-rail-gold"/><div className="sponsorship-body">{m.kind==='request'?<Request {...m}/>:<Funding {...m}/>}</div></>;}
