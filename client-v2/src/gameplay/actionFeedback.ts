export interface ActionReply {
  readonly success?: boolean;
  readonly error?: string;
}

export type OptionalActionReply = ActionReply | null | undefined;
export type EmptyAction = 'start-game' | 'pay-jail-fine' | 'use-jail-free';
type EmptyPayload = Readonly<Record<string, never>>;
type StatusNode = HTMLElement | null;
// Controls originate in typed DOM handlers or structural legacy event targets.
// The runtime already requires closest() before using any DOM-specific fields.
type ActionOrigin = EventTarget & Partial<Pick<Element, 'closest' | 'parentElement'>> & { readonly form?: HTMLFormElement | null };

export function createActionFeedback(document: Pick<Document, 'activeElement' | 'createElement' | 'querySelector'>, hooks: {
  friendlyActionError(message: unknown): string;
  emit(event: EmptyAction, payload: EmptyPayload, ack: (response: OptionalActionReply) => void): void;
}) {
  const statusByControl = new WeakMap<ActionOrigin, HTMLParagraphElement>();

  function announceActionStatus(message: unknown, statusNode: StatusNode = null): void {
    const text = hooks.friendlyActionError(message || 'Action could not be completed.');
    if (statusNode) {
      statusNode.textContent = text;
      statusNode.hidden = false;
    }
    const announcer = document.querySelector('#error-announcer');
    if (announcer) announcer.textContent = text;
  }

  function captureActionStatusNode(control: ActionOrigin | null = document.activeElement): HTMLParagraphElement | null {
    if (!control || typeof control.closest !== 'function') return null;
    const host = control.closest('[role="dialog"], .modal, .panel') || control.form || control.parentElement;
    if (!host) return null;
    const previous = statusByControl.get(control);
    if (previous?.isConnected) {
      previous.textContent = '';
      previous.hidden = true;
      return previous;
    }
    const statusNode = document.createElement('p');
    statusNode.className = 'action-status t-micro';
    // The global assertive announcer handles the single spoken copy. This
    // local note stays by the action that originated the request.
    statusNode.setAttribute('aria-live', 'off');
    statusNode.setAttribute('aria-atomic', 'true');
    statusNode.hidden = true;
    host.append(statusNode);
    statusByControl.set(control, statusNode);
    return statusNode;
  }

  function reportChatError(response: OptionalActionReply, message: string, statusNode: StatusNode = null): void {
    if (response?.success === false) announceActionStatus(response.error || message, statusNode);
  }

  function emitWithChatError(event: EmptyAction, payload: EmptyPayload, message: string, statusNode = captureActionStatusNode()): void {
    hooks.emit(event, payload, response => reportChatError(response, message, statusNode));
  }

  return { announceActionStatus, captureActionStatusNode, reportChatError, emitWithChatError };
}

type TimerId = ReturnType<typeof setTimeout>;
type ChatInput = { value: string };
type ChatReply = (response: OptionalActionReply) => void;

export function createChatSender({
  getInput, canSend = () => true, send, schedule = setTimeout, cancel = clearTimeout, releaseMs = 8000,
}: {
  getInput(): ChatInput | null;
  canSend?: () => boolean;
  send(text: string, done: ChatReply): void;
  schedule?: (run: () => void, delay: number) => TimerId;
  cancel?: (timer: TimerId) => void;
  releaseMs?: number;
}): (event?: Pick<Event, 'preventDefault'>) => boolean {
  let pending = false;
  const draft = (input: ChatInput | null): string => input ? String(input.value || '').trim() : '';

  return function onChatFormSubmit(event) {
    event?.preventDefault?.();
    const input = getInput();
    const text = draft(input);
    if (!input || pending || !text || !canSend()) return false;
    pending = true;
    // A missing ACK does not keep the composer locked; an explicit rejection
    // or a newer draft is never erased by an earlier submission.
    const release = schedule(() => { pending = false; }, releaseMs);
    send(text, response => {
      cancel(release);
      pending = false;
      if (response?.success !== false && draft(input) === text) input.value = '';
    });
    return true;
  };
}
