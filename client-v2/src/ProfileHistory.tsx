interface HistoryFilter {
  readonly id: string;
  readonly label: string;
  readonly pressed: boolean;
}

interface HistoryToolbar {
  readonly results: readonly HistoryFilter[];
  readonly boards: readonly string[];
  readonly selectedBoard: string;
  readonly houseRules: HistoryFilter | null;
  readonly bulk: boolean;
}

interface HistoryRound {
  readonly date: string;
  readonly result: string;
  readonly tone: 'green' | 'g100';
  readonly description: string;
}

type History =
  | { readonly kind: 'computer'; readonly matches: readonly HistoryRound[] }
  | { readonly kind: 'empty'; readonly message: string }
  | { readonly kind: 'account'; readonly count: string; readonly note: string; readonly toolbar: HistoryToolbar; readonly showRows: boolean;
      readonly summary: { readonly cells: readonly (readonly [string,string,string])[]; readonly showTrend: boolean } };

export type ProfileHistoryModel = History & { readonly revision: number };

function HistoryHeading({count}: {count?: string}) {
  return <div className="section-title"><span data-sprite="diamond" data-size="3" /><h2 className="t-section g300">Completed rounds</h2>
    {count && <span className="t-micro ink-3" role="status" aria-live="polite">{count}</span>}
  </div>;
}

function Filter({id,label,pressed}: HistoryFilter) {
  return <button type="button" className={'profile-history-filter'+(pressed?' is-active':'')} aria-pressed={pressed} data-profile-history-filter={id}>{label}</button>;
}

function Toolbar({results,boards,selectedBoard,houseRules,bulk}: HistoryToolbar) {
  return <div className="profile-history-toolbar">
    <div className="profile-history-filters" role="group" aria-label="Filter completed rounds">
      {results.map(filter=><Filter key={filter.id} {...filter} />)}
      {boards.length>1&&<label className="profile-history-select">
        <span className="t-micro ink-3">BOARD</span><select data-profile-history-filter="board" defaultValue={selectedBoard==='all'?undefined:selectedBoard}>
          <option value="all">ALL BOARDS</option>
          {boards.map(board=><option key={board} value={board}>{board.toUpperCase()}</option>)}
        </select>
      </label>}
      {houseRules&&<Filter {...houseRules} />}
    </div>
    {bulk&&<div className="profile-history-bulk">
      <button type="button" className="profile-history-filter" data-profile-history-bulk="expand">EXPAND ALL</button>
      <button type="button" className="profile-history-filter" data-profile-history-bulk="collapse">COLLAPSE ALL</button>
    </div>}
  </div>;
}

export function ProfileHistory(model: ProfileHistoryModel) {
  // The old controller deliberately retires account-owned charts and restores
  // open detail tabs and focus after a new list. It keeps both responsibilities;
  // React owns only the surrounding controls, summary and public/empty shells.
  switch(model.kind) {
    case 'computer': return model.matches.length
      ? model.matches.map(({date,result,tone,description},i)=><div key={model.revision+':'+i} className="player-profile-match">
        <span className="t-micro ink-3">{date}</span><strong className={'t-label f11 '+tone}>{result}</strong><span className="t-micro ink-3">{description}</span>
      </div>)
      : <p key={model.revision} className="t-body ink-3 social-empty">NO MATCHES YET.</p>;
    case 'empty': return <section key={model.revision} className="panel noise pad-16 profile-empty-panel">
      <HistoryHeading />
      <p className="t-body ink-2">{model.message}</p>
      <p className="t-micro ink-3">Only completed server rounds appear here. Guest play remains available without an account.</p>
    </section>;
    case 'account': return <section key={model.revision} className="panel noise pad-16">
      <HistoryHeading count={model.count} />
      <div className="profile-history-strip" role="group" aria-label="Round history summary">
        {model.summary.cells.map(([label,value,tone])=><div key={label} className="profile-history-strip-cell">
          <span className="t-micro ink-3">{label}</span><strong className={'t-label f14 '+tone}>{value}</strong>
        </div>)}
        {model.summary.showTrend&&<div className="profile-history-trend"><span className="t-micro ink-3">ENDING CASH TREND</span></div>}
      </div>
      <Toolbar {...model.toolbar} />
      {model.showRows?<div className="profile-history-list" />:<div className="profile-history-empty" role="status">
        <p className="t-body ink-2">NO ROUNDS MATCH THESE FILTERS.</p>
        <button type="button" className="btn-dark" data-profile-history-filter="clear"><span className="t-label f11">CLEAR FILTERS</span></button>
      </div>}
      <p className="t-micro ink-3 profile-history-note">{model.note}</p>
    </section>;
  }
}
