import { cloneElement, isValidElement, useId } from 'react';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from './cn';

// Controls for forms. The edge is a 1px ring in a colour with 3:1 contrast (WCAG 1.4.11), not a border.
// Invalid sets aria-invalid and an error ring; the message itself is rendered by Field.
interface ControlProps {
  invalid?: boolean;
}

export function Input({ className, invalid = false, ...rest }: InputHTMLAttributes<HTMLInputElement> & ControlProps) {
  return <input className={cn('input', className)} aria-invalid={invalid || undefined} {...rest} />;
}

export function Select({ className, invalid = false, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & ControlProps) {
  return <select className={cn('select', className)} aria-invalid={invalid || undefined} {...rest} />;
}

export function Textarea({ className, invalid = false, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & ControlProps) {
  return <textarea className={cn('textarea', className)} aria-invalid={invalid || undefined} {...rest} />;
}

// A label above its control, 8px apart, with an optional hint or error below. `id` must be the control's id.
// The message is linked to the control with aria-describedby, so assistive technology reads it with the field.
interface FieldProps {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
}

export function Field({ id, label, hint, error, children }: FieldProps) {
  const generatedId = useId();
  const messageId = `${id}-message-${generatedId.replace(/:/g, '')}`;
  const message = error ?? hint;
  const control = isValidElement<{ 'aria-describedby'?: string }>(children)
    ? cloneElement(children, {
      'aria-describedby': [children.props['aria-describedby'], message ? messageId : undefined].filter(Boolean).join(' ') || undefined,
    })
    : children;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      {control}
      {error ? <p className="field-error" id={messageId}>{error}</p> : hint ? <p className="field-hint" id={messageId}>{hint}</p> : null}
    </div>
  );
}
