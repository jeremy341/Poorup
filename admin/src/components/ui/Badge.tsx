import type { ReactNode } from 'react';
import { cn } from './cn';

// A non-status label: an accent tag, a count, an actor. Status uses StatusBadge, which always shows a dot and a word.
export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'info';

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  return <span className={cn('badge', `badge--${tone}`, className)}>{children}</span>;
}
