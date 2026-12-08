import { useId } from 'react';
import type { ReactNode } from 'react';
import { cn } from './cn';

// A titled card. The title sits in the header with 16px padding; the body follows 12px below the title.
// Tones tint the surface and ring: warning and danger for problems, accent for the focus of a page.
export type PanelTone = 'default' | 'accent' | 'warning' | 'danger';

interface PanelProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
  id?: string;
  className?: string;
  tone?: PanelTone;
  // True while a refresh runs inside this region; announced to assistive tech without disabling its controls.
  busy?: boolean;
}

export function Panel({ title, description, actions, children, id, className, tone = 'default', busy = false }: PanelProps) {
  const generatedId = useId();
  const headingId = id ?? `panel-${generatedId}`;
  return (
    <section className={cn('panel', tone !== 'default' && `panel--${tone}`, className)} aria-labelledby={headingId} aria-busy={busy || undefined}>
      <div className="panel-head">
        <div className="min-w-0">
          <h2 className="panel-title" id={headingId}>{title}</h2>
          {description ? <p className="panel-description">{description}</p> : null}
        </div>
        {actions ? <div className="panel-actions">{actions}</div> : null}
      </div>
      {children ? <div className="panel-body">{children}</div> : null}
    </section>
  );
}
