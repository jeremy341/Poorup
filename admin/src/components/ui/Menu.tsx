import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { buttonClassName, type ButtonSize, type ButtonVariant } from './Button';
import { cn } from './cn';
import { usePopover, useTypeahead } from './usePopover';

// A menu button (WAI-ARIA pattern) for secondary actions. Arrows, Home, End and first letters move; Escape and
// Tab close and return focus to the trigger.
export interface MenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect?: () => void;
  // A plain link item (for example the legacy console).
  href?: string;
  danger?: boolean;
  disabled?: boolean;
}

interface MenuProps {
  label: string;
  items: ReadonlyArray<MenuItem>;
  // The trigger content; defaults to the label and a chevron. With `iconOnly`, `label` names the button.
  trigger?: ReactNode;
  iconOnly?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

function enabledItems(root: HTMLElement | null): HTMLElement[] {
  return [...(root?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
}

function MenuEntry({ item, dismiss }: { item: MenuItem; dismiss: () => void }) {
  const shared = {
    role: 'menuitem',
    tabIndex: -1,
    className: cn('menu-item', item.danger && 'menu-item--danger'),
    'aria-disabled': item.disabled || undefined,
  };
  const content = <>{item.icon ? <item.icon size={15} aria-hidden="true" /> : null}<span>{item.label}</span></>;
  if (item.href && !item.disabled) return <a href={item.href} {...shared}>{content}</a>;
  return (
    <button type="button" {...shared} onClick={() => { if (item.disabled) return; dismiss(); item.onSelect?.(); }}>
      {content}
    </button>
  );
}

export function Menu({ label, items, trigger, iconOnly = false, variant = 'secondary', size = 'default' }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<'first' | 'last'>('first');
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const typeahead = useTypeahead();
  const close = useCallback(() => setOpen(false), []);
  const popup = usePopover(open, button, close, 'end');

  useEffect(() => {
    if (!open) return;
    const found = enabledItems(popup.current);
    found[start === 'first' ? 0 : found.length - 1]?.focus();
  }, [open, start, popup]);

  function show(at: 'first' | 'last'): void {
    setStart(at);
    setOpen(true);
  }

  function dismiss(): void {
    setOpen(false);
    button.current?.focus();
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const found = enabledItems(popup.current);
    const index = found.indexOf(document.activeElement as HTMLElement);
    const focus = (next: number): void => { event.preventDefault(); found[(next + found.length) % found.length]?.focus(); };
    const moves: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: found.length - 1 };
    const move = moves[event.key];
    if (move !== undefined) {
      focus(move);
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    } else if (event.key === ' ') {
      event.preventDefault();
      (document.activeElement as HTMLElement | null)?.click();
    } else if (event.key.length === 1) {
      const match = typeahead.find(event.key, found.map(item => item.textContent ?? ''), index, () => true);
      if (match >= 0) focus(match);
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={buttonClassName({ variant, size, iconOnly })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={iconOnly ? label : undefined}
        onClick={() => (open ? setOpen(false) : show('first'))}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            show(event.key === 'ArrowDown' ? 'first' : 'last');
          }
        }}
      >
        {trigger ?? <>{label}<ChevronDown size={15} aria-hidden="true" /></>}
      </button>
      {open ? createPortal(
        <div ref={popup} className="popover">
          <div className="menu" role="menu" id={menuId} aria-label={label} tabIndex={-1} onKeyDown={onMenuKeyDown}>
            {items.map(item => <MenuEntry key={item.id} item={item} dismiss={dismiss} />)}
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
