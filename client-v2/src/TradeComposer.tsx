import { useLayoutEffect, useRef } from 'react';
import { PixelFace } from './PixelFace';
import type { PixelFace as Face } from './contracts';

export type TradeSideId = 'me' | 'them';
export interface TradeDeedView {
  readonly index: number; readonly name: string; readonly rail: string;
  readonly mortgaged: boolean; readonly reason: string; readonly selected: boolean; readonly price: string;
}
export interface TradeSideView {
  readonly side: TradeSideId; readonly name: string; readonly textColor: string;
  readonly avatar: Face; readonly balance: string; readonly max: number; readonly cash: number;
  readonly deeds: readonly TradeDeedView[];
}
export interface TradeColumnsModel {
  readonly sides: readonly TradeSideView[];
  onDeed(side: TradeSideId, index: number): void;
  onCash(side: TradeSideId, input: HTMLInputElement): void;
}
export interface TradeTotalsModel {
  readonly sentCount: number; readonly receivedCount: number; readonly sentCash: string; readonly receivedCash: string;
}

function TradeSide({ view, onDeed, onCash }: { view: TradeSideView } & Pick<TradeColumnsModel, 'onDeed' | 'onCash'>) {
  const mine = view.side === 'me';
  const inputId = mine ? 'trade-my-cash' : 'trade-their-cash';
  const cashLabel = mine ? 'CASH TO OFFER' : 'CASH TO REQUEST';
  const slider = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (!slider.current) return;
    // The native range rounds to its step; the number field may retain exact dollars.
    const fill = view.max > 0 ? Number(slider.current.value) / view.max * 100 : 0;
    slider.current.style.setProperty('--fill', `${fill}%`);
  }, [view.cash, view.max]);
  return <div className="trade-side">
    <div className="trade-side-head">
      <div className="trade-player-avatar"><PixelFace {...view.avatar} /></div>
      <div>
        <span className="t-label f13" style={{color: view.textColor}}>{view.name}</span>
        <span className="t-micro ink-3 trade-cash-label">CASH ON HAND <span className="num">{view.balance}</span></span>
      </div>
    </div>
    <div className="trade-deed-list thin-scroll" role="group" tabIndex={0} aria-label={mine ? 'Deeds to offer' : 'Deeds to request'}>
      {view.deeds.length ? view.deeds.map(deed => <button key={deed.index} type="button"
        className={`trade-deed${deed.selected ? ' is-selected' : ''}${deed.mortgaged ? ' is-mortgaged' : ''}`}
        data-side={view.side} data-deed={deed.index} disabled={Boolean(deed.reason)}
        aria-pressed={deed.selected} aria-label={deed.reason ? `${deed.name}. ${deed.reason}` : undefined}
        title={deed.reason || undefined} onClick={() => onDeed(view.side,deed.index)}>
        <span className="trade-deed-rail" style={{ background: deed.rail }} />
        <span className="trade-deed-name">{deed.name}{deed.reason && <span className="trade-deed-block-reason">{deed.reason}</span>}</span>
        {deed.mortgaged && <span className="t-micro red trade-deed-mortgage-badge">MORTGAGED</span>}
        <span className="trade-deed-price">{deed.price}</span><span className="trade-deed-check" />
      </button>) : <p className="t-body trade-empty">{mine ? 'NO DEEDS TO OFFER' : 'NO DEEDS TO REQUEST'}</p>}
    </div>
    <label className="trade-cash-field">
      <span className="t-label f11 g-muted" id={inputId+'-label'}>{cashLabel+' (max '}<span className="num">{'$'+view.max}</span>)</span>
      <input type="number" min={0} max={view.max} step={10} className="field" id={inputId} value={view.cash}
        aria-labelledby={inputId+'-label'} onChange={event => onCash(view.side,event.currentTarget)} />
    </label>
    <input ref={slider} type="range" className="trade-range" id={inputId+'-range'} min={0} max={view.max}
      step={10} value={view.cash} aria-label={cashLabel+' slider'} onChange={event => onCash(view.side,event.currentTarget)} />
  </div>;
}

export function TradeColumns({sides,onCash,onDeed}: TradeColumnsModel) {
  return <>{sides.map(view => <TradeSide key={view.side} view={view} onCash={onCash} onDeed={onDeed} />)}</>;
}
function Summary({count,cash}:{count:number;cash:string}) {
  return <><span className="num">{count}</span>{count === 1 ? ' deed + ' : ' deeds + '}<span className="num">{cash}</span></>;
}
export function TradeTotals(model:TradeTotalsModel) {
  return <>
    <span className="t-micro ink-3">YOU SEND</span>
    <span className="t-label f12 g300" id="trade-send-summary"><Summary count={model.sentCount} cash={model.sentCash} /></span>
    <span className="trade-arrow">⇄</span><span className="t-micro ink-3">YOU RECEIVE</span>
    <span className="t-label f12 green" id="trade-receive-summary"><Summary count={model.receivedCount} cash={model.receivedCash} /></span>
  </>;
}
