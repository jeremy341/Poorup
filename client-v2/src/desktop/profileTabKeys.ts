// Shared keyboard behavior for the Statistics and History sub-tab lists.
export function focusProfileTabWithKey(event: KeyboardEvent, tablist: HTMLElement, selector: string) {
  const tabs = [...tablist.querySelectorAll<HTMLButtonElement>(selector)];
  const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(selector) : null;
  const current = target ? tabs.indexOf(target) : -1;
  if (current < 0 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return false;
  event.preventDefault();
  const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
    : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  const next = tabs[nextIndex];
  next?.click();
  next?.focus({ preventScroll: true });
  return true;
}
