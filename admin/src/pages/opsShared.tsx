import { formatCount, formatPercent } from '../lib/format';
import './ops-pages.css';

export interface ShareItem {
  label: string;
  value: number | null | undefined;
}

// A ranked part-to-whole list. Each row prints its count and, when the total is above zero, its share of it.
// The bar is decoration: the numbers carry the reading.
export function ShareList({ label, items, total }: { label: string; items: ShareItem[]; total?: number | null }) {
  return (
    <ul className="share-list" aria-label={label}>
      {items.map(item => {
        const recorded = typeof item.value === 'number' && Number.isFinite(item.value);
        const share = recorded && typeof total === 'number' && total > 0 ? (item.value as number) / total : null;
        return (
          <li key={item.label}>
            <span className="share-label">{item.label}</span>
            <span className="share-value">
              {recorded ? formatCount(item.value) : <span className="reading-missing">Not recorded</span>}
              {share !== null ? <span className="share-percent">{formatPercent(share, 0)}</span> : null}
            </span>
            <span className="share-track" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (share ?? 0) * 100)}%` }} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
