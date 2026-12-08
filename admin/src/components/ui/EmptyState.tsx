import type { ReactNode } from 'react';
import { Inbox, type LucideIcon } from 'lucide-react';
import { cn } from './cn';

// A section with no rows yet. It is centred, has an icon tile, and should carry one action when a next step exists.
export interface EmptyStateProps {
  title: string;
  kind?: string;
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  testId?: string;
}

export function EmptyState({ title, kind, description, icon, action, className, testId }: EmptyStateProps) {
  const Icon = icon ?? Inbox;
  return (
    <div className={cn('empty-state', className)} data-testid={testId}>
      <span className="empty-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <p className="empty-title state-title">
        {kind ? <span className="state-kind">{kind}</span> : null}
        {title}
      </p>
      {description ? <div className="empty-description state-detail">{description}</div> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}
