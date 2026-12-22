import type { HTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from './cn';

// One headline number: a small label, a large tabular value, a detail line and an optional sparkline.
// Presentation only. StatTile wraps it when a value carries a data state (not recorded, stale, unavailable).
export interface MetricProps extends HTMLAttributes<HTMLElement> {
  label: string;
  value: ReactNode;
  unit?: string;
  detail?: ReactNode;
  // Top-right corner: a sample count, a status badge or a short flag.
  flag?: ReactNode;
  icon?: LucideIcon;
  // A small chart under the value; it fills the card width.
  spark?: ReactNode;
  // Colours the edge for a number that needs a look. Say why in `detail` too; colour is never the only signal.
  tone?: 'default' | 'warn' | 'bad';
}

export function Metric({ label, value, unit, detail, flag, icon: Icon, spark, tone = 'default', className, ...rest }: MetricProps) {
  return (
    <article className={cn('stat-tile', tone !== 'default' && `stat-tile--${tone}`, className)} {...rest}>
      <div className="stat-top">
        {Icon ? <Icon className="stat-icon" size={15} aria-hidden="true" /> : null}
        <p className="stat-label">{label}</p>
        {flag}
      </div>
      <p className="stat-value">
        {value}
        {unit ? <span className="stat-unit">{unit}</span> : null}
      </p>
      {spark ? <div className="stat-spark">{spark}</div> : null}
      {detail ? <div className="stat-sub">{detail}</div> : null}
    </article>
  );
}
