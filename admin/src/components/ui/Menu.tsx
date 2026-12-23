import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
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

// Where an arrow, Home or End key moves from `index`, before wrapping.
function menuMove(key: string, index: number, count: number): number | undefined {
  const moves: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: count - 1 };
  return moves[key];
}

function focusItem(event: KeyboardEvent, found: HTMLElement[], next: number): void {
  event.preventDefault();
  found[(next + found.length) % found.length]?.focus();
}

interface MenuKeys {
  found: HTMLElement[];
  typeahead: ReturnType<typeof useTypeahead>;
  dismiss: () => void;
}

function onTypedKey(event: KeyboardEvent, { found, typeahead }: MenuKeys, index: number): void {
  const match = typeahead.find(event.key, found.map(item => item.textContent ?? ''), index, () => true);
  if (match >= 0) focusItem(event, found, match);
}

function onMenuKey(event: KeyboardEvent, menu: MenuKeys): void {
  const index = menu.found.indexOf(document.activeElement as HTMLElement);
  const move = menuMove(event.key, index, menu.found.length);
  if (move !== undefined) {
    focusItem(event, menu.found, move);
  } else if (event.key === 'Escape' || event.key === 'Tab') {
    event.preventDefault();
    event.stopPropagation();
    menu.dismiss();
  } else if (event.key === ' ') {
    event.preventDefault();
    (document.activeElement as HTMLElement | null)?.click();
  } else if (event.key.length === 1) {
    onTypedKey(event, menu, index);
  }
}

// Down opens on the first item, Up on the last.
function onTriggerKey(event: KeyboardEvent, show: (at: 'first' | 'last') => void): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  show(event.key === 'ArrowDown' ? 'first' : 'last');
}

interface MenuPopupProps {
  popupRef: RefObject<HTMLDivElement | null>;
  id: string;
  label: string;
  items: ReadonlyArray<MenuItem>;
  dismiss: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}

function MenuPopup({ popupRef, id, label, items, dismiss, onKeyDown }: MenuPopupProps) {
  return createPortal(
    <div ref={popupRef} className="popover">
      <div className="menu" role="menu" id={id} aria-label={label} tabIndex={-1} onKeyDown={onKeyDown}>
        {items.map(item => <MenuEntry key={item.id} item={item} dismiss={dismiss} />)}
      </div>
    </div>,
    document.body,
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
    onMenuKey(event, { found: enabledItems(popup.current), typeahead, dismiss });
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
        onKeyDown={event => onTriggerKey(event, show)}
      >
        {trigger ?? <>{label}<ChevronDown size={15} aria-hidden="true" /></>}
      </button>
      {open ? <MenuPopup popupRef={popup} id={menuId} label={label} items={items} dismiss={dismiss} onKeyDown={onMenuKeyDown} /> : null}
    </>
  );
}
