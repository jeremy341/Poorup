import { PixelFace } from './PixelFace';
import type { RankingsPageModel } from './desktop/rankingModel.js';

export type { RankingsPageModel } from './desktop/rankingModel.js';

type Surface = 'page' | 'modal';

// Matches tableReturnBarHTML: the in-game copy returns to the table without leaving the room.
function TableReturnBar({room}: {room: string}) {
  return <div className="table-return-bar">
    <button className="btn-dark social-close table-return-btn" id="rankings-close" type="button" aria-label="Back to table. Closes Rankings; your seat and the game keep running.">
      <span className="table-return-arrow" aria-hidden="true">‹</span><span className="t-label f11">BACK TO TABLE</span>
    </button>
    <span className="t-micro ink-3 table-return-note">{`TABLE STAYS LIVE${room ? ` · ROOM ${room}` : ''} · YOUR SEAT AND TURN ARE UNAFFECTED`}</span>
  </div>;
}

function MetricControls({metric}: Pick<RankingsPageModel, 'metric'>) {
  return <div className="ranking-metric-navigation">
    <label className="ranking-metric-picker"><span className="t-micro ink-3">RANKING METRIC</span>
      <select className="field" data-ranking-metric="" defaultValue={metric.id}>
        {metric.choices.map(({id,label}) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
  </div>;
}

function SearchResults({lookup}: {lookup: RankingsPageModel["search"]["lookup"]}) {
  switch(lookup.kind) {
    case 'loading': return <span className="t-micro ink-3" data-ranking-search-status="" aria-live="polite">SEARCHING…</span>;
    case 'error': return <span className="t-micro red" data-ranking-search-status="" role="alert">{lookup.message}</span>;
    case 'results': return lookup.players.map(({id,username,displayName}) => <button key={id} className="ranking-search-result" type="button" data-ranking-player={id}>
      <span className="t-label f12 g100">{displayName}</span><span className="t-micro ink-3">@{username}</span><span className="t-label f11 g300">VIEW</span>
    </button>);
    case 'empty': return <span className="t-micro ink-3">NO EXACT USERNAME MATCH.</span>;
    case 'idle': return null;
  }
}

// The page collapses the search behind a toggle; the in-game copy always shows it.
function PlayerSearch({search, surface}: Pick<RankingsPageModel, 'search'> & {surface: Surface}) {
  const page = surface === 'page';
  const id = `rankings-${surface}-search`;
  return <section className={'rankings-search-band panel noise'+(page?' is-search-collapsible'+(search.expanded?' is-search-open':''):'')}>
    {page && <button className="btn-dark rankings-search-toggle" type="button" data-ranking-search-toggle=""
      aria-controls={id+'-form'} aria-expanded={search.expanded}>
      <span className="t-label f11">FIND A PLAYER</span><span className="t-micro ink-3">{search.expanded?'CLOSE':'OPEN'}</span>
    </button>}
    <form className="rankings-search" id={id+'-form'} data-ranking-search-form="">
      <div className="rankings-search-field">
        <label className="rankings-search-label" htmlFor={id}><span className="t-micro g400">FIND A PLAYER</span></label>
        <div className="rankings-search-controls">
          <input className="field" id={id} name="ranking-username" data-ranking-search-input=""
            autoComplete="off" maxLength={16} pattern="[A-Za-z0-9_]{3,16}" placeholder="EXACT USERNAME…"
            defaultValue={search.query} aria-describedby={id+'-help'} />
          <button className="btn-dark rankings-search-submit" type="submit"><span className="t-label f11">FIND</span></button>
        </div>
        <span className="t-micro ink-3" id={id+'-help'}>Exact username lookup · public identity only</span>
      </div>
      <div className="rankings-search-results"><SearchResults lookup={search.lookup} /></div>
    </form>
  </section>;
}

function LedgerError({message}: {message: string}) {
  return <div className="social-empty ranking-error" role="alert"><p className="t-body ink-2">{message}</p>
    <button className="btn-dark" type="button" data-ranking-retry=""><span className="t-label f11">TRY AGAIN</span></button>
  </div>;
}

const rankClasses: Readonly<Record<string, string>> = { '01': ' is-first-place', '02': ' is-second-place', '03': ' is-third-place' };

function LedgerRows({ledger, valueTone}: Pick<RankingsPageModel, 'ledger' | 'valueTone'>) {
  switch(ledger.kind) {
    case 'loading': return <div className="social-empty ranking-loading" role="status" aria-live="polite">
      <p className="t-body ink-2">SYNCING VERIFIED RECORDS…</p>
      <div className="ranking-loading-rows" aria-hidden="true">
        {[0, 1, 2, 3].map(row => <span className="ranking-loading-row" key={row}><span /><span /><span /></span>)}
      </div>
    </div>;
    case 'error': return <LedgerError message={ledger.message} />;
    case 'empty': return <div className="social-empty ranking-empty-state">
      <p className="t-body ink-2">{ledger.title}</p><p className="t-body ink-3">{ledger.hint}</p>
      {ledger.showAll && <button className="btn-dark" type="button" data-ranking-scope="all"><span className="t-label f11">SHOW ALL-TIME RANKINGS</span></button>}
    </div>;
    case 'rows': return <>
      {ledger.refresh && <p className="t-micro ink-3" data-ranking-status="" aria-live="polite">REFRESHING… LAST VERIFIED SNAPSHOT SHOWN.</p>}
      {ledger.error && <LedgerError message={ledger.error} />}
      {ledger.rows.map(row => <button key={row.id+':'+row.place} className={'ranking-row' + (rankClasses[row.place] ?? '')} type="button" data-ranking-player={row.id}>
        <span className="ranking-place t-label f13">{row.place}</span>
        <span className="ranking-avatar"><PixelFace {...row.avatar} /></span>
        <span className="ranking-player">
          <strong className="t-label f12 g100">{row.displayName}</strong><span className="t-micro ink-3">{row.byline}</span>
          <span className={'t-micro ranking-trend ranking-trend-'+row.trend.direction} aria-label={row.trend.label}>{row.trend.text}</span>
        </span>
        <strong className={'ranking-value t-label f16 '+valueTone}>{row.value}</strong>
      </button>)}
    </>;
  }
}

function Pagination({page}: Pick<RankingsPageModel, 'page'>) {
  if (page.count <= 1) return null;
  return <nav className="ranking-pagination" aria-label="Leaderboard pages">
    <button className="btn-dark" type="button" data-ranking-page="-1" aria-label="Previous leaderboard page" disabled={page.number===1}>
      <span className="t-label f11">PREVIOUS</span>
    </button>
    <span className="t-micro ink-3" aria-live="polite">PAGE {page.number} OF {page.count}</span>
    <button className="btn-dark" type="button" data-ranking-page="1" aria-label="Next leaderboard page" disabled={page.number>=page.count}>
      <span className="t-label f11">NEXT</span>
    </button>
  </nav>;
}

export function RankingsPage({revision, table, self, syncLabel, scope, metric, valueTone, page, search, ledger}: RankingsPageModel) {
  const surface: Surface = table ? 'modal' : 'page';
  const id = `rankings-${surface}`;
  // The original replaces the whole ledger on each response, including unsent
  // input/disclosure state and scroll; its controller explicitly restores focus.
  return <div className={`rankings-page-shell is-${surface}`} key={revision}>
    {table && <TableReturnBar room={table.room} />}
    <section className="rankings-hero panel noise">
      <div className="rankings-hero-mark"><img src="/assets/rankings-podium.svg" alt="" width="32" height="32" /></div>
      <div className="rankings-hero-copy"><h2 className="t-section g100" id={id+'-title'}>Global Rankings</h2>
        <span className="t-micro g400">PARLOR RECORDS · VERIFIED</span>
        <p className="t-body ink-2" id={id+'-description'}>One clear ledger for the people who keep finishing the table.</p>
      </div>
      <div className="rankings-hero-stats">
        <div className="rankings-hero-stat"><span className="t-micro ink-3">YOUR RANK</span>
          <strong className={'t-label f20 '+self.tone}>{self.rank}</strong><span className="t-micro ink-3">{self.stat}</span>
        </div>
        <div className="rankings-hero-stat"><span className="t-micro ink-3">DATA</span>
          <strong className="t-label f12 g300">{syncLabel}</strong><span className="t-micro ink-3">SERVER SNAPSHOT</span>
        </div>
      </div>
    </section>
    <PlayerSearch search={search} surface={surface} />
    <div className="rankings-main-grid" data-ranking-layout="">
      <section className="rankings-stage panel noise" data-ranking-stage="" tabIndex={0} aria-labelledby={id+'-ledger-title'}>
        <div className="rankings-stage-head"><div className="rankings-stage-copy">
          <h3 className="t-section g100" id={id+'-ledger-title'}>{metric.label} standings</h3>
          <p className="t-body ink-2" id={id+'-metric-description'} aria-live="polite">{metric.description}</p>
        </div></div>
        <div className="rankings-stage-toolbar">
          <MetricControls metric={metric} />
          <div className="ranking-scopes" role="toolbar" aria-label="Time filter">
            {scope.choices.map(({id,label}) => <button key={id} className={'ranking-scope'+(scope.id===id?' is-active':'')}
              type="button" data-ranking-scope={id} aria-pressed={scope.id===id}><span className="t-label f11">{label}</span></button>)}
          </div>
          <span className="ranking-stage-count" aria-live="polite">{`${page.total} ${page.total === 1 ? "PLAYER" : "PLAYERS"}`}</span>
        </div>
        <div className="ranking-list thin-scroll" role="region" aria-busy={ledger.kind === "loading" || (ledger.kind === "rows" && ledger.refresh)} aria-label={scope.label+' '+metric.label+' leaderboard'}><LedgerRows ledger={ledger} valueTone={valueTone} /></div>
        <Pagination page={page} />
      </section>
    </div>
  </div>;
}
