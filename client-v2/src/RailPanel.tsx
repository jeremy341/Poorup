import { DealsPanel } from './DealsPanel';
import type { ActivityContent, ActivityModel, RailPanelModel } from './railContracts';

// The existing right-rail controller keeps every action: these panels only
// publish the data attributes it delegates from.
const MODE_TABS = [['indexes', 'INDEXES'], ['predictions', 'PREDICTIONS'], ['casino', 'CASINO']] as const;

type Content<K extends ActivityContent['kind']> = Extract<ActivityContent, { kind: K }>;

function EmptyPanel({ image, title, copy }: { image: string; title: string; copy: string }) {
  return <section className="economy-empty panel noise">
    <img src={image} alt="" width="40" height="40" /><span className="t-micro g400">OPTIONAL TABLE ADD-ON</span>
    <strong className="t-label f13 g100">{title}</strong><p className="t-body ink-2">{copy}</p>
  </section>;
}

function RiskCell({ label, value, note, tone = 'g100' }: { label: string; value: string | number; note: string; tone?: 'g100' | 'g300' }) {
  return <div><span className="t-micro ink-3">{label}</span><strong className={`t-label f11 ${tone}`}>{value}</strong><span className="t-micro ink-3">{note}</span></div>;
}

function MarketPanel(market: Content<'market'>) {
  return <section className="economy-surface market-surface" aria-labelledby="market-heading">
    <div className="economy-surface-head">
      <img src="/assets/market-chart.svg" alt="" width="32" height="32" />
      <div><span className="t-micro g400">{`FICTIONAL EXCHANGE · ROUND ${market.round}`}</span><h3 className="t-section g100" id="market-heading">Sector indexes</h3></div>
      <span className="t-micro g300">{market.complexity}</span>
    </div>
    <div className="market-risk-strip" aria-label="Market obligations">
      <RiskCell label="MARGIN" value={market.marginBalance} note={`MAINT ${market.marginMaintenance}`} />
      <RiskCell label="RESERVED" value={market.reservedCash} note="CASH HELD" tone="g300" />
      <RiskCell label="SHORTS" value={market.shortQuantity} note="UNITS OPEN" />
      <RiskCell label="OPTIONS" value={market.openOptions} note="POSITIONS OPEN" />
    </div>
    <button className="btn-dark market-desk-open" type="button" data-market-desk="" aria-haspopup="dialog" aria-controls="market-modal"><span className="t-label f11">OPEN MARKET DESK · 11 INDEXES</span></button>
    <div className="market-list thin-scroll" aria-label="Shared sector index quotes">{market.rows.map(row => <div key={row.id} className="market-row">
      <div><strong className="t-label f11 g100">{row.label}</strong><span className="t-micro ink-3">{row.holding}</span></div>
      <strong className="t-label f13 g300">{row.quote}</strong>
    </div>)}</div>
    <p className="t-micro ink-3 economy-note">{`Sector names are display labels, not deed ownership. Round drift and global events move all shared quotes; your orders affect only your holdings and P&L. ${market.expansion} Select an index, review its chart, and place orders in the Market Desk.`}</p>
  </section>;
}

function PredictionsPanel({ rows }: Content<'predictions'>) {
  return <section className="economy-surface prediction-surface">
    <div className="economy-surface-head">
      <img src="/assets/market-chart.svg" alt="" width="32" height="32" />
      <div><span className="t-micro g400">FICTIONAL TICKETS · SERVER SETTLED</span><h3 className="t-section g100">Predictions</h3></div>
    </div>
    <div className="prediction-list thin-scroll">{rows.map((row, index) => <div key={index} className="prediction-summary-row">
      <div><strong className="t-label f11 g100">{row.title}</strong><span className="t-micro ink-3">{row.detail}</span></div>
      <span className="t-label f12 g300">{row.stake}</span>
    </div>)}</div>
    <p className="t-micro ink-3 economy-note">Virtual board cash only. Odds, fees, lock round, and maximum profit are shown before confirmation.</p>
  </section>;
}

