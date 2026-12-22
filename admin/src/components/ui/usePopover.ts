import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

// Places a popup (portalled to <body>, position: fixed) against its trigger, flipping above when there is more
// room there, and closes it on a press outside. Styles are set through the CSSOM, which the strict CSP allows.
export function usePopover(open: boolean, trigger: RefObject<HTMLElement | null>, close: () => void, align: 'start' | 'end' = 'start') {
  const popup = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return undefined;
    function place(): void {
      const anchor = trigger.current?.getBoundingClientRect();
      const element = popup.current;
      if (!anchor || !element) return;
      const gap = 6;
      const edge = 8;
      element.style.minWidth = `${anchor.width}px`;
      element.style.maxHeight = '';
      const wanted = Math.min(element.scrollHeight, 320);
      const below = window.innerHeight - anchor.bottom - gap - edge;
      const above = anchor.top - gap - edge;
      const up = below < wanted && above > below;
      const height = Math.max(96, Math.min(wanted, up ? above : below));
      element.style.maxHeight = `${height}px`;
      element.style.top = `${up ? anchor.top - gap - height : anchor.bottom + gap}px`;
      const left = align === 'end' ? anchor.right - element.offsetWidth : anchor.left;
      element.style.left = `${Math.max(edge, Math.min(left, window.innerWidth - element.offsetWidth - edge))}px`;
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, trigger, align]);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node;
      if (!popup.current?.contains(target) && !trigger.current?.contains(target)) close();
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, trigger, close]);

  return popup;
}

// First-letters search shared by the listbox and the menu. Repeating one letter cycles through its matches.
export function useTypeahead() {
  const state = useRef({ text: '', timer: 0 });
  useEffect(() => {
    const current = state.current;
    return () => window.clearTimeout(current.timer);
  }, []);
  return {
    active: () => state.current.text !== '',
    find(key: string, labels: string[], from: number, enabled: (index: number) => boolean): number {
      const current = state.current;
      window.clearTimeout(current.timer);
      current.text += key.toLowerCase();
      current.timer = window.setTimeout(() => { current.text = ''; }, 500);
      const first = current.text.charAt(0);
      const repeated = [...current.text].every(letter => letter === first);
      const query = repeated ? first : current.text;
      const start = repeated ? from + 1 : Math.max(from, 0);
      for (let step = 0; step < labels.length; step += 1) {
        const index = (start + step) % labels.length;
        if (enabled(index) && labels[index]?.toLowerCase().startsWith(query)) return index;
      }
      return -1;
    },
  };
}
