import type { PixelFace as PixelFaceModel } from './contracts';
import { PixelFace } from './PixelFace';

interface Choice {
  readonly id: string;
  readonly label: string;
}

interface RankedPlayer {
  readonly id: string;
  readonly place: string;
  readonly avatar: PixelFaceModel;
  readonly displayName: string;
  readonly byline: string;
  readonly trend: { readonly direction: string; readonly label: string; readonly text: string };
  readonly value: string;
}

interface SearchResult {
  readonly id: string;
  readonly displayName: string;
  readonly username: string;
}

type Lookup = { readonly kind: 'idle' | 'loading' | 'empty' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'results'; readonly players: readonly SearchResult[] };

type Ledger = { readonly kind: 'rows'; readonly rows: readonly RankedPlayer[]; readonly refresh: boolean; readonly error: string | null }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'empty'; readonly title: string; readonly hint: string; readonly showAll: boolean };

export interface RankingsPageModel {
  readonly revision: number;
  readonly self: { readonly rank: string; readonly tone: 'green' | 'g-muted'; readonly stat: string };
  readonly syncLabel: string;
  readonly scope: { readonly id: string; readonly label: string; readonly choices: readonly Choice[] };
  readonly metric: { readonly id: string; readonly label: string; readonly number: string; readonly description: string; readonly choices: readonly Choice[] };
  readonly valueTone: 'green' | 'g300';
  readonly page: { readonly number: number; readonly total: number; readonly count: number };
  readonly search: { readonly expanded: boolean; readonly query: string; readonly lookup: Lookup };
  readonly ledger: Ledger;
}

function MetricStep({direction}: {direction: -1 | 1}) {
  const title = direction === -1 ? 'Previous ranking category' : 'Next ranking category';
  return <button className="btn-dark ranking-step" type="button" data-ranking-step={direction} aria-label={title}>
    <span aria-hidden="true">{direction === -1 ? '‹' : '›'}</span><span className="sr-only">{title}</span>
  </button>;
}

