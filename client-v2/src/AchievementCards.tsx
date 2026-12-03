import type { CSSProperties } from 'react';
import type { AchievementCardModel, AchievementCardsModel, AchievementDetailsModel } from './desktop/profileAchievements.js';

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

export function AchievementDetails({ accent, iconClass, iconHref, category, rarity, rarityClass, title, status, copy, note }: AchievementDetailsModel) {
  const style: CSSProperties & { '--achievement-accent': string } = { '--achievement-accent': accent };
  return <>
    <div className="achievement-modal-rail" style={style}></div>
    <div className="achievement-detail-body">
      <div className="achievement-detail-head">
        <div className={'achievement-detail-icon ' + iconClass}>
          <svg className="achievement-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><use href={iconHref} /></svg>
        </div>
        <div>
          <div className="achievement-detail-kicker"><span className="t-micro g400">{category}</span><span className={'t-micro ' + rarityClass}>{rarity}</span></div>
          <h2 className="t-section achievement-detail-title" id="achievement-detail-title">{title}</h2>
        </div>
        <span className="achievement-detail-state t-micro">{status}</span>
      </div>
      <div className="achievement-detail-copy">
        <p className="t-body ink-2" id="achievement-detail-description">{copy}</p>
        <p className="t-micro achievement-detail-note">{note}</p>
      </div>
      <button className="btn-dark achievement-detail-close" id="achievement-detail-close" type="button"><span className="cta-text cta-text-sm">CLOSE DETAILS</span></button>
    </div>
  </>;
}
