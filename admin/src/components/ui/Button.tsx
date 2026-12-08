import type { ButtonHTMLAttributes, Ref } from 'react';
import { cn } from './cn';

// Variants, in order of weight. One primary per view. Secondary is a tinted neutral, ghost sits in toolbars,
// and destructive is a tinted red fill. Destructive is never an outline: a red border reads as a warning, not an action.
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'default' | 'small';

export interface ButtonStyle {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
}

// The same classes for a real <button> and for a link that looks like one (for example a router Link).
export function buttonClassName({ variant = 'secondary', size = 'default', iconOnly = false }: ButtonStyle = {}, className?: string): string {
  return cn('button', `button--${variant}`, size === 'small' && 'button--small', iconOnly && 'button--icon', className);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyle {
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ variant = 'secondary', size = 'default', iconOnly = false, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={buttonClassName({ variant, size, iconOnly }, className)} {...rest} />;
}
