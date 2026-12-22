import { Fragment } from 'react';
import { PixelFace } from './PixelFace';
import type { BankAction, BankCreditModel, DealGroup, DealItem, DealsDirectory, DealsModel } from './railContracts';

// The existing right-rail controller keeps every action: this panel only
// publishes the data attributes it delegates from.
const FILTERS = [['needs-you', 'NEEDS YOU'], ['active', 'ACTIVE'], ['outgoing', 'OUTGOING']] as const;

function Directory({ directory }: { directory: DealsDirectory }) {
  if (directory.kind === 'note') return <section className="rail-section deals-directory">
    <span className="t-micro ink-3">PLAYER DEALS</span><p className="t-body ink-3 right-rail-empty">{directory.note}</p>
  </section>;
  return <section className="rail-section deals-directory" aria-labelledby="deals-directory-heading">
    <div className="rail-section-head"><span className="t-micro g400" id="deals-directory-heading">PLAYER DEALS</span><span className="t-micro ink-3">{directory.available}</span></div>
    <div className="deals-player-list">{directory.rows.map(row => <div key={row.id} className="trade-player-row">
      <div className="trade-player-avatar"><PixelFace {...row.avatar} /></div>
      <div className="trade-player-info">
        <span className="t-label f13" style={{ color: row.textColor }}>{row.name}</span>
        <span className="t-micro ink-3 trade-player-detail">{row.detail}</span>
      </div>
      <button className="btn-dark" data-trade={row.id} disabled={!row.canTrade}><span className="t-label f11">TRADE</span></button>
    </div>)}</div>
  </section>;
}

function ViewButton({ id }: { id: string }) {
  return <button className="btn-dark" type="button" data-finance-view={id}><span className="t-label f11">VIEW</span></button>;
}

function Repay({ id, max }: { id: string; max: number }) {
  return <div className="contract-repay-controls">
    <label className="t-micro ink-3" htmlFor={`contract-repay-${id}`}>AMOUNT</label>
    <input className="field contract-repay-input" id={`contract-repay-${id}`} data-contract-repay-amount="" type="number" min="1" max={max} step="1" defaultValue={max} inputMode="numeric" aria-label="Amount to repay on player contract" />
    <button className="btn-dark" type="button" data-player-contract-repay={id}><span className="t-label f11">REPAY</span></button>
  </div>;
}

function Item({ item }: { item: DealItem }) {
  if (item.kind === 'card') return <button className={item.className} type="button" data-deal-view={item.view}>
    <strong className="t-label f12 g100">{item.title}</strong><span className="t-micro ink-3">{item.detail}</span><span className="t-micro g400">{item.action}</span>
  </button>;
  return <div className="player-contract-row">
    <div><strong className="t-label f11 g100">{item.title}</strong><span className="t-micro ink-3">{item.detail}</span></div>
    {item.kind === 'contract' && item.repayMax !== null && <Repay id={item.id} max={item.repayMax} />}
    {item.kind === 'contract' && <ViewButton id={item.id} />}
    {item.kind === 'share' && item.viewId && <ViewButton id={item.viewId} />}
  </div>;
}

function Groups({ groups }: { groups: readonly DealGroup[] }) {
  return <>{groups.map(group => <Fragment key={group.label ?? ''}>
    {group.label && <span className="t-micro g400">{group.label}</span>}
    {group.items.map(item => <Item key={item.key} item={item} />)}
  </Fragment>)}</>;
}

function Contracts({ summary, lead, zone, canSend }: DealsModel) {
  return <section className="player-contracts">
    <div className="finance-status"><span className="t-micro ink-3">DEALS</span><span className="t-label f11 g-muted">{summary}</span></div>
    <Groups groups={lead} />
    <div className="player-contract-active">
      <span className="t-micro g400">{zone.heading}</span>
      {zone.groups.length ? <Groups groups={zone.groups} /> : <span className="t-micro ink-3">{zone.empty}</span>}
    </div>
    {canSend
      ? <div className="finance-rail-actions"><button className="btn-dark" type="button" data-finance-open="loan"><span className="t-label f11">SEND A DEAL</span></button></div>
      : <p className="t-micro ink-3">Enable Player Finance in the lobby to create new player loans or rent shares.</p>}
  </section>;
}

function CreditAction({ action }: { action: BankAction }) {
  if (action.kind === 'unavailable') return <p className="t-body ink-2 finance-bank-unavailable" data-bank-offer-reason="">{action.reason}</p>;
  if (action.kind === 'review') return <button className="cta-red finance-bank-action" type="button" data-bank-offer-open="" aria-haspopup="dialog" aria-controls="bank-loan-modal" disabled={action.disabled}><span className="cta-text cta-text-sm">{action.label}</span></button>;
  return <div className="finance-repay-controls">
    <label className="t-micro ink-3" htmlFor="bank-repay-amount">AMOUNT TO REPAY</label>
    <input className="field finance-repay-input" id="bank-repay-amount" data-bank-repay-amount="" type="number" min="1" max={action.remaining} step="1" defaultValue={action.remaining} inputMode="numeric" disabled={action.disabled} aria-label="Amount to repay on bank loan" />
    <button className="cta-red finance-bank-action" type="button" data-bank-action="repay" disabled={action.disabled}><span className="cta-text cta-text-sm">REPAY</span></button>
  </div>;
}

function BankCredit({ open, tone, status, metrics, copy, action }: BankCreditModel) {
  return <details className="finance-bank panel noise" open={open}>
    <summary className="finance-bank-head">
      <div><div className="t-micro g400">BANK CREDIT · LIVE</div><h3 className="t-section g100" id="bank-credit-heading">Emergency liquidity</h3></div>
      <span className={`t-micro ${tone}`}>{status}</span>
    </summary>
    {metrics.length > 0 && <div className="finance-bank-metrics">{metrics.map(([label, value]) => <div key={label}><span className="t-micro ink-3">{label}</span><strong className="t-label f12 g100">{value}</strong></div>)}</div>}
    <p className="t-body ink-2 finance-bank-copy">{copy}</p>
    {action && <div className="finance-bank-actions"><CreditAction action={action} /></div>}
    <p className="t-micro ink-3 finance-bank-note">Predatory terms are fixed at acceptance. The bank never negotiates.</p>
  </details>;
}

export function DealsPanel(model: DealsModel) {
  const { filter, directory, bank } = model;
  return <div className="deals-surface" id="deals-panel" role="tabpanel" aria-labelledby={`deals-filter-${filter}`}>
    <div className="deals-filter-bar" role="tablist" aria-label="Deal views">{FILTERS.map(([id, label]) => <button key={id} className={filter === id ? 'deals-filter is-active' : 'deals-filter'} id={`deals-filter-${id}`} type="button" role="tab" aria-selected={filter === id} aria-controls="deals-panel" data-deals-filter={id}><span className="t-label f11">{label}</span></button>)}</div>
    {directory && <Directory directory={directory} />}
    <Contracts {...model} />
    {bank && <BankCredit {...bank} />}
    <p className="t-micro ink-3 deals-note">Close any detail view to keep the deal pending. Only an explicit action changes the ledger.</p>
  </div>;
}