function CasinoPanel({ result }: Content<'casino'>) {
  return <section className="economy-surface casino-surface" aria-labelledby="casino-heading">
    <div className="economy-surface-head">
      <img src="/assets/casino-wheel.svg" alt="" width="32" height="32" />
      <div><span className="t-micro g400">EUROPEAN WHEEL · SERVER SETTLED</span><h3 className="t-section g100" id="casino-heading">Place a bet</h3></div>
    </div>
    <div className="casino-odds" aria-label="Roulette odds">
      <span><strong>RED</strong><small>18 / 37 · 1:1</small></span>
      <span><strong>BLACK</strong><small>18 / 37 · 1:1</small></span>
      <span><strong className="green">GREEN 0</strong><small>1 / 37 · 35:1</small></span>
    </div>
    <button className="btn-dark casino-desk-open" type="button" data-casino-desk="" aria-haspopup="dialog" aria-controls="casino-modal"><span className="t-label f11">OPEN CASINO DESK</span></button>
    {/* A changed result is a new node, as it is when the legacy rail rewrites its markup. */}
    <div key={result} className="economy-result" aria-live="polite">{result}</div>
    <p className="t-micro ink-3 economy-note">Stakes come from your in-game cash. Loan-backed cash cannot enter the casino. Bets open in the Casino Desk.</p>
  </section>;
}

function ActivityBody({ content }: { content: ActivityContent }) {
  switch (content.kind) {
    case 'market': return <MarketPanel {...content} />;
    case 'predictions': return <PredictionsPanel {...content} />;
    case 'casino': return <CasinoPanel {...content} />;
    case 'market-off': return <EmptyPanel image="/assets/market-chart.svg" title="MARKET ACCESS IS OFF" copy="The host can enable fictional sector indexes before the round begins." />;
    case 'predictions-quiet': return <EmptyPanel image="/assets/market-chart.svg" title="PREDICTIONS ARE QUIET" copy="No fictional prediction tickets are open for this round. Locked outcomes are settled by the server." />;
    case 'casino-off': return <EmptyPanel image="/assets/casino-wheel.svg" title="CASINO ACCESS IS OFF" copy="The host can enable virtual-money European roulette before the round begins." />;
  }
}

function Activity({ mode, status, content }: ActivityModel) {
  return <div className="activity-surface">
    <div className="activity-mode-tabs" role="tablist" aria-label="Activity views">{MODE_TABS.map(([id, label]) => <button key={id} className={mode === id ? 'activity-mode-tab is-active' : 'activity-mode-tab'} id={`activity-mode-${id}`} type="button" role="tab" aria-selected={mode === id} aria-controls={`activity-mode-panel-${id}`} data-activity-mode={id}><span className="t-label f11">{label}</span></button>)}</div>
    {status && <p key={status} className={status === 'stale' ? 't-micro red activity-data-status' : 't-micro ink-3 activity-data-status'} role="status" aria-live="polite">{status === 'stale' ? 'ACTIVITY DATA STALE · RECONNECTING…' : 'ACTIVITY DATA VERIFIED'}</p>}
    <div key={mode} className="activity-mode-content" id={`activity-mode-panel-${mode}`} role="tabpanel" aria-labelledby={`activity-mode-${mode}`}><ActivityBody content={content} /></div>
  </div>;
}

function Spectator({ name }: { name: string }) {
  return <section className="spectator-rail panel noise" aria-labelledby="spectator-rail-heading">
    <div className="spectator-rail-kicker t-micro g400">ROUND OBSERVER</div>
    <h3 className="t-section g100" id="spectator-rail-heading">SPECTATOR MODE</h3>
    <p className="t-body ink-2">{`${name}, you are out of the turn order. The board, public ledger, chat, log, and event headlines remain visible.`}</p>
    <p className="t-micro ink-3">No rolls, purchases, trades, loans, auctions, or market actions are available.</p>
    <button className="btn-dark" type="button" data-spectator-leave=""><span className="t-label f11">LEAVE TABLE</span></button>
  </section>;
}

export function RailPanel(model: RailPanelModel) {
  if (model.kind === 'spectator') return <Spectator name={model.name} />;
  if (model.kind === 'deals') return <DealsPanel key={model.revision} {...model} />;
  return <Activity {...model} />;
}
