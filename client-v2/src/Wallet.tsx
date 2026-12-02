import type { KeyboardEvent } from 'react';
import type { WalletItemView, WalletModel, WalletTab } from './economyContracts';

function WalletAccount({ account, cash, reserved, upgrading, onUpgrade }: WalletModel) {
  const { enabled, tier, name, rebate, cashback, next, ledger } = account;
  return <section className="wallet-view" id="wallet-view-account" role="tabpanel" aria-labelledby="wallet-tab-account">
    <div className="wallet-balance-grid">
      <div><span className="t-micro ink-3">CASH ON HAND</span><strong className="t-label f20 green">{cash}</strong></div>
      <div><span className="t-micro ink-3">RESERVED</span><strong className="t-label f16 g300">{reserved}</strong></div>
    </div>
    <div className={enabled ? 'wallet-account-card' : 'wallet-account-card is-off'}>
      <div className="slip-head">
        <span className="slip-icon" aria-hidden="true" data-sprite="note" data-size="4" />
        {enabled ? <div><span className="t-micro g400">BANK ACCOUNT · TIER {tier}</span><h3 className="t-label f16 g100">{name}</h3></div>
          : <div><strong className="t-label f13 g100">BANK ACCOUNTS ARE OFF</strong><span className="t-micro ink-3">THE HOST CAN SWITCH THEM ON IN TABLE RULES</span></div>}
      </div>
      {enabled && <>
        <dl className="wallet-account-rows">
          <div><dt className="t-micro ink-3">REBATE</dt><dd className="t-label f12 g100">{rebate}</dd></div>
          <div><dt className="t-micro ink-3">CASHBACK EARNED</dt><dd className="t-label f12 g100">{cashback}</dd></div>
        </dl>
        <p className="t-micro ink-3">Rebates apply to market and flight fees only.</p>
      </>}
    </div>
    {enabled && (next ? <>
      <div className="wallet-upgrade-row">
        <div className="wallet-upgrade-copy">
          <span className="t-micro g400">NEXT TIER</span><strong className="t-label f13 g100">{next.title}</strong><span className="t-micro ink-3">{next.rebate}</span>
        </div>
        <button className="cta-red wallet-primary" type="button" data-wallet-upgrade="" disabled={upgrading || !next.available} aria-busy={upgrading ? true : undefined} onClick={onUpgrade}><span className="cta-text cta-text-sm">{upgrading ? 'PROCESSING…' : `UPGRADE ${next.price}`}</span></button>
      </div>
      {next.reason && <p className="t-micro red wallet-upgrade-reason" role="status">{next.reason}</p>}
    </> : <p className="t-micro ink-3 wallet-upgrade-done">TOP TIER · NOTHING LEFT TO BUY</p>)}
    <section className="wallet-ledger">
      <div className="rail-section-head"><span className="t-micro g400">RECENT WALLET LEDGER</span></div>
      {ledger.length === 0 ? <p className="t-micro ink-3">NO WALLET ENTRIES THIS ROUND.</p>
        : ledger.map((entry, index) => <div className="wallet-ledger-row" key={index}><span className="t-micro ink-3">{entry.title}</span><strong className={`t-label f11 ${entry.credit ? 'green' : 'red'}`}>{entry.amount}</strong></div>)}
    </section>
  </section>;
}

function ItemGlyph({ name, size }: { name: WalletItemView['glyph']; size: number }) {
  if (!name) return <span className="holding-item-glyph" aria-hidden="true" data-sprite="chest" data-size={size} />;
  return <span className="holding-item-glyph" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href={`/assets/item-icons.svg#${name}`} /></svg></span>;
}

