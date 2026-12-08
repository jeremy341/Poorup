import type { ReactNode } from 'react';
import { cn } from './cn';

// The bare surface: a card background, a hairline ring, a soft shadow, a 14px radius and 16px padding.
// Use Panel when the surface needs a title; use Card for a surface with its own content layout.
interface CardProps {
  children: ReactNode;
  padding?: 'none' | 'default' | 'large';
  className?: string;
}

export function Card({ children, padding = 'default', className }: CardProps) {
  return (
    <div className={cn('card', padding === 'large' && 'card--lg', padding === 'none' && 'card--flush', className)}>
      {children}
    </div>
  );
}
