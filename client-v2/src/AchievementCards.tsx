interface AchievementCardModel {
  readonly id: string;
  readonly category: string;
  readonly rarity: string;
  readonly rarityClass: string;
  readonly cardClass: string;
  readonly iconHref: string;
  readonly title: string;
  readonly short: string;
  readonly accessibleName: string;
  readonly provenance: string;
}

export interface AchievementCardsModel {
  readonly cards: readonly AchievementCardModel[];
  readonly emptyMessage: string;
}

function AchievementCard({ id, category, rarity, rarityClass, cardClass, iconHref, title, short, accessibleName, provenance }: AchievementCardModel) {
  return <button className={cardClass} type="button" data-achievement-id={id} aria-haspopup="dialog" aria-label={accessibleName}>
    <span className="achievement-icon-wrap">
      <svg className="achievement-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><use href={iconHref} /></svg>
    </span>
    <span className="achievement-card-main">
      <span className="achievement-card-top">
        <span className="t-micro achievement-category">{category}</span>
        <span className={'t-micro achievement-rarity '+rarityClass}>{rarity}</span>
      </span>
      <strong className="t-label f13 achievement-title">{title}</strong>
      <span className="t-micro ink-3 achievement-short">{short}</span>
      {provenance&&<span className="t-micro ink-3">{provenance}</span>}
    </span>
  </button>;
}

export function AchievementCards({cards,emptyMessage}: AchievementCardsModel) {
  return cards.length ? cards.map(card=><AchievementCard key={card.id} {...card} />)
    : <p className="t-body ink-3 achievements-empty">{emptyMessage}</p>;
}