function WalletItem({ item, onItem, onSelect }: { item: WalletItemView; onItem: WalletModel['onItem']; onSelect: WalletModel['onSelect'] }) {
  return <article className={item.selected ? 'wallet-item-row is-selected' : 'wallet-item-row'}>
    <button className="wallet-item-select" type="button" data-wallet-item-select={item.id} aria-label={`View details for ${item.name}`} onClick={() => onSelect(item.id)}>
      <ItemGlyph name={item.glyph} size={3} />
      <span className="wallet-item-copy">
        <strong className="t-label f12 g100">{item.name}</strong>
        <span className="wallet-item-meta t-micro g300"><span>{item.value}</span>{item.maturity && <span className="wallet-item-maturity">{item.maturity}</span>}</span>
        {item.note && <span className="t-micro ink-3">{item.note}</span>}
      </span>
    </button>
    {item.actions.length > 0 && <div className="wallet-item-actions">{item.actions.map(action => <button
      key={action.action} className="btn-dark" type="button" data-wallet-item-action={action.action} data-wallet-item-id={item.id} disabled={!action.available || action.pending} aria-busy={action.pending ? true : undefined} title={action.reason || undefined} onClick={() => onItem(action.action, item.id)}>
      <span className="t-label f11">{action.title}</span>
    </button>)}</div>}
  </article>;
}

function WalletItems({ items, selected, status, rewardsEnabled, onItem, onSelect }: WalletModel) {
  return <section className="wallet-view" id="wallet-view-items" role="tabpanel" aria-labelledby="wallet-tab-items">
    {items.length > 0 ? <>
      <div className="wallet-items-head"><span className="t-micro g400">ROUND INVENTORY</span><span className="t-micro ink-3">{items.length} HELD</span></div>
      <div className="wallet-items-list thin-scroll" id="wallet-items-list" tabIndex={0} aria-label="Your items">
        {items.map(item => <WalletItem item={item} key={item.id} onItem={onItem} onSelect={onSelect} />)}
      </div>
      {selected && <div className="wallet-item-detail"><span className="t-micro g400">ITEM DETAILS</span><strong className="t-label f12 g100">{selected.name}</strong><p className="t-body ink-2">{selected.description}</p><span className="t-micro ink-3">{selected.value}</span></div>}
    </> : <div className="wallet-empty">
      <ItemGlyph name="" size={4} /><strong className="t-label f13 g100">NO ITEMS THIS ROUND</strong>
      <p className="t-body ink-3">{rewardsEnabled ? 'Surprise and Treasure can award bonds and keepsakes.' : 'Item rewards are off. Prison cards still appear here when earned.'}</p>
    </div>}
    <p className="wallet-item-status t-body ink-2" id="wallet-item-status" tabIndex={-1} role="status" aria-live="polite">{status}</p>
  </section>;
}

const TABS: readonly WalletTab[] = ['account', 'items'];

export function Wallet(model: WalletModel) {
  function handleTabKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLElement)) return;
    const focused = event.target.closest<HTMLButtonElement>('[role=tab]');
    if (!focused || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    // Exactly two tabs. Either direction visits the other one.
    model.onTab(focused.dataset.walletView === 'account' ? 'items' : 'account');
  }

  return <div className="wallet-modal-body">
    <div className="wallet-modal-head">
      <div><span className="t-micro g400">PRIVATE ROUND LEDGER</span><h2 className="t-section g100" id="wallet-modal-title">Wallet &amp; Items</h2><p className="sr-only" id="wallet-modal-description">Your cash, account tier, and earned items stay in one place.</p></div>
      <button className="btn-dark surface-close" id="wallet-modal-close" type="button" aria-label="Close wallet and items" title="Close wallet and items" onClick={model.onClose}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><use href="#ui-close" /></svg>
      </button>
    </div>
    <div className="wallet-tabs" role="tablist" aria-label="Wallet views" onKeyDown={handleTabKey}>
      {TABS.map(tab => <button key={tab} className={tab === model.view ? 'wallet-tab is-active' : 'wallet-tab'} id={`wallet-tab-${tab}`} type="button" role="tab" aria-selected={tab === model.view} aria-controls={`wallet-view-${tab}`} data-wallet-view={tab} onClick={() => model.onTab(tab)}>
        <span className="t-label f11">{tab.toUpperCase()}</span>{tab === 'items' && <span className="t-micro ink-3">{model.items.length}</span>}
      </button>)}
    </div>
    {model.view === 'account' ? <WalletAccount {...model} /> : <WalletItems {...model} />}
  </div>;
}
