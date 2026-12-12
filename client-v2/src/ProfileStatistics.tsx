import { PROFILE_STAT_TABS } from './desktop/profileStatistics.js';
import type { ProfileStatisticsModel } from './desktop/profileStatistics.js';

type StatTab = typeof PROFILE_STAT_TABS[number]['id'];

function StatisticsRecords({ records }: { readonly records: ProfileStatisticsModel['economy'] }) {
  return <dl className="profile-stat-list">{records.map(([label, value]) =>
    <div className="profile-stat-record" key={label}>
      <dt className="t-micro ink-3">{label}</dt><dd className="t-label f14 g100">{value}</dd>
    </div>)}</dl>;
}

export function ProfileStatistics({ headline, recent, emptyResults, records, economy, activity }: ProfileStatisticsModel) {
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
    <section className="profile-stats-overview panel noise" aria-label="Statistics overview">
      <div><span className="t-micro g400">PERFORMANCE</span><h2 className="t-section g100">Statistics</h2></div>
      <div className="profile-stats-headline">{headline.map(([label, value, tone]) =>
        <div className="profile-stats-kpi" key={label}><span className="t-micro ink-3">{label}</span><strong className={'t-label f18 ' + tone}>{value}</strong></div>)}</div>
    </section>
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
