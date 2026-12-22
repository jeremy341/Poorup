// The tile inspector inside `#popup-card`. The controller supplies every label
// and condition; the original renderer paints the same view as HTML.
import { AirportFees, type AirportFeesModel } from './AirportFees';
import { Mark, RentRows, type DeedMark, type RentRowsProps } from './PropertyDeed';

export type TilePopupIcon = DeedMark
  | { readonly kind: 'image'; readonly name: 'surprise' | 'chest'; readonly src: string; readonly alt: string }
  | { readonly kind: 'go' }
  | { readonly kind: 'prison' };

export interface TilePopupView {
  readonly accent: string; readonly caption: string; readonly name: string;
  // Empty when nothing is built.
  readonly buildTag: string;
  readonly icon: TilePopupIcon | null; readonly diamond: DeedMark;
  readonly stats: readonly { readonly label: string; readonly value: string; readonly tone: 'ink' | 'green' | 'g300' | 'g-muted' }[];
  // Null for tiles that cannot be owned.
  readonly ladder: RentRowsProps | null;
  readonly airportFees: AirportFeesModel | null;
  readonly effect: { readonly heading: string; readonly text: string } | null;
  readonly buy: { readonly auction: true } | { readonly auction: false; readonly enabled: boolean; readonly label: string } | null;
  readonly manage: { readonly tileIndex: number; readonly label: string } | null;
  readonly foot: { readonly color?: string; readonly name: string } | null;
}

export interface TilePopupModel extends TilePopupView {
  // Changes on every open, so the card starts from fresh elements.
  readonly revision: number;
  onClose(): void;
  onBuy(): void;
  onManage(): void;
}

function Icon({ icon }: { icon: TilePopupIcon }) {
  if (icon.kind === 'image') return <img className={`board-icon-mark board-icon-popup board-icon-${icon.name}`} src={icon.src} alt={icon.alt} />;
  if (icon.kind === 'go') return <span className="go-big" style={{ fontSize: 28 }}>GO</span>;
  if (icon.kind === 'prison') return <svg className="pop-prison-mark" viewBox="0 0 16 10" shapeRendering="crispEdges" aria-hidden="true">
    {[1, 4, 7, 10, 13].map(x => <rect key={x} x={x} y="0" width="1.4" height="10" fill="currentColor" />)}
    <rect x="0" y="4" width="16" height="1.2" fill="currentColor" />
  </svg>;
  return <Mark mark={icon} className="airport-mark-popup" />;
}

function SectionHead({ diamond, title }: { diamond: DeedMark; title: string }) {
  return <div className="pop-effect-head"><Mark mark={diamond} className="" /><span className="t-label f12 g300">{title}</span></div>;
}

function BuyRow({ buy, onBuy }: Pick<TilePopupModel, 'buy' | 'onBuy'>) {
  if (!buy) return null;
  return <div className="pop-buy-row">{buy.auction
    ? <p className="t-micro ink-3" style={{ textAlign: 'center' }}>AUCTION RULES ON - BUY WHEN YOU LAND HERE</p>
    : <button className="cta-red pop-buy" id="pop-buy" disabled={!buy.enabled} onClick={onBuy}>
      <span className="cta-text cta-text-sm">{buy.label}</span>
    </button>}</div>;
}

export function TilePopup({ accent, caption, name, buildTag, icon, diamond, stats, ladder, airportFees, effect, buy, manage, foot, onClose, onBuy, onManage }: TilePopupModel) {
  return <>
    <div className="pop-rail deed-detail-rail" style={{ background: accent }} />
    <div className="deed-detail-body">
      <div className="deed-detail-head">
        <div className="deed-detail-icon">{icon && <Icon icon={icon} />}</div>
        <div className="pop-headtext">
          <div className="t-micro g400">{caption}</div>
          <h3 className="t-section deed-detail-title" id="popup-card-title">{buildTag ? `${name} ` : name}{buildTag && <span className="t-label f11 g300">{buildTag}</span>}</h3>
        </div>
        <button className="btn-dark surface-close deed-detail-close" id="pop-close" type="button" aria-label="Close property details" title="Close property details" onClick={onClose}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close" /></svg>
        </button>
      </div>
      <div className="deed-detail-stats">{stats.map(row =>
        <div className="pop-row" key={row.label}><span className="t-label f12 g-muted">{row.label}</span><span className={`t-label f12 v ${row.tone}`}>{row.value}</span></div>)}</div>
      {ladder && <><SectionHead diamond={diamond} title="RENT SCHEDULE" /><div className="deed-detail-ladder"><RentRows {...ladder} /></div></>}
      {airportFees && <div className="fee-block" data-client-renderer="react"><AirportFees {...airportFees} /></div>}
      {effect && <><SectionHead diamond={diamond} title={effect.heading} /><div className="pop-effect"><p className="t-body ink-2">{effect.text}</p></div></>}
      <BuyRow buy={buy} onBuy={onBuy} />
      {manage && <div className="pop-buy-row"><button className="btn-dark pop-manage" id="pop-manage" type="button" data-deed-open={manage.tileIndex} onClick={onManage}><span className="t-label f12">{manage.label}</span></button></div>}
      <div className="pop-foot deed-detail-foot">{foot && <span className="t-label f12" style={{ color: foot.color }}>{`OWNED BY ${foot.name}`}</span>}</div>
    </div>
  </>;
}