function MetricControls({metric}: Pick<RankingsPageModel, 'metric'>) {
  return <div className="ranking-metric-navigation">
    <label className="ranking-metric-picker"><span className="t-micro ink-3">RANKING METRIC</span>
      <select className="field" data-ranking-metric="" defaultValue={metric.id}>
        {metric.choices.map(({id,label}) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    <div className="ranking-stage-controls" role="group" aria-label="Change ranking category">
      <MetricStep direction={-1} />
      <div className="ranking-position" aria-live="polite"><strong className="t-label f12 g100">{metric.number}</strong><span className="t-micro ink-3">METRIC</span></div>
      <MetricStep direction={1} />
    </div>
  </div>;
}

function SearchResults({lookup}: {lookup: Lookup}) {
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

function PlayerSearch({search}: Pick<RankingsPageModel, 'search'>) {
  return <section className={'rankings-search-band panel noise is-search-collapsible'+(search.expanded?' is-search-open':'')}>
    <button className="btn-dark rankings-search-toggle" type="button" data-ranking-search-toggle=""
      aria-controls="rankings-page-search-form" aria-expanded={search.expanded}>
      <span className="t-label f11">FIND A PLAYER</span><span className="t-micro ink-3">{search.expanded?'CLOSE':'OPEN'}</span>
    </button>
    <form className="rankings-search" id="rankings-page-search-form" data-ranking-search-form="">
      <div className="rankings-search-field">
        <label className="rankings-search-label" htmlFor="rankings-page-search"><span className="t-micro g400">FIND A PLAYER</span></label>
        <div className="rankings-search-controls">
          <input className="field" id="rankings-page-search" name="ranking-username" data-ranking-search-input=""
            autoComplete="off" maxLength={16} pattern="[A-Za-z0-9_]{3,16}" placeholder="EXACT USERNAME…"
            defaultValue={search.query} aria-describedby="rankings-page-search-help" />
          <button className="btn-dark rankings-search-submit" type="submit"><span className="t-label f11">FIND</span></button>
        </div>
        <span className="t-micro ink-3" id="rankings-page-search-help">Exact username lookup · public identity only</span>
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

function LedgerRows({ledger, valueTone}: Pick<RankingsPageModel, 'ledger' | 'valueTone'>) {
  switch(ledger.kind) {
    case 'loading': return <p className="t-body ink-3 social-empty" aria-live="polite">LOADING VERIFIED RANKINGS…</p>;
    case 'error': return <LedgerError message={ledger.message} />;
    case 'empty': return <div className="social-empty">
      <p className="t-body ink-2">{ledger.title}</p><p className="t-body ink-3">{ledger.hint}</p>
      {ledger.showAll && <button className="btn-dark" type="button" data-ranking-scope="all"><span className="t-label f11">SHOW ALL-TIME RANKINGS</span></button>}
    </div>;
    case 'rows': return <>
      {ledger.refresh && <p className="t-micro ink-3" data-ranking-status="" aria-live="polite">REFRESHING… LAST VERIFIED SNAPSHOT SHOWN.</p>}
      {ledger.error && <LedgerError message={ledger.error} />}
      {ledger.rows.map(row => <button key={row.id+':'+row.place} className="ranking-row" type="button" data-ranking-player={row.id}>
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
  return <nav className="ranking-pagination" aria-label="Leaderboard pages">
    <button className="btn-dark" type="button" data-ranking-page="-1" aria-label="Previous leaderboard page" disabled={page.number===1}>
      <span className="t-label f11">PREVIOUS</span>
    </button>
    <span className="t-micro ink-3" aria-live="polite">PAGE {page.number} OF {page.count} · {page.total} PLAYERS</span>
    <button className="btn-dark" type="button" data-ranking-page="1" aria-label="Next leaderboard page" disabled={page.number>=page.count}>
      <span className="t-label f11">NEXT</span>
    </button>
  </nav>;
}

export function RankingsPage({revision, self, syncLabel, scope, metric, valueTone, page, search, ledger}: RankingsPageModel) {
  // The original replaces the whole ledger on each response, including unsent
  // input/disclosure state and scroll; its controller explicitly restores focus.
  return <div className="rankings-page-shell is-page" key={revision}>
    <section className="rankings-hero panel noise">
      <div className="rankings-hero-mark"><img src="/assets/rankings-podium.svg" alt="" width="32" height="32" /></div>
      <div className="rankings-hero-copy"><span className="t-micro g400">PARLOR RECORDS · VERIFIED</span>
        <h2 className="t-section g100" id="rankings-page-title">Global Rankings</h2>
        <p className="t-body ink-2" id="rankings-page-description">One clear ledger for the people who keep finishing the table.</p>
      </div>
      <div className="rankings-hero-stats">
        <div className="rankings-hero-stat"><span className="t-micro ink-3">YOUR RANK</span>
          <strong className={'t-label f20 '+self.tone}>{self.rank}</strong><span className="t-micro ink-3">{self.stat}</span>
        </div>
        <div className="rankings-hero-stat"><span className="t-micro ink-3">PLAYERS</span>
          <strong className="t-label f20 g100">{page.total}</strong><span className="t-micro ink-3">VERIFIED ROWS</span>
        </div>
        <div className="rankings-hero-stat"><span className="t-micro ink-3">DATA</span>
          <strong className="t-label f12 g300">{syncLabel}</strong><span className="t-micro ink-3">SERVER SNAPSHOT</span>
        </div>
      </div>
    </section>
    <PlayerSearch search={search} />
    <div className="rankings-main-grid" data-ranking-layout="">
      <section className="rankings-stage panel noise" data-ranking-stage="" tabIndex={0} aria-labelledby="rankings-page-ledger-title">
        <div className="rankings-stage-head"><div className="rankings-stage-copy">
          <span className="t-micro g400">PRIMARY LEDGER · {scope.label}</span>
          <h3 className="t-section g100" id="rankings-page-ledger-title">{metric.label} standings</h3>
          <p className="t-body ink-2" id="rankings-page-metric-description" aria-live="polite">{metric.description}</p>
        </div></div>
        <MetricControls metric={metric} />
        <div className="rankings-stage-toolbar">
          <div className="ranking-scopes" role="toolbar" aria-label="Ranking scope">
            {scope.choices.map(({id,label}) => <button key={id} className={'ranking-scope'+(scope.id===id?' is-active':'')}
              type="button" data-ranking-scope={id} aria-pressed={scope.id===id}><span className="t-label f11">{label}</span></button>)}
          </div>
          <span className="t-micro ink-3 ranking-stage-count" aria-live="polite">{page.total} VERIFIED ROWS · PAGE {page.number} OF {page.count}</span>
        </div>
        <div className="ranking-list thin-scroll" aria-label={metric.label+' leaderboard'}><LedgerRows ledger={ledger} valueTone={valueTone} /></div>
        <Pagination page={page} />
      </section>
    </div>
  </div>;
}
