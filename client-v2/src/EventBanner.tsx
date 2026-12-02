type Effect = Readonly<{ key: string; label: string; value: string; direction: 'up' | 'down' | '' }>;
type SpriteName = 'civic' | 'crisis' | 'infrastructure' | 'hourglass' | 'chevronDown' | 'chevronUp' | 'trendUp' | 'trendDown' | 'ballot';
export type EventBannerModel = Readonly<{
  compact: boolean;
  voting: boolean;
  locked: boolean;
  categoryIcon: 'civic' | 'crisis' | 'infrastructure';
  kicker: string;
  title: string;
  compactTitle: string;
  summary: string;
  rounds: string;
  effects: readonly Effect[];
  choices: readonly Readonly<{ id: string; label: string; title: string }>[];
  sprite: (name: SpriteName, size: number) => string;
}>;
export type EventRibbonModel = Readonly<{ title: string; cue: string }>;

export function EventRibbon({ title, cue }: EventRibbonModel) {
  return <><span className="global-event-ribbon-label">GLOBAL EVENT</span>
    <strong className="global-event-ribbon-title" id="global-event-ribbon-title">{title}</strong>
    <span className="global-event-ribbon-cue" id="global-event-ribbon-cue">{cue}</span></>;
}

// No server data is treated as markup: the sprite function is the app's local
// pixel-art renderer and the name comes only from this fixed set of icon names.
function Icon({ sprite, name, size, className, id }: {
  sprite: EventBannerModel['sprite']; name: SpriteName; size: number; className: string; id?: string;
}) {
  return <span className={className} id={id} aria-hidden="true" dangerouslySetInnerHTML={{ __html: sprite(name, size) }} />;
}

function Effects({ items, compact = false, sprite }: {items: readonly Effect[]; compact?: boolean; sprite: EventBannerModel['sprite']}) {
  return <>{items.map(({ key, label, value, direction }) =>
    <span key={key} className={compact ? 'global-event-compact-chip t-micro' : 'global-event-effect t-micro'}>
      {direction && <Icon sprite={sprite} name={direction === 'up' ? 'trendUp' : 'trendDown'} size={1} className={'global-event-trend global-event-trend-' + direction} />}
      {(direction ? ' ' : '') + label + (compact ? ' ' : ' · ') + value}
    </span>
  )}</>;
}

export function EventBanner(v: EventBannerModel) {
  const hidden = (flag: boolean) => flag ? ' is-hidden' : '';
  return <>
    <div className="global-event-header">
      <div className="global-event-badge-group">
        <Icon className="global-event-emblem" id="global-event-emblem" sprite={v.sprite} name={v.categoryIcon} size={2}/>
        <span className="t-micro g400 global-event-kicker" id="global-event-kicker">{v.kicker}</span>
      </div>
      <div className="global-event-status-group">
        <span className="global-event-rounds-badge" id="global-event-rounds-badge">
          <Icon className="global-event-timer-icon" id="global-event-timer-icon" sprite={v.sprite} name="hourglass" size={2}/>
          <span className="t-micro ink-3" id="global-event-rounds">{v.rounds}</span>
        </span>{' '}
        <button className="global-event-toggle" id="global-event-toggle" type="button" aria-expanded={!v.compact} aria-controls="global-event-body-wrap" title={v.compact ? 'Expand event details [H]' : 'Hide event details [H]'}>
          <span className="global-event-toggle-label" id="global-event-toggle-label">{v.compact ? 'SHOW' : 'HIDE'}</span>
          <Icon className="global-event-toggle-icon" id="global-event-toggle-icon" sprite={v.sprite} name={v.compact ? 'chevronDown' : 'chevronUp'} size={2}/>
        </button>
      </div>
    </div>
    <div className={'global-event-body-wrap' + hidden(v.compact)} id="global-event-body-wrap">
      <div className="global-event-main"><h2 className="t-section" id="global-event-title">{v.title}</h2><p className="t-micro ink-2" id="global-event-copy">{v.summary}</p></div>
      <div className="global-event-effects" id="global-event-effects"><Effects items={v.effects} sprite={v.sprite}/></div>
      <div className="global-event-meta"><div className="global-event-choices" id="global-event-choices">
        {v.voting && v.choices.map(c => <button key={c.id} className="global-event-choice" type="button" data-global-choice={c.id} disabled={v.locked} title={c.title}>{c.label}</button>)}
      </div></div>
    </div>
    <div className={'global-event-compact-row' + hidden(!v.compact)} id="global-event-compact-row">
      <span className="global-event-compact-title" id="global-event-compact-title">{v.compactTitle}</span>{' '}
      <span className="global-event-compact-rounds" id="global-event-compact-rounds">{v.rounds}</span>
      <div className="global-event-compact-effects" id="global-event-compact-effects"><Effects items={v.effects.slice(0, 3)} sprite={v.sprite} compact/></div>
      <button className={'global-event-compact-vote' + hidden(!v.voting)} id="global-event-compact-vote" type="button" aria-controls="global-event-body-wrap" aria-expanded={!v.compact}>
        {v.voting && <><Icon className="global-event-vote-icon" sprite={v.sprite} name="ballot" size={2}/>{' VOTE REQUIRED'}</>}
      </button>
    </div>
  </>;
}
