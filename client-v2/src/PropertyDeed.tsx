import { PixelFace } from './PixelFace';
import type { PixelFace as PixelFaceModel } from './contracts';

type DeedAction = 'close' | 'build' | 'sell' | 'trade' | 'mortgage';
type SellControl = {
  readonly kind: 'building' | 'deed'; readonly enabled: boolean; readonly label: string;
  readonly credit: number; readonly note: string;
};
export interface PropertyDeedModel {
  readonly name: string; readonly caption: string; readonly accent: string;
  readonly actionNotice: string;
  readonly mortgaged: boolean; readonly currentRent: string;
  readonly steps: readonly { readonly index: number; readonly label: string; readonly rent: number; readonly current: boolean }[];
  readonly house: PixelFaceModel; readonly hotel: PixelFaceModel;
  readonly controls: {
    readonly build: { readonly enabled: boolean; readonly label: string; readonly cost: number; readonly reason?: string };
    readonly sell: SellControl;
  } | null;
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

function Pips({ level, house, hotel }: { level: number; house: PixelFaceModel; hotel: PixelFaceModel }) {
  if (level === 0) return <span className="t-micro ink-3">-</span>;
  if (level === 5) return <PixelFace {...hotel} size={2} />;
  return Array.from({ length: level }, (_, index) => <PixelFace key={index} {...house} size={2} />);
}

function Sell({ value, onAction }: { value: SellControl; onAction: PropertyDeedModel['onAction'] }) {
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

type RentLadderProps = Pick<PropertyDeedModel, 'steps' | 'house' | 'hotel'>;
function RentLadder({ steps, house, hotel }: RentLadderProps) {
  return <div className="deed-detail-ladder" role="group" aria-label="Rent schedule">{steps.map(step =>
    <div key={step.index} className={step.current ? 'deed-detail-row is-current' : 'deed-detail-row'}>
      <span className="deed-detail-row-label"><span className="deed-detail-row-pips"><Pips level={step.index} house={house} hotel={hotel} /></span><span className={`t-label f11 ${step.current ? 'g100' : 'g-muted'}`}>{step.label}</span></span>
      {step.current && <span className="t-micro deed-detail-now">NOW</span>}<span className="deed-detail-row-rent">${step.rent}</span>
    </div>)}</div>;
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

export function PropertyDeed({ name, caption, accent, mortgaged, currentRent, steps, house, hotel, controls, mortgage, actionNotice, onAction }: PropertyDeedModel) {
  return <>
    <div className="deed-detail-rail" style={{ background: accent }} />
    <div className={mortgaged ? 'deed-detail-body deed-detail-is-mortgaged' : 'deed-detail-body'}>
      <div className="deed-detail-head">
        <div className="deed-detail-icon"><Diamond /></div>
        <div className="pop-headtext"><div className="t-micro g400">{caption}</div><h3 className="t-section deed-detail-title" id="deed-card-title">{name}</h3></div>
        <button className="btn-dark surface-close deed-detail-close" id="deed-detail-close" type="button" aria-label="Close deed details" title="Close deed details" onClick={event => onAction('close', event.currentTarget)}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close" /></svg>
        </button>
      </div>
      {mortgaged && <div className="deed-detail-mortgage-status"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 8V5a4 4 0 0 1 8 0v3M3 8h12v9H3z" /><path d="M9 11v3" /></svg><span className="t-label f11">MORTGAGED · RENT PAUSED</span></div>}
      <div className="deed-detail-stats"><div className="pop-row"><span className="t-label f12 g-muted">CURRENT RENT</span><span className="t-label f12 v green">{currentRent}</span></div></div>
      <RentLadder steps={steps} house={house} hotel={hotel} />
      <BuildControl build={controls?.build} onAction={onAction} />
      <div className="deed-detail-actions">
        <MortgageControl mortgage={mortgage} mortgaged={mortgaged} onAction={onAction} />
        {controls && <Sell value={controls.sell} onAction={onAction} />}
      </div>
      {mortgage?.reason && <p className="t-body ink-2" id="deed-detail-mortgage-reason">{mortgage.reason}</p>}
    </div>
    {actionNotice && <p className="action-status t-micro" aria-live="off" aria-atomic="true">{actionNotice}</p>}
  </>;
}
