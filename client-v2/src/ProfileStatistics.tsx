import { PROFILE_STAT_TABS } from './desktop/profileStatistics.js';
import type { ProfileStatisticsModel } from './desktop/profileStatistics.js';

type StatTab = typeof PROFILE_STAT_TABS[number]['id'];

function StatisticsRecords({ records }: { readonly records: ProfileStatisticsModel['economy'] }) {
  return <dl className="profile-stat-list">{records.map(([label, value]) =>
    <div className="profile-stat-record" key={label}>
      <dt className="t-micro ink-3">{label}</dt><dd className="t-label f14 g100">{value}</dd>
    </div>)}</dl>;
}

function EmptyStatistics({ note, kept }: NonNullable<ProfileStatisticsModel['empty']>) {
  return <section className="profile-stats-empty panel noise pad-16" aria-labelledby="profile-stats-empty-title">
    <h2 className="t-section g100" id="profile-stats-empty-title">No finished games yet</h2>
    {note && <p className="t-body ink-2">{note}</p>}
    <button className="cta-red profile-stats-play" type="button" data-play-now=""><span className="cta-text cta-text-sm">Play Now</span></button>
    {kept.length > 0 && <StatisticsRecords records={kept} />}
  </section>;
}

export function ProfileStatistics({ empty, recent, emptyResults, records, economy, activity }: ProfileStatisticsModel) {
  if (empty) return <EmptyStatistics {...empty} />;
  const content = {
    results: <>
      {recent.length
        ? <ol className="profile-recent-results" aria-label="Recent completed match outcomes">{recent.map(({ date, outcome, tone }, index) =>
          <li className="profile-result-row" key={index}><span className="t-micro ink-3">{date}</span><strong className={'t-label f12 ' + tone}>{outcome}</strong></li>)}</ol>
        : <p className="profile-results-empty t-body ink-2">{emptyResults}</p>}
      <section className="profile-personal-records" aria-label="Personal records">{records.map(([label, value]) =>
        <div className="profile-personal-record" key={label}><span className="t-micro ink-3">{label}</span><strong className="t-label f12 g100">{value}</strong></div>)}</section>
    </>,
    economy: <StatisticsRecords records={economy} />,
    'deals-events': <StatisticsRecords records={activity} />,
  } satisfies Record<StatTab, React.ReactNode>;
  return <>
    <h2 className="sr-only">Statistics</h2>
    <div className="profile-stats-categories">
      <div className="profile-stat-tabs" role="tablist" aria-label="Statistics categories">{PROFILE_STAT_TABS.map(({ id, label }, index) =>
        <button key={id} className={'profile-stat-tab' + (index === 0 ? ' is-active' : '')} type="button" role="tab" id={'profile-stat-tab-' + id}
          aria-selected={index === 0} aria-controls={'profile-stat-panel-' + id} tabIndex={index === 0 ? 0 : -1} data-profile-stat-tab={id}>{label}</button>)}</div>
      {PROFILE_STAT_TABS.map(({ id }, index) =>
        <section key={id} className="profile-stat-tab-panel" role="tabpanel" id={'profile-stat-panel-' + id} aria-labelledby={'profile-stat-tab-' + id}
          tabIndex={0} hidden={index !== 0}>{content[id]}</section>)}
    </div>
  </>;
}
