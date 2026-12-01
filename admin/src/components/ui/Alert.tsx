import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, Minus, TriangleAlert, type LucideIcon } from 'lucide-react';
import { cn } from './cn';

// One notice. The tone sets its colour; the title is its word, so a notice never relies on colour alone.
// Pages keep one alert stack for problems rather than a banner between tabs and content.
export type AlertTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

const TONE_ICON: Record<AlertTone, LucideIcon> = {
  neutral: Minus,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
};

export interface AlertProps {
  tone: AlertTone;
  title: ReactNode;
  // An optional word shown before the title (for example "Stale" or "Denied"), in the tone colour.
  kind?: string;
  icon?: LucideIcon;
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
  testId?: string;
  role?: 'status' | 'alert';
}

export function Alert({ tone, title, kind, icon, children, action, compact = false, className, testId, role }: AlertProps) {
  const Icon = icon ?? TONE_ICON[tone];
  return (
    <div className={cn('alert', `alert--${tone}`, compact && 'alert--compact', className)} data-testid={testId} role={role}>
      <Icon className="alert-icon" size={18} aria-hidden="true" />
      <div className="alert-body">
        <p className="alert-title state-title">
          {kind ? <span className="state-kind">{kind}</span> : null}
          {title}
        </p>
        {children ? <div className="alert-detail state-detail">{children}</div> : null}
        {action ? <div className="alert-action state-action">{action}</div> : null}
      </div>
    </div>
  );
}
