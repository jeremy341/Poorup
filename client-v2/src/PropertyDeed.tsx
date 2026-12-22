import { useLayoutEffect, useRef } from 'react';
import { AirportFees, type AirportFeesModel } from './AirportFees';
import { PixelFace } from './PixelFace';
import type { PixelFace as PixelFaceModel } from './contracts';

type DeedAction = 'close' | 'build' | 'sell' | 'trade' | 'mortgage';
type SellControl = {
  readonly kind: 'building' | 'deed'; readonly enabled: boolean; readonly label: string;
  readonly credit: number; readonly note: string;
};
type TradeControl = Omit<SellControl, 'kind' | 'credit'> & { readonly kind: 'deed' };

// A railroad or utility mark: the plane image, or the cells of a theme sprite.
export type DeedMark =
  | { readonly kind: 'airport' }
  | {
    readonly kind: 'sprite'; readonly columns: number; readonly rows: number; readonly size: number;
    readonly cells: readonly { readonly x: number; readonly y: number; readonly fill: string }[];
  };
export type DeedAirportFees = {
  readonly tileIndex: number;
  // Null for a railroad that is not an airport: its fees have no disclosure.
  readonly disclosure: { readonly open: boolean } | null;
  readonly block: AirportFeesModel;
};

export interface PropertyDeedModel {
  readonly name: string; readonly caption: string; readonly accent: string;
  readonly actionNotice: string;
  readonly mortgaged: boolean; readonly statLabel: string; readonly currentRent: string;
  // Null marks are the colour property's diamond and house/hotel pips.
  readonly icon: DeedMark | null; readonly pips: DeedMark | null;
  readonly steps: readonly { readonly index: number; readonly label: string; readonly rent: number | string; readonly current: boolean }[];
  readonly house: PixelFaceModel; readonly hotel: PixelFaceModel;
  readonly controls: {
    readonly build: { readonly enabled: boolean; readonly label: string; readonly cost: number; readonly reason?: string };
    readonly sell: SellControl;
  } | null;
  // An owned railroad or utility has no building controls, only the deed sale.
  readonly trade: TradeControl | null;
  readonly airportFees: DeedAirportFees | null;
  readonly mortgage: { readonly enabled: boolean; readonly label: string; readonly reason?: string } | null;
  onAction(action: DeedAction, trigger: HTMLButtonElement): void;
}

// The original 3×3 diamond mark, painted with the current table theme.
function Diamond() {
  return <svg width="15" height="15" viewBox="0 0 3 3" shapeRendering="crispEdges" aria-hidden="true">
    {[[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]].map(([x, y]) =>
      <rect key={`${x}:${y}`} x={x} y={y} width="1" height="1" fill="var(--theme-icon-primary,#cfa75f)" />)}
  </svg>;
}

export function Mark({ mark, className }: { mark: DeedMark; className: string }) {
  if (mark.kind === 'airport') return <img className={`airport-mark ${className}`} src="/assets/airport-plane.svg" alt="Airport" />;
  return <svg width={mark.columns * mark.size} height={mark.rows * mark.size} viewBox={`0 0 ${mark.columns} ${mark.rows}`} shapeRendering="crispEdges" aria-hidden="true">
    {mark.cells.map(cell => <rect key={`${cell.x}:${cell.y}`} x={cell.x} y={cell.y} width="1" height="1" fill={cell.fill} />)}
  </svg>;
}

function Pips({ level, house, hotel }: { level: number; house: PixelFaceModel; hotel: PixelFaceModel }) {
  if (level === 0) return <span className="t-micro ink-3">-</span>;
  if (level === 5) return <PixelFace {...hotel} size={2} />;
  return Array.from({ length: level }, (_, index) => <PixelFace key={index} {...house} size={2} />);
}

function Sell({ value, onAction }: { value: SellControl | TradeControl; onAction: PropertyDeedModel['onAction'] }) {
  if (value.kind === 'deed') return <>
    <button className="btn-dark deed-detail-context-sell" id="deed-detail-trade-deed" disabled={!value.enabled} aria-describedby="deed-detail-trade-deed-note" onClick={event => onAction('trade', event.currentTarget)}>
      <span className="t-label">{value.label}</span>
    </button>
    <p className="deed-detail-context-note" id="deed-detail-trade-deed-note">{value.note}</p>
  </>;
  return <>
    <button className="btn-dark deed-detail-context-sell" id="deed-detail-sell" disabled={!value.enabled} aria-describedby={value.note ? 'deed-detail-sell-note' : undefined} onClick={event => onAction('sell', event.currentTarget)}>
      <span className="t-label">{value.label}</span><span className="t-micro">+${value.credit}</span>
    </button>
    {value.note && <span className="deed-detail-context-note" id="deed-detail-sell-note">{value.note}</span>}
  </>;
}

export type RentRowsProps = Pick<PropertyDeedModel, 'steps' | 'house' | 'hotel' | 'pips'>;
// The ladder rows alone; the tile popup wraps them without the deed card's group label.
export function RentRows({ steps, house, hotel, pips }: RentRowsProps) {
  return <>{steps.map(step =>
    <div key={step.index} className={step.current ? 'deed-detail-row is-current' : 'deed-detail-row'}>
      <span className="deed-detail-row-label"><span className="deed-detail-row-pips">{pips ? <Mark mark={pips} className="airport-mark-card" /> : <Pips level={step.index} house={house} hotel={hotel} />}</span><span className={`t-label f11 ${step.current ? 'g100' : 'g-muted'}`}>{step.label}</span></span>
      {step.current && <span className="t-micro deed-detail-now">NOW</span>}<span className="deed-detail-row-rent">{typeof step.rent === 'number' ? <>${step.rent}</> : step.rent}</span>
    </div>)}</>;
}

function RentLadder(props: RentRowsProps) {
  return <div className="deed-detail-ladder" role="group" aria-label="Rent schedule"><RentRows {...props} /></div>;
}

function BuildControl({ build, onAction }: {
  build: NonNullable<PropertyDeedModel['controls']>['build'] | undefined;
  onAction: PropertyDeedModel['onAction'];
}) {
  return <div className="deed-detail-primary-build">{build && <>
    <button className={`${build.enabled ? 'cta-red' : 'btn-dark deed-detail-buy-blocked'} deed-detail-build-btn`} id="deed-detail-buy" disabled={!build.enabled} onClick={event => onAction('build', event.currentTarget)}>
      <span className="t-label">{build.label}</span><span className="t-micro">${build.cost}</span>
    </button>
    {!build.enabled && build.reason && <p className="deed-detail-build-msg">{build.reason}</p>}
  </>}</div>;
}

function MortgageControl({ mortgage, mortgaged, onAction }: Pick<PropertyDeedModel, 'mortgage' | 'mortgaged' | 'onAction'>) {
  if (!mortgage) return null;
  return <button className={`btn-dark deed-detail-close${mortgaged ? ' deed-detail-redeem' : ''}`} id="deed-detail-mortgage" disabled={!mortgage.enabled} aria-describedby={mortgage.reason ? 'deed-detail-mortgage-reason' : undefined} onClick={event => onAction('mortgage', event.currentTarget)}>
          <span className="t-label f11">{mortgage.label}</span></button>;
}

function AirportFeesSection({ value }: { value: DeedAirportFees }) {
  const details = useRef<HTMLDetailsElement>(null);
  const open = value.disclosure?.open ?? false;
  // The player toggles this natively; each redraw restates what the deed visit allows.
  useLayoutEffect(() => { if (details.current) details.current.open = open; });
  const block = <div className="fee-block"><AirportFees {...value.block} /></div>;
  if (!value.disclosure) return block;
  return <details className="deed-detail-airport-details" data-deed-index={value.tileIndex} ref={details}><summary>Airport fees</summary>{block}</details>;
}

export function PropertyDeed({ name, caption, accent, mortgaged, statLabel, currentRent, icon, pips, steps, house, hotel, controls, trade, airportFees, mortgage, actionNotice, onAction }: PropertyDeedModel) {
  const sale = controls?.sell ?? trade;
  return <>
    <div className="deed-detail-rail" style={{ background: accent }} />
    <div className={mortgaged ? 'deed-detail-body deed-detail-is-mortgaged' : 'deed-detail-body'}>
      <div className="deed-detail-head">
        <div className="deed-detail-icon">{icon ? <Mark mark={icon} className="airport-mark-popup" /> : <Diamond />}</div>
        <div className="pop-headtext"><div className="t-micro g400">{caption}</div><h3 className="t-section deed-detail-title" id="deed-card-title">{name}</h3></div>
        <button className="btn-dark surface-close deed-detail-close" id="deed-detail-close" type="button" aria-label="Close deed details" title="Close deed details" onClick={event => onAction('close', event.currentTarget)}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close" /></svg>
        </button>
      </div>
      {mortgaged && <div className="deed-detail-mortgage-status"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 8V5a4 4 0 0 1 8 0v3M3 8h12v9H3z" /><path d="M9 11v3" /></svg><span className="t-label f11">MORTGAGED · RENT PAUSED</span></div>}
      <div className="deed-detail-stats"><div className="pop-row"><span className="t-label f12 g-muted">{statLabel}</span><span className="t-label f12 v green">{currentRent}</span></div></div>
      <RentLadder steps={steps} house={house} hotel={hotel} pips={pips} />
      <BuildControl build={controls?.build} onAction={onAction} />
      {airportFees && <AirportFeesSection value={airportFees} />}
      <div className="deed-detail-actions">
        <MortgageControl mortgage={mortgage} mortgaged={mortgaged} onAction={onAction} />
        {sale && <Sell value={sale} onAction={onAction} />}
      </div>
      {mortgage?.reason && <p className="t-body ink-2" id="deed-detail-mortgage-reason">{mortgage.reason}</p>}
    </div>
    {actionNotice && <p className="action-status t-micro" aria-live="off" aria-atomic="true">{actionNotice}</p>}
  </>;
}
